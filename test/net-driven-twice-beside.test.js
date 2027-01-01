// A net that the netlist drives twice beside a tri-state (#11344): the check looks at each net, so that one the two blocks of a
// design drive stops the build with an inout in the design, or a casez (whose ? is written z), as with none; the designs with a
// bus, whatever drives it, are built as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { runOpenFlow } from '../core/flow-ide.js';
import { flowFrontEnd } from '../core/synth-front.js';
import { netsDrivenTwice, twiceMessage } from '../packages/silinx-fpga/src/net-drivers.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

Object.defineProperty(globalThis, 'localStorage', { value: { getItem: (k) => (k === 'silinx.lang' ? 'pt' : null), setItem() {}, removeItem() {} }, configurable: true, writable: true });
const { t, lateDictionaries } = await import('../web/js/i18n.js');
await lateDictionaries;

const S3E = { family: 'spartan3e', device: 'xc3s100e', pkg: 'cp132', part: 'xc3s100e-4-cp132' }, ICE = { family: 'ice40', device: 'hx1k', pkg: 'tq144', part: 'ice40hx1k-tq144' };
async function build(files, spec) {
  const written = [], log = [];
  const r = await runOpenFlow({ top: 't', ...spec, steps: ['synth'], synthEffort: 'normal' }, { sources: () => files, ucf: () => '', yosys: yosysNode, log: (l) => log.push(l.trim()),
    write: (p) => { written.push(p); return p; }, read: () => null, save: () => {}, frontEnd: () => flowFrontEnd(files, 't') });
  return { ok: r.ok, error: r.error, written, log };
}
const said = (...nets) => `synthesis failed: ${twiceMessage(nets, 'inout p')}`;
const v = (ports, body) => [{ path: 't.v', lang: 'verilog', text: `module t(input clk, ${ports});\ninteger i;\n${body}\nendmodule\n` }];
const CK = 'always @(posedge clk)', PAD = "assign p = c[0] ? a[0] : 1'bz;\n";

test('#11344 two blocks beside an inout, or a casez: the build stops with the nets, no file written', { timeout: 600000 }, async () => {
  const P = 'input [3:0] a, c, output reg [3:0] q', IO = `inout p, ${P}`, CZ = `${CK} for (i = 0; i < 4; i = i + 1) casez (i[1:0]) 2'b0?: q[i] <= a[i]; default: ; endcase\n`;
  // (the bits that the source gives to each block are apart: a loop's casez gives the netlist's first block all four)
  for (const [name, files, spec, ...nets] of [['casez, an inout', v(IO, `${PAD}${CZ}${CK} q[3:2] <= c[3:2];`), ICE, 'q[3]', 'q[2]'], ['casez, none', v(P, `${CZ}${CK} q[3:2] <= c[3:2];`), ICE, 'q[3]', 'q[2]'],
    ['latches at a variable index', v(`input [1:0] s, ${IO}`, `${PAD}always @* if (s[1]) q[{1'b0, s[0]}] = a[0];\nalways @* if (s[1]) q[3:2] = c[3:2];`), S3E, 'q[3]', 'q[2]'],
    ['and a clocked block', v(`input [1:0] s, ${IO}`, `${PAD}always @* if (s[1]) q[{1'b0, s[0]}] = a[0];\n${CK} q[3:2] <= a[3:2];`), S3E, 'q[3]', 'q[2]']]) {
    const r = await build(files, spec);
    assert.deepEqual([r.ok, r.error, r.written], [false, said(...nets), []], name);
  }
});

// buses of each kind: two drivers with their Z by assignments, blocks, registers, modules; a register beside; a memory of two ports
const IN = 'input e, f, input [3:0] a, c, inout [1:0] k, output reg [3:0] q';
const BUSES = [
  ['assignments', v(IN, `assign k = e ? a[1:0] : 2'bz;\nassign k = f ? a[3:2] : 2'bz;\n${CK} q <= {2{k}};`)],
  ['blocks', v(IN, `reg x, y;\nalways @* x = e ? a[0] : 1'bz;\nalways @* if (f) y = a[1]; else y = 1'bz;\nassign k[0] = x; assign k[1] = y;\n${CK} q <= {c[1:0], k};`)],
  ['registers', v(IN, `reg d, n;\n${CK} d <= a[0];\n${CK} n <= e ? a[1] : 1'bz;\nassign k[0] = e ? d : 1'bz;\nassign k[1] = n;\n${CK} q <= {2{k}};`)],
  ['a net inside', v(IN, `wire [1:0] n;\nassign n = e ? a[1:0] : 2'bz;\nassign n = f ? a[3:2] : 2'bz;\nassign k = n;\n${CK} q <= {n, k};`)],
  ['modules', [{ path: 't.v', lang: 'verilog', text: `module s(input i, e, inout b);\nassign b = e ? i : 1'bz;\nendmodule\n${v(IN, `s u(a[0], e, k[0]);\ns w(a[1], f, k[0]);\ns x(a[2], f, k[1]);\n${CK} q <= {2{k}};`)[0].text}` }]],
  ['a pad and a pull', v(IN, `IOBUF u(.I(a[0]), .T(e), .IO(k[0]), .O(x));\nPULLUP p(.O(k[0]));\nOBUFT w(.I(a[1]), .T(f), .O(k[1]));\nwire x;\n${CK} q <= {a[3:1], x};`)],
  ['a casez and separate blocks', v(IN, `assign k = e ? a[1:0] : 2'bz;\n${CK} casez (a) 4'b1???: q[1:0] <= 1; 4'b01?z: q[1:0] <= 2; default: q[1:0] <= 3; endcase\n${CK} q[3:2] <= c[3:2];`)],
  ['a memory of two ports', v(`${IN}, output reg [3:0] r`, `reg [3:0] m [0:3];\nassign k = e ? a[1:0] : 2'bz;\n${CK} begin if (a[3]) m[a[1:0]] <= a; q <= m[a[1:0]]; end\n${CK} begin if (c[3]) m[c[1:0]] <= c; r <= m[c[1:0]]; end`)],
  ['VHDL', [{ path: 't.vhd', lang: 'vhdl', text: `library ieee; use ieee.std_logic_1164.all;
entity t is port (clk, e, f : in std_logic; a : in std_logic_vector(3 downto 0); k : inout std_logic; q : out std_logic); end;
architecture x of t is signal n : std_logic; begin
  process (clk) begin if rising_edge(clk) then if e = '1' then n <= a(0); else n <= 'Z'; end if; end if; end process;
  process (clk) begin if rising_edge(clk) then if f = '1' then n <= a(1); else n <= 'Z'; end if; end if; end process;
  k <= n; q <= k;
end;
` }]],
];
test('#11344 the designs with a bus are built as before, no net said to be driven twice', { timeout: 600000 }, async () => {
  for (const [name, files] of BUSES) {
    const r = await build(files, S3E);
    assert.deepEqual([r.ok, r.error, r.log.filter((l) => /driven twice|ERROR/.test(l))], [true, undefined, []], name);
  }
});

const w = (...names) => names.map((n) => `Warning: multiple conflicting drivers for t.${n}:`);
test('#11344 which nets a tri-state may drive, read in the text given to Yosys: more than there are, never fewer', () => {
  const nets = (body, ...names) => netsDrivenTwice(`module t (\n  input wire clk,\n  inout logic [1:0] p,\n  output logic [3:0] q\n);\n${body}\nendmodule\n`, w(...names));
  const Q = ['\\q [1]', '\\q [1]', '$auto$x.cc:1$2'];
  assert.deepEqual(nets('always @(posedge clk) begin\n  q[1] <= a;\nend\nalways @(posedge clk) begin\n  q <= b;\nend', ...Q), ['q[1]']);
  assert.deepEqual(nets('always @(posedge clk) begin q[1] <= p[0]; end', ...Q), ['q[1]'], 'a register of the pin: a net of its own');
  assert.deepEqual(nets("always @(posedge clk) for (i = 0; i < 4; i = i + 1) casez (i[1:0]) 2'b0z: begin q[i] <= a[i]; end endcase", ...Q), ['q[1]'], "a casez's z is no value");
  assert.deepEqual(nets("always @(posedge clk) begin if (a <= 2'd1) q <= b; end", ...Q), ['q[1]'], "a condition's <=");
  for (const [name, body] of Object.entries({
    'a z': "always @(posedge clk) begin q <= (e ? a : 4'bzzzz); end", 'a z of one branch': "always @* begin if (e) begin q = a; end else begin q[1] = 1'bz; end end", 'a z before a comparison': "always @* begin q = e ? 4'bz : (a <= b); end",
    'after a condition': "always @(posedge clk) if (a <= 2'd1) q <= 4'hz;", 'an old base, \'z': "assign q = e ? a : 'bz;", 'a concatenation': "always @* begin {r, q[1:0]} = {3'b0, 1'bz}; end",
    'a copy of the pin': 'always @* begin q = {2{p}}; end', 'a copy of a copy': 'assign q = \\u.n ;\nassign \\u.n  = {2{p}};', 'on a cell': 'OBUFT #(.DRIVE(8)) u (.I(a), .T(e), .O(q[1]));', 'on a cell, a concatenation': 'pad \\u.x (.io({r, q}));',
  })) assert.deepEqual(nets(body, ...Q), [], name);
  // (the pin itself, a name that is not in the text, Yosys's own alone: nothing is known)
  assert.deepEqual(nets('always @* begin q = a; end', '\\p [0]', '\\u.gone', '$auto$x.cc:1$2'), []);
  // (an escaped name with a dot, one whose own name has an index)
  assert.deepEqual(nets('always @(posedge clk) \\u.n  <= a; always @(posedge clk) \\g[1].n  <= a;', '\\u.n [2]', '\\g[1].n'), ['u.n[2]', 'g[1].n']);
});

test('#11344 the message in Portuguese', () => {
  assert.equal(said('q[1]'), "synthesis failed: the net 'q[1]' of the netlist is driven twice, by no tri-state: the netlist is not the design's");
  assert.equal(t(said('q[1]')), "a síntese falhou: a net 'q[1]' da netlist tem dois drivers, nenhum deles tri-state: a netlist não é a do projeto");
  assert.equal(t(said('a', 'b', 'c', 'd')), "a síntese falhou: 4 nets da netlist têm dois drivers, 'a', 'b', 'c'…, nenhum deles tri-state: a netlist não é a do projeto");
});
