// A module's inout connected to a part of a bus, synthesized (#10874): the simulation makes two copies of it, one each way (#4360), which the
// synthesis refused ("expression 'resx' not supported by synthesis"). It is one net: each netlist here does what its source does, with
// other drivers on the bus from outside, in the pads' values and in what the design reads.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources, UNISIM_SOURCE } from '../core/unisim.js';
import { flowFrontEnd, synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { frontEnd, runSilinx, compareRuns, rng } from './diff-synth.js';

const BUS = 'inout [3:0] y';
const top = (body, bus = BUS) => `module t(input a, b, en, e2, ${bus}, output [3:0] q);\n${body}\nendmodule\n`;
const pad = (body, io = 'inout io') => `module pad(input i, t, output o, ${io});\n${body}\nendmodule\n`;
const Z = pad("assign io = t ? 1'bz : i;\nassign o = io;"), IOB = pad('IOBUF x (.I(i), .T(t), .O(o), .IO(io));'), ONE = 'pad u (a, en, q[0], y[0]);';
const RD = pad('assign o = io ^ i;');
const LOOP = 'genvar k;\ngenerate for (k = 0; k < 4; k = k + 1) begin : g\n  pad u (a ^ k[0], en ^ k[1], q[k], y[k]);\nend endgenerate';
const VHDL = (body) => `library ieee; use ieee.std_logic_1164.all;
entity pad is port (i, t : in std_logic; o : out std_logic; io : inout std_logic); end;
architecture r of pad is begin
  io <= 'Z' when t = '1' else i;
  o <= io;
end;
library ieee; use ieee.std_logic_1164.all;
entity t is port (a, b, en, e2 : in std_logic; y : inout std_logic_vector(3 downto 0); q : out std_logic_vector(3 downto 0)); end;
architecture r of t is begin
${body}
end;`;

/** The design's source and its netlist under one harness (y driven from outside too, bit by bit): their first difference, and the cells. */
async function built(text, { input = false } = {}) {
  const src = [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }], lines = [];
  assert.deepEqual(flowFrontEnd(src, 't').errors, []);
  const syn = await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), 't'), { run: yosysNode, onLine: l => lines.push(l) });
  const harness = { path: 'h.v', lang: 'verilog', text: `module h(input a, b, en, e2, input [3:0] x, xen, output [3:0] q, seen);\nwire [3:0] y;\n${[0, 1, 2, 3].map(k => `assign y[${k}] = ${input ? '' : `xen[${k}] ? 1'bz : `}x[${k}];`).join('\n')}\nassign seen = y;\nt d (a, b, en, e2, y, q);\nendmodule` };
  const r = rng('inout'), bit = () => (r() < 0.5 ? 1n : 0n), nib = () => BigInt(Math.floor(r() * 16));
  const stim = Array.from({ length: 200 }, () => ({ a: bit(), b: bit(), en: bit(), e2: bit(), x: nib(), xen: nib() }));
  const run = (sources) => { const f = frontEnd(sources, 'h'); assert.ok(f.design, f.reason); return runSilinx(f.design, { clocks: [], sim: {}, stim, outs: ['q', 'seen'], power: false }); };
  const rtl = run([...primitiveSources(src), ...src, harness]), net = run([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text: syn.files['t_yosys.v'] }, harness]);
  const known = (n) => rtl.reduce((m, o) => m | (15n & ~o[n].x), 0n);
  return { differs: compareRuns(rtl, net, [['q', 4], ['seen', 4]]), known: known('q'), warnings: [...(syn.warnings ?? []), ...lines.filter(l => /^Warning/.test(l))] };
}

const CASES = {
  'a bit': [Z + top(ONE), 1n],
  'a generate loop': [Z + top(LOOP), 15n],
  'a slice': [pad("assign io = t ? 2'bz : {i, ~i};\nassign o = ^io;", 'inout [1:0] io') + top('pad u (a, en, q[0], y[2:1]);'), 1n],
  'an IOBUF inside': [IOB + top(ONE), 1n],
  'an IOBUF inside, a loop': [IOB + top(LOOP), 15n],
  'an OBUFT inside': [pad('OBUFT x (.I(i), .T(t), .O(io));\nassign o = ~i;') + top(ONE), 1n],
  'an IOBUF on a bit, no module': [top('IOBUF u (.I(a), .T(en), .O(q[0]), .IO(y[0]));'), 1n],
  'two levels down': [Z + 'module m(input i, t, output o, inout [1:0] p);\npad x (i, t, o, p[1]);\nendmodule\n' + top('m u (a, en, q[0], y[3:2]);'), 1n],
  'two modules on one bit': [Z + top(`${ONE}\npad v (b, e2, q[1], y[0]);`), 3n],
  'one that only reads': [RD + top("assign y[0] = en ? 1'bz : a;\npad u (b, en, q[0], y[0]);"), 1n],
  'one that always drives, an internal bus': [pad('assign io = i;\nassign o = t;') + top('wire [1:0] n;\npad u (a, en, q[0], n[1]);\nassign q[1] = ~n[1];'), 3n],
  'one that only reads, a net of the design': [RD + top('wire [1:0] n;\nassign n = {a & b, a | e2};\npad u (b, en, q[0], n[1]);\nassign q[1] = n[0];'), 3n],
  'one that only reads, a part of its module\'s input': [RD + 'module m(input [1:0] p, input i, output o);\npad x (i, i, o, p[1]);\nendmodule\n' + top('wire [3:0] n = {a, b, en, e2};\nm u (n[3:2], b, q[0]);'), 1n],
  'VHDL, a bit': [VHDL('  u : entity work.pad port map (a, en, q(0), y(0));'), 1n],
  'VHDL, a loop': [VHDL('  g : for k in 0 to 3 generate\n    u : entity work.pad port map (a, en, q(k), y(k));\n  end generate;'), 15n],
};
// (#10881: a concatenation, and VHDL's port associated by elements: a pair of copies for each part)
const PAD2 = pad("assign io = t ? 2'bz : {i, ~i};\nassign o = ^io;", 'inout [1:0] io'), VHDL2 = (map) => VHDL(`  u : entity work.pad port map (${map});`)
  .replace('io : inout std_logic)', 'io : inout std_logic_vector(1 downto 0))').replace("io <= 'Z' when t = '1' else i;\n  o <= io;", "io <= \"ZZ\" when t = '1' else i & not i;\n  o <= io(1) xor io(0);");
const CONCAT = {
  'a concatenation': [PAD2 + top('pad u (a, en, q[0], {y[3], y[0]});'), 1n],
  'a concatenation of slices, crossed': [pad("assign io = t ? 4'bz : {i, ~i, i, 1'b1};\nassign o = ^io;", 'inout [3:0] io') + top('pad u (a, en, q[0], {y[1:0], y[3:2]});'), 1n],
  'one nested, with a whole net': [pad("assign io = t ? 3'bz : {i, ~i, i};\nassign o = ^io;", 'inout [2:0] io') + top('wire n;\npad u (a, 1\'b0, q[0], {{y[3], n}, y[0]});\nassign q[1] = ~n;'), 3n],
  'one inside a module, two levels down': [PAD2 + 'module m(input i, t, output o, inout [2:0] p);\npad x (i, t, o, {p[0], p[2]});\nendmodule\n' + top('m u (a, en, q[0], y[3:1]);'), 1n],
  'IOBUFs inside': [pad('wire n;\nIOBUF x (.I(i), .T(t), .O(o), .IO(io[0]));\nIOBUF v (.I(~i), .T(~t), .O(n), .IO(io[1]));', 'inout [1:0] io') + top('pad u (a, en, q[0], {y[3], y[0]});'), 1n],
  'an array of instances on one': [Z + top('pad u [1:0] (a, en, q[1:0], {y[3], y[0]});'), 3n],
  'two modules, each its own': [PAD2 + top('pad u (a, en, q[0], {y[3], y[0]});\npad v (b, e2, q[1], {y[1], y[2]});'), 3n],
  'one that only reads it': [pad('assign o = ^io ^ i;', 'inout [1:0] io') + top("assign y[0] = en ? 1'bz : a;\npad u (b, en, q[0], {y[3], y[0]});"), 1n],
  'VHDL, by elements': [VHDL2('i => a, t => en, o => q(0), io(1) => y(3), io(0) => y(0)'), 1n],
  'VHDL, by a slice': [VHDL2('i => a, t => en, o => q(0), io(1 downto 0) => y(2 downto 1)'), 1n],
};
// (what the tri-states are made, #10895)
const SAID = {
  'two modules on one bit': ['signal y: its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is (line 5)'],
  'one nested, with a whole net': ['signal n: a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it (line 6)'],
};
/** The case's text, the bits of q it does not drive at 0 (Yosys warns of a wire with no driver). */
const tied = (text, q) => [0, 1, 2, 3].filter(k => !(q >> BigInt(k) & 1n))
  .reduce((t, k) => (/^library/.test(t) ? t.replace(/\nend;$/, `\n  q(${k}) <= '0';\nend;`) : t.replace(/\nendmodule\n$/, `\nassign q[${k}] = 1'b0;\nendmodule\n`)), text);
for (const [name, [text, q]] of [...Object.entries(CASES), ...Object.entries(CONCAT)]) {
  test(`${name in CONCAT ? '#10881' : '#10874'} a module's inout on a part of a bus, ${name}: the netlist does what the source does`, { timeout: 300000 }, async () => {
    const r = await built(tied(text, q));
    assert.equal(r.differs, null);
    assert.equal(r.known & q, q, 'what the design reads is known at times');
    assert.deepEqual(r.warnings, SAID[name] ?? []);
  });
}

test('#10874 the bus an input of the design: the module reads it, one and two levels down', { timeout: 300000 }, async () => {
  for (const text of [pad('assign o = io ^ i;') + top('pad u (a, en, q[0], y[1]);', 'input [3:0] y'),
    pad('assign o = io ^ i;') + 'module m(input i, t, output o, inout [1:0] p);\npad x (i, t, o, p[1]);\nendmodule\n' + top('m u (a, en, q[0], y[3:2]);', 'input [3:0] y')]) {
    const r = await built(tied(text, 1n), { input: true });
    assert.deepEqual([r.differs, r.known & 1n, r.warnings], [null, 1n, []]);
  }
});
