// A pin that a pad cell of the design drives (OBUFT, IOBUF) and that the design reads directly too (#10882): what reads it gets the pad's own
// input buffer, so each design here is synthesized to a netlist that does what its source does, with another driver on the pin; a pin
// with an input buffer of the design and another reader is refused at the buffer's line, as XST does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources, UNISIM_SOURCE } from '../core/unisim.js';
import { flowFrontEnd, synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readThroughPads } from '../packages/silinx-fpga/src/pad-readers.js';
import { frontEnd, runSilinx, compareRuns, rng } from './diff-synth.js';

const sources = text => [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }];
const design = src => elaborate(compile([...primitiveSources(src), ...src]), 't');
async function synth(text) {
  const src = sources(text), lines = [];
  assert.deepEqual(flowFrontEnd(src, 't').errors, []);
  const r = await synthesizeOpen(design(src), { run: yosysNode, onLine: l => lines.push(l) });
  return { ...r, said: [...r.warnings, ...lines.filter(l => /^Warning/.test(l))], top: JSON.parse(r.files['t.json']).modules.t };
}
/** The source and the netlist, 200 vectors, the pin io (w bits) driven from outside too: their first difference, and the bits of `out` known at times. */
function differ(text, net, { w = 1, ins = ['a', 't'], outs = [['r', 1]], clocks = [] }) {
  const src = sources(text), v = n => (n > 1 ? `[${n - 1}:0] ` : ''), all = [...clocks, ...ins];
  const h = { path: 'h.v', lang: 'verilog', text: `module h(input ${all.join(', ')}, input ${v(w)}x, xen, ${outs.map(([o, n]) => `output ${v(n)}${o}`).join(', ')}, output ${v(w)}seen);
wire ${v(w)}io;\n${Array.from({ length: w }, (_, k) => (w > 1 ? `assign io[${k}] = xen[${k}] ? 1'bz : x[${k}];` : "assign io = xen ? 1'bz : x;")).join('\n')}\nassign seen = io;
t d (${[...all, 'io', ...outs.map(o => o[0])].map(p => `.${p}(${p})`).join(', ')});\nendmodule` };
  const r = rng('pads'), bits = n => BigInt(Math.floor(r() * 2 ** n));
  const stim = Array.from({ length: 200 }, () => ({ ...Object.fromEntries(ins.map(i => [i, bits(1)])), x: bits(w), xen: bits(w) }));
  const run = s => { const f = frontEnd(s, 'h'); assert.ok(f.design, f.reason); return runSilinx(f.design, { clocks, sim: {}, stim, outs: [...outs.map(o => o[0]), 'seen'], power: false }); };
  const rtl = run([...primitiveSources(src), ...src, h]), got = run([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text: net }, h]);
  for (const [o, n] of outs) assert.equal(rtl.reduce((m, y) => m | ~y[o].x, 0n) & ((1n << BigInt(n)) - 1n), (1n << BigInt(n)) - 1n, `${o} known at times`);
  return compareRuns(rtl, got, [...outs, ['seen', w]]);
}
const mod = (ports, body) => `module t(${ports});\n${body}\nendmodule\n`;
const X = (more = '') => `OBUFT x (.I(a), .T(t), .O(io)${more});`;

const CASES = {
  'an OBUFT, the pin copied to an output': [mod('input a, t, inout io, output r', `${X()}\nassign r = io;`), { IBUF: 2, IOBUF: 1, OBUF: 1 }],
  'an IOBUF, its O open': [mod('input a, t, inout io, output r', 'IOBUF x (.I(a), .T(t), .O(), .IO(io));\nassign r = io;'), { IBUF: 2, IOBUF: 1, OBUF: 1 }],
  'an IOBUF, its O used': [mod('input a, t, inout io, output r, s', 'IOBUF x (.I(a), .T(t), .O(s), .IO(io));\nassign r = io;'), { IBUF: 2, IOBUF: 1, OBUF: 2 }, { outs: [['r', 1], ['s', 1]] }],
  'an OBUFT, the pin read by logic and a flip-flop': [mod('input c, a, t, inout io, output reg r, output s', `${X()}\nalways @(posedge c) r <= io;\nassign s = io ^ a;`),
    { BUFG: 1, FDRE: 1, IBUF: 3, IOBUF: 1, LUT2: 1, OBUF: 2 }, { clocks: ['c'], outs: [['r', 1], ['s', 1]] }],
  'OBUFTs in modules, on the bits of a bus': [`module pad(input i, t, output o, inout p);\nOBUFT x (.I(i), .T(t), .O(p));\nassign o = p;\nendmodule\n${mod('input a, b, t, inout [1:0] io, output [1:0] r', 'pad u (a, t, r[0], io[0]);\npad v (b, ~t, r[1], io[1]);')}`,
    { IBUF: 3, INV: 1, IOBUF: 2, OBUF: 2 }, { w: 2, ins: ['a', 'b', 't'], outs: [['r', 2]] }],
  'an OBUFT, in VHDL': [`library ieee; use ieee.std_logic_1164.all;\nlibrary unisim; use unisim.vcomponents.all;
entity t is port (a, t : in std_logic; io : inout std_logic; r : out std_logic); end;
architecture x of t is begin\n  x : OBUFT port map (I => a, T => t, O => io);\n  r <= not io;\nend;\n`, { IBUF: 2, INV: 1, IOBUF: 1, OBUF: 1 }],
};
for (const [name, [text, cells, opts = {}]] of Object.entries(CASES)) {
  test(`#10882 a pin driven by a pad cell and read directly, ${name}: the netlist does what the source does`, { timeout: 300000 }, async () => {
    const r = await synth(text);
    assert.deepEqual(r.said, []);
    assert.deepEqual(r.cells, cells);
    assert.equal(differ(text, r.files['t_yosys.v'], opts), null);
    assert.match(r.files['t_stat.txt'], /\bIOBUF\b/, 'the report\'s count is the netlist\'s');
    assert.doesNotMatch(r.files['t_stat.txt'], /\bOBUFT\b/);
  });
}

test('#10882 an OBUFT made an IOBUF keeps its name, its parameters and its attributes', { timeout: 300000 }, async () => {
  const r = await synth(mod('input a, t, inout io, output r', '(* PULLUP = "TRUE" *) OBUFT #(.DRIVE(8), .SLEW("FAST"), .IOSTANDARD("LVCMOS33")) x (.I(a), .T(t), .O(io));\nassign r = io;'));
  const x = r.top.cells.x;
  assert.equal(x.type, 'IOBUF');
  assert.deepEqual([parseInt(x.parameters.DRIVE, 2), x.parameters.SLEW, x.parameters.IOSTANDARD], [8, 'FAST', 'LVCMOS33']);
  assert.deepEqual(x.connections.IO, r.top.ports.io.bits);
  assert.deepEqual(r.pads, [{ cell: 'x', port: 'io', was: 'OBUFT' }]);
});

test('#10882 the pin a clock: the clock buffer reads the pad\'s input buffer', { timeout: 300000 }, async () => {
  const { top, said } = await synth(mod('input a, t, d, inout io, output reg r', `${X()}\nalways @(posedge io) r <= d;`));
  const of = type => Object.values(top.cells).filter(c => c.type === type).map(c => c.connections);
  assert.deepEqual(said, []);
  assert.deepEqual(top.cells.x.connections.IO, top.ports.io.bits);
  assert.deepEqual(of('BUFG')[0].I, top.cells.x.connections.O);
  assert.deepEqual(of('FDRE')[0].C, of('BUFG')[0].O);
});

test('#10882 an input buffer\'s pin that something else reads, or with two of them: refused at the buffer\'s line', { timeout: 600000 }, async () => {
  const said = (cell, type, line) => `Port <a> has illegal connections. This port is connected to an input buffer (${cell}, ${type}) and other components: read the output of the buffer (line ${line})`;
  for (const [text, msg] of [
    [mod('input a, b, output r, s', 'IBUF x (.I(a), .O(s));\nassign r = a & b;'), said('x', 'IBUF', 2)],
    [mod('input a, output r, s', 'IBUF x (.I(a), .O(s));\nassign r = a;'), said('x', 'IBUF', 2)],
    [mod('input a, b, output r, s', 'wire n;\nIBUF x (.I(a), .O(s));\nIBUF y (.I(a), .O(n));\nassign r = n & b;'), said('y', 'IBUF', 4)],
    [mod('input a, d, output reg q, p', 'wire c;\nIBUFG x (.I(a), .O(c));\nalways @(posedge c) q <= d;\nalways @(posedge a) p <= ~d;'), said('x', 'IBUFG', 3)],
    [`module m(input i, output o);\nIBUF x (.I(i), .O(o));\nendmodule\n${mod('input a, b, output r, s', 'm u (a, s);\nassign r = a & b;')}`, said('u_x', 'IBUF', 2)],
  ]) await assert.rejects(synth(text), e => { assert.equal(e.message, msg); return true; });
});

test('#10882 a netlist with no such pin is not touched: a tri-state of the language, buffers read by their outputs, a pull', { timeout: 300000 }, async () => {
  for (const text of [
    mod('input a, t, inout io, output r', "assign io = t ? 1'bz : a;\nassign r = io;"),
    mod('input a, t, inout io, output r', 'IOBUF x (.I(a), .T(t), .O(r), .IO(io));'),
    mod('input a, t, output io', X()),
    mod('input a, b, output r', 'wire n;\nIBUF x (.I(a), .O(n));\nassign r = n & b;'),
    mod('input c, d, output reg q', 'wire n;\nIBUFG x (.I(c), .O(n));\nalways @(posedge n) q <= d;'),
    mod('inout a, input b, output r', 'wire n;\nIBUF x (.I(a), .O(n));\nPULLUP p (.O(a));\nassign r = n & b;'),
  ]) {
    const r = await synth(text);
    assert.equal(r.pads, undefined, text);
    assert.equal(readThroughPads(r.files['t.json'], 't'), null, text);
  }
  assert.deepEqual(synthesisInput(design(sources(CASES['an IOBUF, its O open'][0]))).instances.map(i => [i.name, i.at]), [['x', { file: 't', line: 2 }]]);
});

test('#10882 a top with an escaped name has its pin read through the pad too; an empty top has nothing to change', { timeout: 300000 }, async () => {
  const src = sources(mod('input a, t, inout io, output r', `${X()}\nassign r = io;`).replace('module t(', 'module \\1pad ('));
  const r = await synthesizeOpen(elaborate(compile([...primitiveSources(src), ...src]), '1pad'), { run: yosysNode });
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.cells, { IBUF: 2, IOBUF: 1, OBUF: 1 });
  assert.equal(readThroughPads({ modules: {} }, 't'), null);
  const e = await synthesizeOpen(elaborate(compile([{ path: 'e.v', lang: 'verilog', text: 'module e(output o);\nendmodule' }]), 'e'), { run: yosysNode });
  assert.equal(e.util.cells, 0);
});
