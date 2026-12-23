// Optimization Speed on the iCE40, the ECP5 and the Gowin (#9536): Place & Route with several of nextpnr's seeds, the fastest
// routed design kept (a tie: the lowest seed; a failed seed left out; all failed: the first's error), the seeds in the console,
// the reports and the timing report, only the kept run's warnings; Fast and Area one seed, as before. The back ends mounted
// alone on a fake nextpnr, then blinky on the iCEBreaker by the local server's flow.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bestOfSeeds, clockScore, netlistCells, seedPlan, speedSeeds } from '../packages/silinx-fpga/src/nextpnr-seeds.js';
import { ICE40 } from '../packages/silinx-fpga/src/open-flow-ice40.js';
import { ECP5 } from '../packages/silinx-fpga/src/open-flow-ecp5.js';
import { GOWIN } from '../packages/silinx-fpga/src/open-flow-gowin.js';
import { maximumOf } from '../packages/silinx-fpga/src/parts.js';
import { FAMILY_PROFILES, familyProfile } from '../core/family-profile.js';
import { StepError } from '../packages/silinx-fpga/src/open-flow-core.js';
import { runOpenImplementation } from '../server/open-flow.js';
import { exampleProject } from './examples-lib.mjs';

test('speedSeeds: ten at Speed, fewer for a large design; one at Fast, Area and with no goal', () => {
  assert.deepEqual([1, 2000, 2001, 8000, 8001].map(n => speedSeeds('speed', n)), [10, 10, 4, 4, 2]);
  assert.deepEqual(['fast', 'area', undefined].map(g => speedSeeds(g, 10)), [1, 1, 1]);
});

// Optimization Maximum (#9522): up to 40 seeds, five minutes at most, never fewer than Speed's
test('seedPlan: Speed\'s seeds with no limit; Maximum\'s 40 within five minutes, at least Speed\'s; Maximum only at Speed', () => {
  assert.deepEqual(seedPlan({ synthGoal: 'speed' }, 10), { tries: 10, least: 10, limit: null, goal: 'Speed' });
  assert.deepEqual([10, 5000, 9000].map(n => seedPlan({ synthGoal: 'speed', maximum: true }, n)), [10, 4, 2].map(least => ({ tries: 40, limit: 300000, least, goal: 'Maximum' })));
  for (const synthGoal of ['fast', 'area', undefined]) assert.equal(seedPlan({ synthGoal, maximum: true }, 10).tries, 1);
});

test('maximumOf: impl.maximum with Speed\'s two properties alone', () => {
  const of = o => maximumOf({ optMode: 'Speed', optLevel: 2, maximum: true, ...o });
  assert.deepEqual([of({}), of({ optLevel: '2' }), of({ optLevel: 1 }), of({ optMode: 'Area' }), of({ maximum: 'yes' }), maximumOf(undefined)], [true, true, false, false, false, false]);
  assert.deepEqual(Object.keys(FAMILY_PROFILES).filter(f => familyProfile(f).maximumChoice).sort(), ['ecp5', 'gowin', 'ice40']);
});

test('netlistCells: the top module\'s cells, found by its name or its attribute', () => {
  const json = JSON.stringify({ modules: { sub: { cells: { x: {} } }, top: { attributes: { top: 1 }, cells: { a: {}, b: {} } } } });
  assert.deepEqual([netlistCells(json, 'top'), netlistCells(json, 'other'), netlistCells('{}', 'top')], [2, 2, 0]);
});

test('clockScore: the slowest clock; several, all constrained: the one nearest to missing its constraint', () => {
  const c = (achieved, constraint = null) => ({ achieved, constraint });
  assert.equal(clockScore([]), null);
  assert.equal(clockScore([c(50, 25)]), 50);
  assert.equal(clockScore([c(50), c(200, 100)]), 50);
  assert.equal(clockScore([c(50, 10), c(120, 100)]), 1.2);
});

test('bestOfSeeds: with several constrained clocks the seed that meets both beats the one whose slow clock is faster', async () => {
  const runs = { 1: [{ achieved: 60, constraint: 10 }, { achieved: 90, constraint: 100 }], 2: [{ achieved: 40, constraint: 10 }, { achieved: 110, constraint: 100 }] };
  const r = await bestOfSeeds({ tries: 2, tool: 'n', top: 't', log: () => {}, attempt: async s => ({ clocks: runs[s] }) });
  assert.equal(r.seed, 2);
  assert.deepEqual(r.seeds, [{ seed: 1, fmaxMHz: 60 }, { seed: 2, fmaxMHz: 40, kept: true }]);
});

// a family's Place & Route on a fake nextpnr: fmax(seed), the frequency (null: it fails; undefined: no clock)
const NETLIST = JSON.stringify({ modules: { top: { attributes: { top: 1 }, ports: { clk: { direction: 'input', bits: [2] }, led: { direction: 'output', bits: [3] } }, cells: {}, netnames: {} } } });
const FAMILIES = {
  ice40: { back: ICE40, spec: { device: 'ice40up5k', pkg: 'sg48' }, tool: 'nextpnr-ice40', out: 'routed.asc', file: 'open/routed.asc', pins: ['35', '11'] },
  ecp5: { back: ECP5, spec: { device: 'lfe5u-85f', pkg: 'cabga381', speed: '-6' }, tool: 'nextpnr-ecp5', out: 'routed.config', file: 'open/routed.config', pins: ['G2', 'B2'] },
  gowin: { back: GOWIN, spec: { device: 'gw1nr-9c', pkg: 'qn88', speed: '-6' }, tool: 'nextpnr-himbaechel-gowin', out: null, file: 'open/routed.json', pins: ['52', '10'] },
};
function backEnd(id, fmax, synthGoal, { maximum, secs = 0 } = {}) {
  const { back, spec, out, pins } = FAMILIES[id];
  const lines = [], files = {}, calls = [], report = { files: {} };
  let clock = 0;
  const run = async (args, f, onLine) => {
    const seed = +args[args.indexOf('--seed') + 1], mhz = fmax(seed);
    calls.push(seed);
    clock += 1000 * secs;
    onLine(`Warning: seed ${seed}'s own warning`);
    if (mhz === null) { onLine('ERROR: no route'); throw new Error(`exit ${seed}`); }
    return { 'report.json': JSON.stringify({ fmax: mhz === undefined ? {} : { clk: { achieved: mhz, constraint: 25 } }, utilization: {}, critical_paths: [] }),
      'routed.json': JSON.stringify({ seed, modules: {} }), ...(out && { [out]: `# seed ${seed}\n` }) };
  };
  const io = { nextpnr: { [id]: { run } }, write: (n, d) => { files[n] = d; return `build/${n}`; }, read: n => files[n] ?? null };
  const model = { assignments: { clk: { loc: pins[0] }, led: { loc: pins[1] } }, clocks: [{ net: 'clk', period: 40 }] };
  const { steps } = back.mount({ io, spec: { ...spec, seed: 1, ...(synthGoal && { synthGoal }), ...(maximum && { maximum }) }, log: l => lines.push(l), report, top: 'top', ms: () => '0.1 s', now: () => clock,
    constraints: () => model, netlistText: () => NETLIST, StepError, util: (name, used, total) => ({ name, used, total, percent: 0 }) });
  return { steps, lines, files, calls, report };
}
const warnings = lines => lines.filter(l => /WARNING|ERROR/.test(l));

for (const [id, { tool, file }] of Object.entries(FAMILIES)) {
  test(`${id}: Fast, Area and no goal run nextpnr once, seed 1, no seeds in the reports`, async () => {
    for (const goal of ['fast', 'area', undefined]) {
      const b = backEnd(id, () => 100, goal);
      await b.steps.par();
      assert.deepEqual(b.calls, [1], goal);
      assert.equal(b.report.par.seeds, undefined);
      assert.deepEqual(warnings(b.lines), ["WARNING:Place - seed 1's own warning"]);
      assert.ok(!b.lines.some(l => /[Ss]eed/.test(l) && !/own warning/.test(l)));
      assert.ok(!b.files['open/timing.txt'].includes('seeds'));
    }
  });

  test(`${id}: Speed runs ten seeds and keeps the fastest, a tie the lowest, a failed one left out; its files, report and warnings`, async () => {
    const mhz = s => ({ 1: 100, 2: null, 4: 130, 7: 130 }[s] === undefined ? 90 + s : { 1: 100, 2: null, 4: 130, 7: 130 }[s]);
    const b = backEnd(id, mhz, 'speed');
    await b.steps.par();
    assert.deepEqual(b.calls, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.match(b.files[file], /seed\W+4\b/);
    assert.equal(b.report.par.seed, 4);
    assert.equal(b.report.par.fmax[0].achieved, 130);
    assert.equal(b.report.timing.maxFreqMHz, 130);
    assert.deepEqual(b.report.par.seeds.slice(0, 4), [{ seed: 1, fmaxMHz: 100 }, { seed: 2, fmaxMHz: null, failed: true }, { seed: 3, fmaxMHz: 93 }, { seed: 4, fmaxMHz: 130, kept: true }]);
    assert.deepEqual(warnings(b.lines), ["WARNING:Place - seed 4's own warning"]);
    assert.ok(b.lines.includes(`${tool} places and routes <top> with seeds 1 to 10, the best kept (Optimization Speed).`));
    assert.ok(b.lines.includes("Seed 4: 130 MHz (nextpnr's estimate), kept."));
    assert.ok(b.lines.some(l => l.startsWith('Seed 2: nextpnr failed (')));
    // (the timing report, and again by its own step from the files)
    assert.match(b.files['open/timing.txt'], /Best of 10 seeds \(nextpnr's estimate of the slowest clock\): seed 4 kept \(130 MHz\); seed 1: 100 MHz, seed 2: nextpnr failed,/);
    const before = b.files['open/timing.txt'];
    b.steps.trce();
    assert.equal(b.files['open/timing.txt'], before);
  });

  test(`${id}: Maximum runs 40 seeds and keeps the fastest; five minutes stop it, but never before Speed's ten`, async () => {
    const all = backEnd(id, s => (s === 37 ? 150 : 100), 'speed', { maximum: true, secs: 3 });
    await all.steps.par();
    assert.deepEqual([all.calls.length, all.report.par.seed, all.report.par.seeds.length], [40, 37, 40]);
    assert.ok(all.lines.includes(`${tool} places and routes <top> with seeds 1 to 40, for 5 minutes at most, the best kept (Optimization Maximum).`));
    assert.ok(!all.lines.some(l => /seeds tried/.test(l)));
    assert.deepEqual(warnings(all.lines), ["WARNING:Place - seed 37's own warning"]);
    const cut = backEnd(id, s => 100 + s, 'speed', { maximum: true, secs: 20 });
    await cut.steps.par();
    assert.deepEqual([cut.calls.length, cut.report.par.seed], [15, 15]);
    assert.ok(cut.lines.includes('Optimization Maximum: 15 of 40 seeds tried in its 5 minutes.'));
    const slow = backEnd(id, s => 100 + s, 'speed', { maximum: true, secs: 50 });
    await slow.steps.par();
    assert.equal(slow.calls.length, 10);
  });

  test(`${id}: Speed with no clock runs once; every seed failed: the first's error`, async () => {
    const none = backEnd(id, () => undefined, 'speed');
    await none.steps.par();
    assert.deepEqual(none.calls, [1]);
    assert.equal(none.report.par.seeds, undefined);
    await assert.rejects(backEnd(id, () => null, 'speed').steps.par(), e => e instanceof StepError && e.message === `${tool} failed: exit 1`);
  });
}

test('blinky on the iCEBreaker at Speed by the local server: ten seeds, the best kept and said, no other warning than Fast\'s, faster than seed 1', { timeout: 300000 }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-speed-seeds-'));
  try {
    const { dir, project } = exampleProject('blinky-fpga', { board: 'icebreaker' }, tmp);
    const build = async (optLevel) => {
      const lines = [], job = { log: l => lines.push(l), result: null, cancelled: false, procs: new Set() };
      const { reports } = await runOpenImplementation(job, { project: { ...project, impl: { ...project.impl, optMode: 'Speed', optLevel } }, projectDir: dir, steps: ['synth', 'translate', 'par', 'trce', 'bitgen'] });
      return { reports, log: lines.join('\n').split('\n') };
    };
    const fast = await build(1), speed = await build(2), { par, timing, bit } = speed.reports;
    assert.deepEqual(warnings(speed.log), warnings(fast.log));
    assert.equal(fast.reports.par.seeds, undefined);
    assert.deepEqual(par.seeds.map(s => s.seed), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(par.seeds[0].fmaxMHz, fast.reports.timing.maxFreqMHz);
    const best = Math.max(...par.seeds.map(s => s.fmaxMHz));
    assert.deepEqual([par.seed, timing.maxFreqMHz], [par.seeds.find(s => s.fmaxMHz === best).seed, best]);
    assert.ok(best > fast.reports.timing.maxFreqMHz, `${best} MHz`);
    assert.ok(bit.size > 0);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
