// A netlist with a logic loop (#11837): each step of the synthesis that evaluates a cone of LUTs (the critical LUTs made
// shallower, for each clock, through the MUXF5s; the wide decodes as BDDs) stops at the loop: the netlist kept as it is,
// no warning of its own (Yosys has said `found logic loop`), never the engine's "Maximum call stack size exceeded". The
// same netlists with no loop are worked on as before.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bddStage, muxf5Result, resynthStage } from '../src/synth-open-resynth.js';
import { LogicLoop, resynthCritical } from '../src/lut-resynth.js';
import { bddRemap } from '../src/synth-open-bdd.js';
import { pathEnds } from '../src/synth-open-path.js';
import { cellCounts, utilization } from '../src/synth-open.js';

const LOOP = { kept: false, failed: 'the design has a logic loop' };
const never = async () => assert.fail('Yosys is not run');
const ff = (d, q, clk) => ({ type: 'FDRE', parameters: {}, port_directions: { C: 'input', CE: 'input', D: 'input', R: 'input', Q: 'output' }, connections: { C: [clk], CE: ['1'], D: [d], R: ['0'], Q: [q] } });
const lut = (ins, out) => ({ type: `LUT${ins.length}`, parameters: { INIT: Array.from({ length: 1 << ins.length }, (_, m) => +(m === (1 << ins.length) - 1)).reverse().join('') },
  port_directions: { ...Object.fromEntries(ins.map((_, i) => [`I${i}`, 'input'])), O: 'output' }, connections: { ...Object.fromEntries(ins.map((b, i) => [`I${i}`, [b]])), O: [out] } });
const mux = (i0, i1, s, o) => ({ type: 'MUXF5', parameters: {}, port_directions: { I0: 'input', I1: 'input', S: 'input', O: 'output' }, connections: { I0: [i0], I1: [i1], S: [s], O: [o] } });
// the chains `chains` of LUT2s ({ clk, n, at, loop }: n LUTs on the D of a flip-flop of the clock `clk`, its signals from
// the number `at`; `loop`: its first LUT reads its last too), the other inputs registered
function netlist(chains, extra = {}) {
  const cells = { ...extra }, ports = {};
  for (const { clk, n, at, loop } of chains) {
    ports[`clk${clk}`] = { direction: 'input', bits: [clk] };
    for (let i = 0; i <= n; i++) { ports[`p${at + i}`] = { direction: 'input', bits: [at + i] }; cells[`r${at + i}`] = ff(at + i, at + 100 + i, clk); }
    for (let i = 1; i <= n; i++) cells[`c${at + i}`] = lut([i === 1 ? at + 100 : at + 200 + i - 1, at + 100 + i, ...(i === 1 && loop ? [at + 200 + n] : [])], at + 200 + i);
    cells[`out${at}`] = ff(at + 200 + n, at + 300, clk);
    ports[`q${at}`] = { direction: 'output', bits: [at + 300] };
  }
  return { modules: { top: { attributes: { top: '1' }, ports, cells, netnames: Object.fromEntries(Object.entries(ports).map(([k, v]) => [k, { bits: v.bits }])) } } };
}
const ends = nl => { const { worst, ends: es } = pathEnds(nl, 'top'); return es.filter(e => e.ns >= worst - 1e-9); };
const state = json => { const said = []; return { said, st: { chosen: { 'top.json': JSON.stringify(json) }, cells: cellCounts(json, 'top'), info: {}, slices: () => 1, sayNew: l => said.push(l) } }; };

test('#11837 resynthCritical: a cone round a loop is a LogicLoop, the same cone with none is made shallower', () => {
  assert.throws(() => resynthCritical(netlist([{ clk: 2, n: 4, at: 1000, loop: true }]), 'top', ends), e => e instanceof LogicLoop && e.message === LOOP.failed);
  assert.ok(resynthCritical(netlist([{ clk: 2, n: 4, at: 1000 }]), 'top', ends).luts > 0);
});

test('#11837 resynthStage: the netlist kept, no warning, Yosys not run', async () => {
  const { said, st } = state(netlist([{ clk: 2, n: 4, at: 1000, loop: true }]));
  const r = await resynthStage({ run: never, speed: true, top: 'top', withResynth: true }, st);
  assert.equal(r.chosen, st.chosen);
  assert.equal(r.cells, st.cells);
  assert.deepEqual([said, st.info.resynth], [[], LOOP]);
});

test('#11837 a loop on the path of a clock that is not the slowest: that clock left as it is, the synthesis goes on', async () => {
  // (the slowest clock's path through cells the resynthesis does not take: no change there, then the second clock's)
  const slow = { type: 'RAMB16_S36', parameters: {}, port_directions: { DO: 'output', DI: 'input', CLK: 'input' }, connections: { DO: [5001], DI: [5009], CLK: [3] } };
  const xor = (ci, li, o) => ({ type: 'XORCY', parameters: {}, port_directions: { CI: 'input', LI: 'input', O: 'output' }, connections: { CI: [ci], LI: [li], O: [o] } });
  const deep = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`x${i}`, xor('0', 5001 + i, 5002 + i)]));
  const { said, st } = state(netlist([{ clk: 2, n: 4, at: 1000, loop: true }], { slow, ...deep }));
  const { worst, ends: es } = pathEnds(JSON.parse(st.chosen['top.json']), 'top');
  assert.equal(es.find(e => e.ns === worst).clock, '3');
  const r = await resynthStage({ run: never, speed: true, top: 'top', withResynth: true }, st);
  assert.equal(r.chosen, st.chosen);
  assert.deepEqual([said, st.info.resynth], [[], undefined]);
});

test('#11837 muxf5Result: a loop through a MUXF5: the result as given, no warning', async () => {
  // (the chain's second LUT reads a MUXF5 whose LUTs read the chain's end)
  const json = netlist([{ clk: 2, n: 4, at: 1000 }], { f0: lut([1204, 1100], 1400), f1: lut([1204, 1101], 1401), m: mux(1400, 1401, 1102, 1402) });
  json.modules.top.cells.c1002.connections.I0 = [1402];
  const cells = cellCounts(json, 'top'), said = [];
  const before = { top: 'top', files: { 'top.json': JSON.stringify(json) }, cells, util: utilization(cells), warnings: ['Warning: one before'], log: ['Warning: one before'], depth: {} };
  const r = await muxf5Result(before, { run: never, onLine: l => said.push(l) });
  assert.deepEqual([said, r], [[], { ...before, depth: { muxf5: LOOP } }]);
});

test('#11837 the wide decodes as BDDs: a cone round a loop is a LogicLoop, the netlist kept with no warning', async () => {
  const json = netlist([{ clk: 2, n: 7, at: 1000, loop: true }]);
  await assert.rejects(bddRemap(json, 'top', never), e => e instanceof LogicLoop);
  const { said, st } = state(json);
  const r = await bddStage({ run: never, speed: true, top: 'top', withBdd: true }, st);
  assert.equal(r.chosen, st.chosen);
  assert.deepEqual([said, st.info.bdd], [[], LOOP]);
});
