// The inout ports that a design only reads, given a constant Z or nothing (#11647), in the front end (packages/silinx-hdl/src/synth-idle-inouts.js): the
// netlist reads the pins, compared with its source; which ports become inputs, which bits are left with no driver; what is driven stays as it was.
// (Their builds on every family: test/inout-read-*.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources, UNISIM_SOURCE } from '../core/unisim.js';
import { flowFrontEnd, synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { frontEnd, runSilinx, compareRuns, rng } from './diff-synth.js';

const V = (body, before = '') => `${before}module t(input a, b, inout [3:0] y, output [3:0] q);\n${body}\nendmodule\n`;
const H = (body, decl = '') => `library ieee; use ieee.std_logic_1164.all;\nentity t is port (a, b : in std_logic; y : inout std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;\narchitecture r of t is\n${decl}begin\n${body}\nend;\n`;
const READ = 'assign q = {y[3] ^ a, ~y[2], y[1], y[0] ^ b};', READH = "  q <= (y(3) xor a) & (not y(2)) & y(1) & (y(0) xor b);";
const PAD = "module pad(input i, inout p, output o);\n  assign p = 1'bz;\n  assign o = p ^ i;\nendmodule\n", LEAF = 'module leaf(input i, inout p, output o);\n  assign o = p ^ i;\nendmodule\n';
// (read through xor: a pin that is off is X in the source and in the netlist alike)
const DRV = 'module drv(input en, i, inout p);\n  assign p = en ? i : 1\'bz;\nendmodule\n';
const LOOP = 'genvar k;\ngenerate for (k = 0; k < 4; k = k + 1) begin : g\n  NAME u (a, y[k], q[k]);\nend endgenerate';

// [source, the direction of y, its bits left with no driver]
const CASES = {
  'nothing assigned': [V(READ), 'input', []],
  'all Z': [V(`assign y = 4'bz;\n${READ}`), 'input', []],
  'all Z, each bit': [V(`assign y[3:2] = 2'bzz;\nassign y[1] = 1'bz;\nassign y[0] = 1'bz;\n${READ}`), 'input', []],
  'all Z, each way of a choice': [V(`assign y = a ? 4'bz : 4'bz;\n${READ}`), 'input', []],
  'VHDL, all Z': [H(`  y <= (others => 'Z');\n${READH}`), 'input', []],
  'VHDL, all Z in a process': [H(`  process (a) begin\n    if a = '1' then y <= "ZZZZ"; else y <= (others => 'Z'); end if;\n  end process;\n${READH}`), 'input', []],
  'VHDL, two assignments, both Z': [H(`  y <= "ZZZZ";\n  y(2) <= 'Z';\n${READH}`), 'input', []],
  'one bit driven': [V(`assign y[1] = a ? 1'b0 : 1'bz;\nassign {y[3:2], y[0]} = 3'bz;\n${READ}`), 'inout', [0, 2, 3]],
  'one bit driven, the others not assigned': [V(`assign y[2] = b ? a : 1'bz;\n${READ}`), 'inout', [0, 1, 3]],
  'one value, one of its bits driven': [V(`assign y = a ? 4'bzz1z : 4'bzzzz;\n${READ}`), 'inout', [0, 2, 3]],
  'VHDL, one value, two of its bits driven': [H(`  y <= "Z" & b & "Z" & a when a = '1' else "ZZZZ";\n${READH}`), 'inout', [1, 3]],
  'VHDL, a case': [H(`  process (a, b) begin\n    case a is\n      when '1' => y <= "ZZZ" & b;\n      when others => y <= "ZZZZ";\n    end case;\n  end process;\n${READH}`), 'inout', [1, 2, 3]],
  'modules below, given Z': [V(LOOP.replace('NAME', 'pad'), PAD), 'input', []],
  'modules below, that only read': [V(LOOP.replace('NAME', 'leaf'), LEAF), 'input', []],
  'a module below on one bit, another bit driven': [V(`pad u (b, y[3], q[3]);\nassign y[0] = a ? b : 1'bz;\nassign q[2:0] = {y[2], y[1], y[0]};`, PAD), 'inout', [1, 2, 3]],
  'a module below on a driven bit': [V("pad u (b, y[3], q[3]);\nassign y[3] = a ? b : 1'bz;\nassign q[2:0] = {y[2], y[1], y[0]};", PAD), 'inout', [0, 1, 2]],
  'two modules below on one bit, one that reads it and one that drives it': [V("pad u (b, y[0], q[0]);\ndrv v (a, b, y[0]);\nassign q[3:1] = y[3:1];", `${PAD}${DRV}`), 'inout', [1, 2, 3]],
  'two modules below on one bit, its driver driving another': [V("two u (a, b, y[1:0], q[1:0]);\ndrv v (b, a, y[0]);\nassign q[3:2] = y[3:2];", `${DRV}module two(input a, b, inout [1:0] p, output [1:0] o);\n  assign p[0] = 1'bz;\n  assign p[1] = a ? b : 1'bz;\n  assign o = {p[0], p[1]};\nendmodule\n`), 'inout', [2, 3]],
  'two modules below on one bit, one that assigns another only': [V("two u (a, b, y[1:0], q[1:0]);\ndrv v (b, a, y[0]);\nassign q[3:2] = y[3:2];", `${DRV}module two(input a, b, inout [1:0] p, output [1:0] o);\n  assign p[1] = a ? b : 1'bz;\n  assign o = {p[0], p[1]};\nendmodule\n`), 'inout', [2, 3]],
  'three modules, a bit of one that only a module inside it is on, off': [V("two u (a, b, {y[3], y[2]}, q[3]);\nassign y[3:2] = b ? {a, a} : 2'bz;\nassign q[2:0] = y[2:0];", `${PAD}module two(input a, b, inout [1:0] p, output o);\n  wire n;\n  pad x (a, p[1], n);\n  assign p[0] = a ? b : 1'bz;\n  assign o = n ^ p[0];\nendmodule\n`), 'inout', [0, 1]],
  'a concatenation of two bits': [V("two u (a, b, {y[3], y[0]}, q[1:0]);\nassign q[3:2] = y[2:1];", "module two(input a, b, inout [1:0] p, output [1:0] o);\n  assign p[0] = 1'bz;\n  assign p[1] = a ? b : 1'bz;\n  assign o = {p[0], p[1]};\nendmodule\n"), 'inout', [0, 1, 2]],
  'two levels below': [V("mid u (a, y[2:1], q[1:0]);\nassign y[0] = a ? b : 1'bz;\nassign q[3:2] = {y[3], y[0]};", `${PAD}module mid(input i, inout [1:0] p, output [1:0] o);\n  pad x (i, p[1], o[1]);\n  pad v (i, p[0], o[0]);\nendmodule\n`), 'inout', [1, 2, 3]],
};
// (a bit that one module leaves off, among its other bits, and another drives: two drivers, made one, #10895)
const ONE = ['signal y: its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is (line 9)'];
const SAID = { 'three modules, a bit of one that only a module inside it is on, off': [ONE[0].replace('line 9', 'line 11')], 'two modules below on one bit, its driver driving another': ONE, 'two modules below on one bit, one that assigns another only': [ONE[0].replace('line 9', 'line 8')] };

/** The source and its netlist under one harness, y driven from outside bit by bit: their first difference, the bits of q known at times, the warnings. */
async function built(text) {
  const src = [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }], lines = [];
  assert.deepEqual(flowFrontEnd(src, 't').errors, []);
  const syn = await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  const harness = { path: 'h.v', lang: 'verilog', text: `module h(input a, b, input [3:0] x, xen, output [3:0] q);\nwire [3:0] y;\n${[0, 1, 2, 3].map(k => `assign y[${k}] = xen[${k}] ? 1'bz : x[${k}];`).join('\n')}\nt d (a, b, y, q);\nendmodule` };
  const r = rng('idle'), bits = n => BigInt(Math.floor(r() * 2 ** n)), stim = Array.from({ length: 150 }, () => ({ a: bits(1), b: bits(1), x: bits(4), xen: bits(4) }));
  const run = sources => { const f = frontEnd(sources, 'h'); assert.ok(f.design, f.reason); return runSilinx(f.design, { clocks: [], sim: {}, stim, outs: ['q'], power: false }); };
  const rtl = run([...primitiveSources(src), ...src, harness]), net = run([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text: syn.files['t_yosys.v'] }, harness]);
  return { differs: compareRuns(rtl, net, [['q', 4]]), known: rtl.reduce((m, o) => m | (15n & ~o.q.x), 0n), warnings: [...(syn.warnings ?? []), ...lines.filter(l => /^Warning/.test(l))] };
}
const input = text => synthesisInput(elaborate(compile([{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }]), 't'));
const direction = text => /\b(input|inout|output) \w+ \[3:0\] y\b/.exec(text)?.[1];

for (const [name, [text, dir, idle]] of Object.entries(CASES)) test(`#11647 an inout port only read, ${name}: the netlist reads its pins, ${name in SAID ? 'its warning' : 'no warning'}`, { timeout: 300000 }, async () => {
  const s = input(text), warnings = SAID[name] ?? [];
  assert.equal(direction(s.text), dir);
  assert.deepEqual((s.idle ?? []).map(x => `${x.port}[${x.bit}]`).sort(), idle.map(i => `y[${i}]`));
  assert.deepEqual(s.warnings, warnings);
  assert.deepEqual(await built(text), { differs: null, known: 15n, warnings });
});

test('#11647 an inout whose every bit is driven is synthesized as it was', () => {
  for (const text of [V(`assign y = a ? {4{b}} : 4'bz;\n${READ}`), V("genvar k;\ngenerate for (k = 0; k < 4; k = k + 1) begin : g\n  IOBUF u (.I(a), .T(b), .O(q[k]), .IO(y[k]));\nend endgenerate"),
    H(`  y <= f(a);\n${READH}`, "  function f(x : std_logic) return std_logic_vector is begin if x = '1' then return \"0000\"; end if; return \"ZZZZ\"; end;\n")]) {
    const src = [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }], s = synthesisInput(elaborate(compile([...primitiveSources(src), ...src]), 't'));
    assert.equal(direction(s.text), 'inout');
    assert.equal(s.idle, undefined);
    assert.ok(!/__drv/.test(s.text), s.text);
  }
});
