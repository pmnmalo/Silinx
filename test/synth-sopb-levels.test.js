// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only (NOTICE)
// The deep designs' SOP balancing started by the levels of the right netlist (#6765, synth-open-depth.js levelsNetlist):
// the wide multiplexers onto MUXF5 kept for their size alone (as fast by the estimate, fewer LUTs) count their MUXF5s as
// levels, and those levels started the T80's SOP balancing, whose netlist, 18 % faster by the estimate, took 10 % more
// slices and routed 9 % slower (21.85 ns against 19.96, its PERIOD of 20 ns missed). On netlists made by hand, with a
// stub for Yosys: the usual one of 15 levels, the wide multiplexers' of 17; the balancing not started when they were kept
// for their size, started when kept for speed or when the usual netlist is itself deeper than SOPB_RULE.levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountDepth, levelsNetlist } from '../packages/silinx-fpga/src/synth-open-depth.js';
import {
  DEEP_RULE, DEPTH_ABC_FILE, DEPTH_RULE, DEPTH_SOPB, MUX_COUNT_FILE, PREMAP_FILE, SOPB_RULE, cellCounts, criticalDelay, keepDepth, logicLevels, sliceCount, utilization
} from '../packages/silinx-fpga/src/synth-open.js';

const TOP = 'deep';
// a netlist: a flip-flop q0 (from the input d), chains of LUT4s from it into flip-flops; a chain's step 'L' a LUT4
// (the previous signal and q0), 'M' a MUXF5 (the previous signal, q0, selected by q0); pads: LUTs of their own, q0 into
// a flip-flop each
function netlist(chains, pads = 0) {
  let bit = 4;
  const cells = {}, dirs = { LUT4: { I0: 'input', I1: 'input', I2: 'input', I3: 'input', O: 'output' }, MUXF5: { I0: 'input', I1: 'input', S: 'input', O: 'output' }, FD: { C: 'input', D: 'input', Q: 'output' } };
  const cell = (name, type, connections) => { cells[name] = { type, port_directions: dirs[type], connections }; };
  const clk = 2, d = 3, q0 = bit++;
  cell('f0', 'FD', { C: [clk], D: [d], Q: [q0] });
  const chain = (name, steps) => {
    let prev = q0;
    steps.split('').forEach((s, i) => {
      const o = bit++;
      if (s === 'L') cell(`${name}_l${i}`, 'LUT4', { I0: [prev], I1: [q0], I2: [q0], I3: [q0], O: [o] });
      else cell(`${name}_m${i}`, 'MUXF5', { I0: [prev], I1: [q0], S: [q0], O: [o] });
      prev = o;
    });
    cell(`${name}_ff`, 'FD', { C: [clk], D: [prev], Q: [bit++] });
  };
  Object.entries(chains).forEach(([name, steps]) => chain(name, steps));
  for (let i = 0; i < pads; i++) chain(`pad${i}`, 'L');
  return JSON.stringify({ modules: { [TOP]: { attributes: { top: 1 }, ports: { clk: { direction: 'input', bits: [clk] }, d: { direction: 'input', bits: [d] } }, cells, netnames: {} } } });
}

// withDepth on the usual netlist, the wide multiplexers' run answered with `muxf`; the SOP balancing's runs counted
async function sopbRuns(usual, muxf) {
  let runs = 0;
  const run = async (args, files) => {
    if (files[DEPTH_ABC_FILE] === DEPTH_SOPB) { runs++; return {}; }
    return { [`${TOP}.json`]: muxf };
  };
  const { withDepth } = mountDepth({
    deepRule: DEEP_RULE, depth: true, family: 'spartan3e', run, wide: false, withAbc9: false, withResynth: false, withSopb: false,
    log: [], normal: true, quiet: () => false, speed: false, top: TOP, tryDepth: () => false
  });
  const r = await withDepth({ [`${TOP}.json`]: usual, [PREMAP_FILE]: 'premap', [MUX_COUNT_FILE]: '3 objects' }, () => {}, []);
  return { runs, info: r.info };
}

// the critical path: 15 LUTs; a shorter chain of 14 LUTs, three MUXF5s among them in the wide multiplexers' netlist
const CRIT = 'L'.repeat(15), SHORT = 'L'.repeat(14);
const SHORT_M = 'LLLLMLLLLMLLLLMLL';

test('#6765 the netlists: the usual 15 levels, the wide multiplexers\' 17, as fast by the estimate and smaller (kept for their size)', () => {
  const usual = netlist({ crit: CRIT, short: SHORT }, 12), muxf = netlist({ crit: CRIT, short: SHORT_M });
  assert.equal(SHORT_M.replace(/M/g, '').length, 14);
  assert.deepEqual([logicLevels(usual, TOP), logicLevels(muxf, TOP), SOPB_RULE.levels], [15, 17, 16]);
  const ns = [criticalDelay(usual, TOP), criticalDelay(muxf, TOP)];
  assert.equal(ns[1], ns[0]);
  const luts = [usual, muxf].map(j => utilization(cellCounts(j, TOP)).luts), sl = [sliceCount(usual, TOP), sliceCount(muxf, TOP)];
  assert.deepEqual(luts, [41, 29]);
  assert.ok(sl[1] < sl[0], `${sl}`);
  assert.equal(keepDepth(ns, luts, DEPTH_RULE, sl), true);
  // kept for their size: not DEPTH_RULE.gain faster
  assert.equal(levelsNetlist(usual, muxf, ns), usual);
  assert.equal(levelsNetlist(usual, muxf, [ns[0], ns[0] * (1 - DEPTH_RULE.gain)]), muxf);
});

test('#6765 the wide multiplexers kept for their size alone do not start the SOP balancing by their MUXF5 levels', async () => {
  const usual = netlist({ crit: CRIT, short: SHORT }, 12), muxf = netlist({ crit: CRIT, short: SHORT_M });
  const { runs, info } = await sopbRuns(usual, muxf);
  assert.equal(info.muxf.kept, true, JSON.stringify(info));
  assert.equal(info.muxf.ns, criticalDelay(usual, TOP));
  // (before #6765: the levels of the netlist kept, 17, started it)
  assert.equal(runs, 0);
  assert.equal(info.sopb, undefined);
});

test('#6765 the SOP balancing still started by a usual netlist deeper than SOPB_RULE.levels, and by the wide multiplexers kept for speed', async () => {
  // the usual netlist 17 levels deep, the wide multiplexers' the same
  const deep = netlist({ crit: 'L'.repeat(17), short: SHORT }, 12);
  const a = await sopbRuns(deep, netlist({ crit: 'L'.repeat(17), short: SHORT_M }));
  assert.equal(a.info.muxf.kept, true, JSON.stringify(a.info));
  assert.equal(a.runs, 1);
  // kept for speed: the critical path's 15 LUTs as 10 LUTs and 7 MUXF5s (17 levels, faster)
  const fast = netlist({ crit: 'LMLMLMLMLMLMLMLLL', short: SHORT });
  const usual = netlist({ crit: CRIT, short: SHORT }, 12);
  const ns = [criticalDelay(usual, TOP), criticalDelay(fast, TOP)];
  assert.ok(ns[1] <= ns[0] * (1 - DEPTH_RULE.gain), `${ns}`);
  assert.equal(logicLevels(fast, TOP), 17);
  const b = await sopbRuns(usual, fast);
  assert.equal(b.info.muxf.kept, true, JSON.stringify(b.info));
  assert.equal(b.runs, 1);
});
