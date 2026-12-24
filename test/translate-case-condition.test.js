// A Verilog case on a condition, a reduction's or a comparison's, with constant items, translated to VHDL (#10254,
// core/translate-vhdl-case.js): refused before, an if / else now, the second of 1 and 0 its else, so that no latch is made.
// The Verilog and its translation simulated over the 64 values of a, with no message, against values worked out here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate, simulate } from '../core/compile.js';
import { translateSource } from '../core/translate.js';
import { synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';

const module = body => `module t(input [5:0] a, output reg [7:0] y);\nlocalparam ON = 1;\nalways @* ${body}\nendmodule\n`;
const translate = v => translateSource(v, { path: 't.v', to: 'vhdl' });
function values(path, text) {
  const tb = 'module tb; reg [5:0] a; wire [7:0] y; integer i; t dut (.a(a), .y(y));\n  initial begin for (i = 0; i < 64; i = i + 1) begin a = i; #10 $display("%0d", y); end $finish; end endmodule';
  const r = simulate([{ path, text }, { path: 'tb.v', text: tb }], 'tb', { until: 1e9 });
  assert.deepEqual([r.errors, r.warnings ?? [], r.design.diags], [[], [], []], text);
  return r.sim.log.map(l => String(l.text).trim()).filter(s => /^[0-9xz]+$/i.test(s));
}
const conds = h => [...h.matchAll(/^\s*((?:els)?if .* then|else)$/gm)].map(m => m[1]);

// [the case, y for each a, the translation's branches]
const CASES = [
  ["case (&a) 1'b1: y = 1; default: y = 0; endcase", a => +(a === 63), ["if a = (a'range => '1') then", 'else']],
  ["case (|a) 1'b0: y = 1; 1'b1: y = 2; endcase", a => (a ? 2 : 1), ['if not (unsigned(a) /= 0) then', 'else']],
  ["case (!a[0]) 1'b1: y = 1; default: y = 0; endcase", a => +!(a & 1), ["if not (a(0) = '1') then", 'else']],
  ['case (a > 2) 1: y = 1; 0: y = 2; default: y = 3; endcase', a => (a > 2 ? 1 : 2), ['if unsigned(a) > 2 then', 'else']],
  ['case (a > 2) ON: y = 1; default: y = 2; endcase', a => (a > 2 ? 1 : 2), ['if unsigned(a) > 2 then', 'else']],
  // (an item given twice: its first; one that a condition never equals: left out)
  ["case (a > 2) 1: y = 1; 1: y = 5; 2'd2: y = 6; 0: y = 2; endcase", a => (a > 2 ? 1 : 2), ['if unsigned(a) > 2 then', 'else']],
  ['case (a > 2) 0, 1: y = 1; default: y = 2; endcase', () => 1, []],
  ["casez (~&a) 1'b?: y = 1; default: y = 2; endcase", () => 1, []],
  ["case (~(a > 2)) 1'b1: y = 1; 1'b0: y = 2; endcase", a => (a > 2 ? 2 : 1), ['if not (unsigned(a) > 2) then', 'else']],
  // (with an item that is not a constant too)
  ['case (a[0] && a[1]) a[2]: y = 1; 1: y = 2; 0: y = 3; default: y = 4; endcase', a => (+((a & 3) === 3) === (a >> 2 & 1) ? 1 : (a & 3) === 3 ? 2 : 3),
    ["if (a(0) = '1' and a(1) = '1') = (a(2) = '1') then", "elsif a(0) = '1' and a(1) = '1' then", 'else']],
];
for (const [body, f, branches] of CASES) {
  test(`#10254 ${body}`, () => {
    const v = module(body), h = translate(v), want = Array.from({ length: 64 }, (_, a) => String(f(a)));
    assert.deepEqual([h.ok, h.errors ?? []], [true, []]);
    assert.deepEqual(values('t.v', v), want);
    assert.deepEqual(values('t.vhd', h.text), want, h.text);
    assert.deepEqual(conds(h.text), branches);
    assert.doesNotMatch(h.text, /\bcase\b/);
  });
}

test('#10254 only 1 given: the value kept when the condition is false, as the Verilog', () => {
  const v = module("case (&a[1:0]) 1'b1: y = a; endcase"), h = translate(v);
  assert.deepEqual(conds(h.text), ["if a(1 downto 0) = (a(1 downto 0)'range => '1') then"]);
  const want = Array.from({ length: 64 }, (_, a) => (a < 3 ? 'x' : String(a - (a + 1) % 4)));
  assert.deepEqual(values('t.v', v), want);
  assert.deepEqual(values('t.vhd', h.text).map(s => s.toLowerCase()), want);
});

test('#10254 both 1 and 0 given and no default: no latch in the translation\'s netlist, no warning', async () => {
  const h = translate(module("case (&a) 1'b1: y = 1; 1'b0: y = 2; endcase"));
  const design = elaborate(compile([{ path: 't.vhd', text: h.text }]), 't');
  assert.deepEqual(design.diags, []);
  const r = await synthesizeOpen(design, { family: 'spartan3e', run: yosysNode });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(Object.keys(r.cells).filter(t => /^(LD|FD)/.test(t)), []);
});

test('#10254 ~ of a condition compared at more than one bit: refused with its line, its high bits set in Verilog', () => {
  for (const body of ['case (~(a > 2)) 1: y = 1; default: y = 2; endcase', "case (~!a[0]) 2'd2: y = 1; default: y = 2; endcase"]) {
    const r = translate(module(body));
    assert.deepEqual([r.ok, r.errors], [false, [{ line: 3, message: '~ of a condition in an expression of more than one bit cannot be translated to VHDL' }]]);
  }
});

test('#10254 random cases on conditions: the translation\'s values are the Verilog\'s, or a refusal with its reason', () => {
  let seed = 10254, translated = 0;
  const r = () => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) / 2 ** 24; }, pick = l => l[Math.floor(r() * l.length)];
  const SEL = ['&a', '~&a[2:0]', '|a[3:1]', '~|a[5:4]', '!a[2]', '!a', 'a > 20', 'a[2:0] == a[5:3]', 'a[0] && a[4]', '(a > 9) | a[1]', '(a > 9) ^ (a > 30)', '~(a < 7)', '$signed(a) < 0'];
  const ITEM = ["1'b1", "1'b0", '1', '0', '2', "2'd1", "2'd3", 'ON', "1'bx", 'a[0]', 'a > 40', "1'b?"];
  for (let n = 0; n < 150; n++) {
    const items = Array.from({ length: 1 + Math.floor(r() * 4) }, (_, j) => `${Array.from({ length: 1 + Math.floor(r() * 1.4) }, () => pick(ITEM)).join(', ')}: y = ${j + 1};`);
    if (r() < 0.6) items.splice(Math.floor(r() * (items.length + 1)), 0, 'default: y = 9;');
    const v = module(`begin y = 0; ${pick(['case', 'case', 'casez', 'casex'])} (${pick(SEL)}) ${items.join(' ')} endcase end`), h = translate(v);
    if (!h.ok) { assert.match(h.errors[0].message, /^(~ of a condition in an expression of more than one bit|a condition compared with a vector) cannot be translated to VHDL$/, v); continue; }
    translated++;
    assert.deepEqual(values('t.vhd', h.text), values('t.v', v), `${v}${h.text}`);
  }
  assert.ok(translated >= 100, `${translated} of 150 translated`);
});
