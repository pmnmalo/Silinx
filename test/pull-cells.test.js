// PULLUP, PULLDOWN and KEEPER instantiated (#10757; KEEPER's model, #10864): the pull of the pin's pad, in the routed design and its
// bitstream, on the Spartan-3E, the Spartan-6 and, in its constraints, the 7-series; on a net inside the device the net is 1 when nothing
// drives it. Each netlist against its source in simulation, the messages exact, as ISE 14.7's cases say.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compile, elaborate } from '../core/compile.js';
import { primitiveSources, UNISIM_SOURCE } from '../core/unisim.js';
import { flowFrontEnd, synthesisInput, synthesizeOpen } from '../core/synth-front.js';
import { pullsToPads } from '../packages/silinx-hdl/src/pull-cells.js';
import { yosysNode } from '../packages/silinx-fpga/src/synth-open-node.js';
import { readYosysJson } from '../packages/silinx-fpga/src/fpga/netlist.js';
import { withPadSettings } from '../packages/silinx-fpga/src/pad-settings.js';
import { UCF, readConstraints } from '../packages/silinx-fpga/src/constraints.js';
import { XDC } from '../packages/silinx-fpga/src/xdc.js';
import { runFlow, loadDeviceCache } from '../packages/silinx-fpga/src/node.js';
import { nextpnrNode } from '../packages/silinx-fpga/src/nextpnr-node.js';
import { loadDb } from '../packages/silinx-fpga/src/fpga/bitdb-node.js';
import { parseXdl } from '../packages/silinx-fpga/src/xdl.js';
import { frontEnd, runSilinx, compareRuns, rng } from './diff-synth.js';

const sources = text => { const s = [{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }]; return [...primitiveSources(s), ...s]; };
const design = text => { const d = elaborate(compile(sources(text)), 't'); assert.deepEqual(d.diags, []); return d; };
/** A whole synthesis: the pulls by pin, what is said, the netlist. */
async function synth(text, constraints = null, format = UCF) {
  assert.deepEqual(flowFrontEnd([{ path: 't', lang: /^library/.test(text) ? 'vhdl' : 'verilog', text }], 't').errors, []);
  const lines = [], r = await synthesizeOpen(design(text), { run: yosysNode, onLine: l => lines.push(l) });
  assert.deepEqual(lines.filter(l => /^Warning/.test(l)), []);
  const { model, warnings } = withPadSettings(readConstraints(format, constraints), readYosysJson(r.files['t.json']), { ucf: format === UCF });
  assert.doesNotMatch(r.files['t_yosys.v'], /\b(PULLUP|PULLDOWN|KEEPER)\b/);
  return { pulls: Object.fromEntries(Object.entries(model?.assignments ?? {}).map(([n, a]) => [n, a.pull])), said: [...r.warnings, ...warnings], net: r.files['t_yosys.v'] };
}
const T = (ports, body) => `module t(${ports});\n${body}\nendmodule\n`;
const PIN = (cell, dir = 'inout') => T(`input a, ${dir} y, output q`, `${cell} p (.O(y));\nassign q = y ^ a;`);
const TRI = "assign n = s ? a : 1'bz;\nassign n = u ? b : 1'bz;";
const ONE = 'signal n: its tri-state drivers are made one, in logic: the OR of those that are on, 1 when none is (line 2)';
const READ = 'signal n: a tri-state net that logic reads is made of logic: it reads 1 when nothing drives it (line 2)';

test('#10757 on a pin: the pad\'s pull, its cell gone, nothing said', { timeout: 600000 }, async () => {
  for (const [text, want] of [
    [PIN('PULLUP', 'input'), { y: 'up' }], [PIN('PULLDOWN', 'input'), { y: 'down' }],
    [PIN('PULLUP'), { y: 'up' }], [PIN('PULLDOWN'), { y: 'down' }], [PIN('KEEPER'), { y: 'keeper' }],
    [T('input a, t, inout io, output r', 'IOBUF x (.I(a), .T(t), .IO(io), .O(r));\nKEEPER k (.O(io));'), { io: 'keeper' }],
    [T('input a, t, output io', 'OBUFT x (.I(a), .T(t), .O(io));\nPULLUP p (.O(io));'), { io: 'up' }],
    [T('input a, t, inout io, output r', "assign io = t ? 1'bz : a;\nassign r = io;\nPULLUP p (.O(io));"), { io: 'up' }],
    [T('input a, b, output q', 'assign q = a & b;\nPULLUP p (.O(q));'), { q: 'up' }],
    // (a bus's bits; the same pull twice; one in a module, on a part of the top's bus; a net copied to the pin)
    [T('input a, inout [2:0] y, output q', 'PULLUP p (.O(y[2]));\nPULLUP r (.O(y[2]));\nPULLDOWN d (.O(y[0]));\nassign q = ^y ^ a;'), { 'y<2>': 'up', 'y<0>': 'down' }],
    [`module m(inout z, output r);\nPULLUP p (.O(z));\nassign r = z;\nendmodule\n${T('input a, inout [1:0] y, output q', 'wire r;\nm u (.z(y[1]), .r(r));\nassign q = r ^ y[0] ^ a;')}`, { 'y<1>': 'up' }],
    [T('input a, t, output io', "wire w;\nassign w = t ? 1'bz : a;\nassign io = w;\nPULLUP p (.O(w));"), { io: 'up' }],
    [`library ieee; use ieee.std_logic_1164.all; library unisim; use unisim.vcomponents.all;\nentity t is port (a, e : in std_logic; y : inout std_logic_vector(3 downto 2); q : out std_logic); end;
architecture r of t is begin\n  p : PULLUP port map (O => y(3));\n  k : KEEPER port map (O => y(2));\n  y(3) <= a when e = '1' else 'Z';\n  q <= y(3) xor y(2);\nend;`, { 'y<1>': 'up', 'y<0>': 'keeper' }],
  ]) { const r = await synth(text); assert.deepEqual([r.pulls, r.said], [want, []], text); }
});

test('#10757 the constraints\' pull is taken over it, nothing said; a different pull twice on a pin is refused at the second', { timeout: 300000 }, async () => {
  const of = async (...x) => { const { pulls, said } = await synth(...x); return [pulls, said]; };
  assert.deepEqual(await of(PIN('PULLUP'), 'NET "y" PULLDOWN;'), [{ y: 'down' }, []]);
  assert.deepEqual(await of(PIN('PULLUP'), 'set_property PACKAGE_PIN V17 [get_ports y]', XDC), [{ y: 'up' }, []]);
  assert.deepEqual(await of(PIN('PULLUP'), 'set_property PULLTYPE KEEPER [get_ports y]', XDC), [{ y: 'keeper' }, []]);
  assert.deepEqual(await of(PIN('PULLUP'), null, XDC), [{ y: 'up' }, []]);
  await assert.rejects(synth(T('input a, inout y, output q', 'PULLUP p (.O(y));\nPULLDOWN d (.O(y));\nassign q = y ^ a;')), { message: 'Port <y>: it has both a PULLUP (p) and a PULLDOWN (d) (line 3)', file: 't' });
  await assert.rejects(synth(T('input a, inout [1:0] y, output q', 'KEEPER k (.O(y[1]));\nPULLUP p (.O(y[1]));\nassign q = ^y ^ a;')), { message: 'Port <y<1>>: it has both a KEEPER (k) and a PULLUP (p) (line 3)' });
});

/** The source and the netlist on 200 vectors: their first difference; the pin `io`, if any, driven from outside at times and pulled up there too. */
function differ(text, net, ins, { io = false, stim = x => x } = {}) {
  const h = { path: 'h.v', lang: 'verilog', text: `module h(input ${[...ins, 'x', 'xen'].join(', ')}, output q);\n${io ? "wire io;\nassign io = xen ? 1'bz : x;\nPULLUP hp (.O(io));\n" : ''}t d (${[...ins, 'q', ...(io ? ['io'] : [])].map(p => `.${p}(${p})`).join(', ')});\nendmodule` };
  const r = rng('pulls'), bit = () => BigInt(Math.floor(r() * 2)), all = Array.from({ length: 200 }, () => stim(Object.fromEntries([...ins, 'x', 'xen'].map(i => [i, bit()]))));
  const run = s => { const f = frontEnd(s, 'h'); assert.ok(f.design, f.reason); return runSilinx(f.design, { clocks: [], sim: {}, stim: all, outs: ['q'], power: false }); };
  const rtl = run([...sources(text).filter(s => s.path === 't'), UNISIM_SOURCE, h]);
  assert.ok(rtl.every(y => !y.q.x), 'the source is known at every vector');
  return compareRuns(rtl, run([UNISIM_SOURCE, { path: 'n.v', lang: 'verilog', text: net }, h]), [['q', 1]]);
}

test('#10757 on a net inside the device: 1 when nothing drives it, a PULLDOWN\'s 0 not kept and said; the netlist does what the source does', { timeout: 600000 }, async () => {
  const low = line => `p: a PULLDOWN on a net inside the device, which has no pull: the net is 1 when nothing drives it, not 0 (line ${line})`;
  const inner = (cell, body = TRI) => T('input a, b, s, u, output q', `wire n; ${body}\n${cell} p (.O(n));\nassign q = ~n;`), INS = ['a', 'b', 's', 'u'];
  const once = x => ({ ...x, u: x.s ? 0n : x.u });   // (never both on)
  for (const [text, said, opts] of [
    [inner('PULLUP'), [ONE], { stim: once }],
    [inner('PULLDOWN'), [low(4), ONE], { stim: x => ({ ...x, u: x.s ? 0n : 1n }) }],   // (one on: at none on the two differ, as said)
    [inner('PULLUP', "assign n = s ? a : 1'bz;"), [READ], {}],
    // (a net always driven; one that nothing drives: the pull's level)
    [inner('PULLDOWN', 'assign n = a & b;'), [], {}],
    [inner('PULLUP', ''), [], {}], [inner('PULLDOWN', ''), [], {}],
    [T('input a, b, s, u, output q', 'wire [1:0] n;\nPULLUP p (.O(n[1]));\nPULLDOWN d (.O(n[0]));\nassign q = n[1] ? n[0] ^ a : b;'), [], {}],
    [`module m(input z, output r);\nPULLUP p (.O(z));\nassign r = z;\nendmodule\n${T('input a, b, s, u, output q', 'wire [1:0] n; wire r;\nassign n[0] = b;\nm v (n[1], r);\nassign q = r ? a : n[0];')}`, [], {}],
  ]) { const r = await synth(text); assert.deepEqual([r.pulls, r.said], [{}, said], text); assert.equal(differ(text, r.net, INS, opts), null, text); }
});

test('#10757 on a pin, the netlist does what the source does, the pin driven from outside at times', { timeout: 300000 }, async () => {
  for (const body of ["assign io = t ? 1'bz : a;\nassign q = io;\nPULLUP p (.O(io));", 'IOBUF x (.I(a), .T(t), .IO(io), .O(q));\nPULLUP p (.O(io));']) {
    const text = T('input a, t, inout io, output q', body), r = await synth(text);
    assert.deepEqual([r.pulls, r.said], [{ io: 'up' }, []]);
    assert.equal(differ(text, r.net, ['a', 't'], { io: true, stim: x => ({ ...x, xen: x.t ? x.xen : 1n }) }), null, body);
  }
});

test('#10757 a design with none of them is the same object; its text says each bit\'s pull, the leftmost first', () => {
  const d = design(T('input a, output q', 'assign q = a;'));
  assert.equal(pullsToPads(d).design, d);
  const { text } = synthesisInput(design(T('input a, inout [2:0] y, output q', 'PULLUP p (.O(y[2]));\nKEEPER k (.O(y[0]));\nassign q = ^y ^ a;')));
  assert.match(text, /\(\* pad_pull = "PULLUP,NONE,KEEPER" \*\) inout /);
});

test('#10864 KEEPER in the simulation: the net\'s last value while nothing drives it, weakly', () => {
  const h = T('input a, s, b, u, output q', "wire n;\nassign n = s ? a : 1'bz;\nassign n = u ? b : 1'bz;\nKEEPER k (.O(n));\nassign q = n;");
  const f = frontEnd(sources(h), 't'), v = (a, s, b, u) => ({ a: BigInt(a), s: BigInt(s), b: BigInt(b), u: BigInt(u) });
  assert.ok(f.design, f.reason);
  const out = runSilinx(f.design, { clocks: [], sim: {}, outs: ['q'], power: false, stim: [v(1, 1, 0, 0), v(0, 0, 0, 0), v(0, 1, 0, 0), v(1, 0, 1, 0), v(0, 0, 1, 1), v(0, 0, 0, 0)] });
  assert.deepEqual(out.map(y => (y.q.x ? 'x' : Number(y.q.v))), [1, 1, 0, 0, 1, 1]);
});

test('#10757 the Spartan-3E\'s routed design has them, to the bitstream', { timeout: 600000 }, async () => {
  const lines = [], files = {}, part = 'xc3s250ecp132-4', device = loadDeviceCache(part), db = loadDb(part, { graph: device });
  const text = T('input a, t, inout [2:0] y, inout io, output q', "PULLUP p (.O(y[2]));\nPULLDOWN d (.O(y[1]));\nKEEPER k (.O(y[0]));\nassign io = t ? 1'bz : a;\nPULLUP o (.O(io));\nassign q = ^y ^ io;");
  const r = await runFlow({ top: 't', family: 'spartan3e', part, device: 'xc3s250e', pkg: 'cp132', steps: ['synth', 'translate', 'map', 'par', 'bitgen'], seed: 1, effort: 1, startupClk: 'JtagClk', engine: 'nextpnr' }, {
    log: l => lines.push(String(l)), frontEnd: flowFrontEnd, sources: () => [{ path: 't.v', lang: 'verilog', text }], ucf: null, ucfName: null, device: () => device, bitDb: () => db,
    yosys: yosysNode, nextpnr: { spartan3e: nextpnrNode() }, write: (n, d) => { files[n] = d; return n; }, read: n => files[n] ?? null, save: () => {} });
  assert.ok(r.ok, lines.join('\n'));
  assert.deepEqual(lines.filter(l => /WARNING|ERROR/.test(l)), []);
  assert.ok(Object.keys(files).some(n => /\.bit$/.test(n)));
  const xdl = parseXdl(files[Object.keys(files).find(n => /routed\.xdl$/.test(n))]).insts, pull = n => /\bPULL::?(\w+|#OFF)/.exec(files[Object.keys(files).find(x => /routed\.xdl$/.test(x))].split(`inst "${n}"`)[1].split(';')[0])?.[1];
  assert.ok(xdl.length);
  assert.deepEqual(['y<2>', 'y<1>', 'y<0>', 'io'].map(pull), ['PULLUP', 'PULLDOWN', 'KEEPER', 'PULLUP']);
});
