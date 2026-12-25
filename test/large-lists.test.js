// Lists as long as the design (#10352): a call takes about 110,000 arguments, so Math.max(...bits) or out.push(...lines) of
// a large netlist, a constant table or a memory stopped with "Maximum call stack size exceeded" (or, in Silinx HLS, "the
// source nests too deep"). Each is given here one longer than that, and its result checked against the values it was made of.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../core/c-hdl-ready.js';   // (viewHdl of a C source)
import { wordLevel } from '../core/compiled-words.js';
import { splitPads } from '../core/compiled-inout.js';
import { highestBit } from '../core/compiled-helpers.js';
import { gowinRoutedCells } from '../core/gowin-routed.js';
import { xc7RoutedCells } from '../core/xc7-routed.js';
import { technologyNetlist } from '../core/techview.js';
import { viewHdl } from '../core/view-hdl.js';
import { compile, elaborate } from '../core/compile.js';
import { hdlToC } from '../core/hdl-c.js';
// (the translators through core/translate.js, as its own tests: one imported here would have only this file's tests run for a change of it, #3544)
import { translateSource } from '../core/translate.js';

const N = 130000, value = i => (i * 7 + 3) % 251;
const words = n => Array.from({ length: n }, (_, i) => value(i));

test('the length these lists have is more than one call takes', () => {
  assert.throws(() => Math.max(...words(N)), RangeError);
});

// a chain of n inverting LUT1, its nets 2 (the input) to n + 2
const chain = n => ({ modules: { top: { attributes: { top: '1' }, ports: { a: { direction: 'input', bits: [2] }, y: { direction: 'output', bits: [n + 2] } },
  cells: Object.fromEntries(Array.from({ length: n }, (_, i) => [`l${i}`, { type: 'LUT1', parameters: { INIT: '01' }, attributes: {},
    port_directions: { I0: 'input', O: 'output' }, connections: { I0: [i + 2], O: [i + 3] } }])),
  netnames: { a: { bits: [2], attributes: {} }, y: { bits: [n + 2], attributes: {} } } } } });

test('a large netlist: at word level, its pads split, its highest net', () => {
  const json = chain(N), mod = json.modules.top;
  assert.equal(highestBit(mod), N + 2);
  assert.deepEqual(wordLevel(json, 'top').stats.cells, [N, N]);
  // (a tristate pad: the nets it adds are numbered from the highest)
  mod.ports.io = { direction: 'inout', bits: [N + 3] };
  mod.cells.t = { type: '$tribuf', parameters: { WIDTH: 1 }, attributes: {}, port_directions: { A: 'input', EN: 'input', Y: 'output' }, connections: { A: [2], EN: [3], Y: [N + 3] } };
  const { mod: split, pads } = splitPads(mod);
  assert.equal(pads.length, 1);
  const added = Object.values(split.ports).flatMap(p => p.bits).filter(b => b > N + 3);
  assert.ok(added.length > 0 && Math.min(...added) >= N + 4, String(added));
});

test('a large routed design: the Gowin\'s and the 7-series\' cells for the models', () => {
  const routed = { modules: { top: { ports: {}, cells: {}, netnames: { n: { bits: Array.from({ length: N }, (_, i) => i + 2) } } } } };
  for (const f of [gowinRoutedCells, xc7RoutedCells]) assert.deepEqual(JSON.parse(f(JSON.stringify(routed))).modules.top.cells, {}, f.name);
});

test('a large netlist drawn as a technology schematic', { timeout: 120000 }, () => {
  assert.equal(technologyNetlist(chain(N), { top: 'top' }).model.cells.length, N);
});

const table = n => words(n).join(', ');
const HLS = {
  'a table': ['c', n => `const int rom[${n}] = {${table(n)}};\nint f(int i) { return rom[i]; }`],
  'beside a struct': ['c', n => `typedef struct { int a; int b; } P;\nconst int rom[${n}] = {${table(n)}};\nint f(int i) { P p; p.a = rom[i]; p.b = 0; return p.a + p.b; }`],
  'beside a union': ['c', n => `typedef union { int w; unsigned char b[4]; } U;\nconst int rom[${n}] = {${table(n)}};\nint f(int i) { U u; u.w = rom[i]; return u.w; }`],
  'designated': ['c', n => `const int rom[${n}] = {[0] = ${value(0)}, ${table(n).replace(/^\d+, /, '')}};\nint f(int i) { return rom[i]; }`],
  'in C++': ['cpp', n => `#include <ap_int.h>\nconst ap_uint<32> rom[${n}] = {${table(n)}};\nap_uint<32> f(ap_uint<17> i) { return rom[i]; }`],
};
for (const [name, [ext, text]] of Object.entries(HLS)) {
  test(`Silinx HLS: a constant table of 60,000 words, ${name}`, { timeout: 120000 }, () => {
    const v = viewHdl(`f.${ext}`, text(60000), { lang: 'verilog' });
    assert.deepEqual([v.errors || [], v.diagnostics.filter(d => d.severity !== 'info')], [[], []]);
    const at = [...v.text.matchAll(/^ {4}ap_m_rom\[(\d+)\] = 32'b([01]+);$/gm)];
    assert.ok(at.length >= 60000, String(at.length));
    for (const k of [0, 1, 31234, 59999]) assert.deepEqual([+at[k][1], parseInt(at[k][2], 2)], [k, value(k)]);
  });
}

test('a memory of 130,000 words as a C model, a line for each word\'s initial value', { timeout: 120000 }, () => {
  const text = `module m(input clk, input [16:0] a, output reg [7:0] q);\n  reg [7:0] mem [0:${N - 1}];\n  always @(posedge clk) q <= mem[a];\nendmodule\n`;
  const lib = compile([{ path: 'm.v', lang: 'verilog', role: 'design', text }], { keep: true });
  assert.deepEqual(lib.errors, []);
  const at = [...hdlToC(elaborate(lib, 'm')).text.matchAll(/^ {2}s->mem\[(\d+)\] = 0x0ULL;$/gm)];
  assert.deepEqual([at.length, +at[N - 1][1]], [N, N - 1]);
});

test('a case of 130,000 choices, inside an if, translated from Verilog to VHDL', { timeout: 120000 }, () => {
  const text = `module m(input clk, input en, input [16:0] a, output reg [7:0] q);
  always @(posedge clk) if (en) begin case (a)
${words(N).map((v, i) => `    17'd${i}: q <= 8'd${v};`).join('\n')}
    default: q <= 0;
  endcase end
endmodule
`;
  const r = translateSource(text, { path: 'm.v', to: 'vhdl' });
  const at = [...r.text.matchAll(/when "([01]{17})" =>\s*q <= x"([0-9A-F]{2})";/g)];
  assert.equal(at.length, N);
  for (const k of [0, 77777, N - 1]) assert.deepEqual([parseInt(at[k][1], 2), parseInt(at[k][2], 16)], [k, value(k)]);
});

test('a case of 130,000 choices, inside an if, translated from VHDL to Verilog', { timeout: 120000 }, () => {
  const text = `library ieee; use ieee.std_logic_1164.all; use ieee.numeric_std.all;
entity m is port (clk, en : in std_logic; a : in std_logic_vector(16 downto 0); q : out std_logic_vector(7 downto 0)); end m;
architecture r of m is begin
  process (clk) begin if rising_edge(clk) then if en = '1' then case a is
${words(N).map((v, i) => `    when "${i.toString(2).padStart(17, '0')}" => q <= "${v.toString(2).padStart(8, '0')}";`).join('\n')}
    when others => q <= (others => '0');
  end case; end if; end if; end process;
end r;
`;
  const r = translateSource(text, { path: 'm.vhd', to: 'verilog' });
  const at = [...r.text.matchAll(/17'b([01]{17}):\s*(?:begin\s*)?q <= 8'h([0-9A-F]{2});/g)];
  assert.equal(at.length, N, r.text.slice(0, 900));
  for (const k of [0, 77777, N - 1]) assert.deepEqual([parseInt(at[k][1], 2), parseInt(at[k][2], 16)], [k, value(k)]);
});
