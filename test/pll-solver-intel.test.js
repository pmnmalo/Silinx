// The Cyclone V's PLL solver (#9219, core/pll-solver-intel.js, a port of DeanoC/nextpnr's mistral/pll_solver.h): against the
// PLLs Quartus Prime 17.0.2 compiled for the 5CSEBA6U23I7 (test/fixtures/pll-intel-cases.txt, DeanoC/nextpnr's
// mistral/tests/pll/fixtures/solver/cases.txt: each PLL's request and Quartus's VCO, M, N, fractional word, loop filter,
// charge pump, M presets, post-divider, counters), the ones Quartus mis-implements refused, the ones outside the measured
// rules failing closed; the requests' and the parameters' text; its refusals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { solvePll, parseHz, mhzParam } from '../core/pll-solver-intel.js';

const CASES = fs.readFileSync(new URL('./fixtures/pll-intel-cases.txt', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('#'));

// Quartus's report of the VCO: MHz truncated to six decimals, no trailing zeros (the fractional mode's VCO truncated to 1 Hz)
const vcoText = s => {
  const hz = s.vcoRat.n / s.vcoRat.d, whole = hz / 1000000n, frac = String(hz % 1000000n).padStart(6, '0').replace(/0+$/, '');
  return `${whole}.${frac || '0'}MHz`;
};
// the solver's line as the fixture's (pll_solver.h's tests' solver_cases.cpp)
const line = s => ` ${vcoText(s)} ${s.m} ${s.n} ${s.k} ${s.bwctrl} ${s.cpCurrent} ${s.mLowPreset} ${s.mPhasePreset} ${s.vcoDiv === 2 ? 0 : 1} ${+s.mOdd} ${+s.nBypass} |`
  + s.outputs.map(c => ` C${c.c}:${c.high || 256}/${c.low || 256}${c.odd ? 'o' : ''}${c.bypass ? 'b' : ''}@1.0`).join('');

test('the solver against the PLLs Quartus 17.0.2 compiled: the same choice for each, its mis-implementations refused', () => {
  let checked = 0, garbage = 0, closed = 0, skipped = 0;
  const failures = [];
  for (const row of CASES) {
    const [head, req, ...tail] = row.split(' | '), rest = tail.join(' | ');
    const [run, pll, ref, frac] = head.split(' ');
    const nums = req.trim().split(/\s+/).map(Number), outs = [];
    let plain = true;
    for (let i = 0; i < nums.length; i += 3) { outs.push(nums[i]); plain &&= nums[i + 1] === 0 && nums[i + 2] === 50; }
    // (a phase shift or a duty other than 50 %: not the Silinx toolchain's, its place and route refuses them)
    if (!plain) { skipped++; continue; }
    const r = solvePll(+ref, outs, frac !== '0');
    if (rest.trim() === 'garbage') {
      garbage++;
      if (r.solution) failures.push(`${run} ${pll}: accepted a configuration Quartus mis-implements`);
      continue;
    }
    if (!r.solution) { closed++; continue; }
    const norm = t => t.replaceAll('0/0b', '256/256b');
    const want = norm(` ${rest.trim()}`), got = norm(line(r.solution));
    if (want !== got) failures.push(`${run} ${pll}\n  quartus:${want}\n  solver: ${got}`);
    checked++;
  }
  assert.deepEqual(failures, []);
  // (the C++ solver's counts, less the row with a phase or a duty: 198 checked, 2 mis-implementations, 18 fail closed)
  assert.deepEqual({ checked, garbage, closed, skipped }, { checked: 197, garbage: 2, closed: 18, skipped: 1 });
});

test('a case worked by hand: 50 MHz to 25 MHz is a VCO of 300 MHz, M 12, N 2, a counter of 12 (6 high, 6 low)', () => {
  const { solution: s } = solvePll(50000000, [25000000]);
  assert.equal(s.vco, 300e6);
  assert.deepEqual([s.m, s.n, s.k, s.fractional, s.vcoDiv], [12, 2, 1, false, 2]);
  assert.deepEqual(s.outputs.map(o => [o.c, o.high, o.low, o.achieved]), [[12, 6, 6, 25e6]]);
  // two outputs from one VCO: 100 and 25 MHz
  const two = solvePll(50000000, [100000000, 25000000]).solution;
  assert.equal(two.vco, 300e6);
  assert.deepEqual(two.outputs.map(o => [o.c, o.achieved]), [[3, 100e6], [12, 25e6]]);
});

test('the fractional-N mode: 12.288 MHz from 50 MHz, its VCO the programmed word\'s, within Quartus\'s tolerance', () => {
  const { solution: s } = solvePll(50000000, [12288000], true);
  assert.equal(s.fractional, true);
  assert.ok(s.k > 0 && s.m >= 8);
  const o = s.outputs[0];
  assert.ok(Math.abs(o.achieved - 12288000) <= 500, String(o.achieved));
  assert.equal(o.achieved, s.vco / o.c);
  // the integer mode cannot make it within 500 Hz... or makes it otherwise: either way it is the integer mode's own answer
  const i = solvePll(50000000, [12288000]);
  assert.ok(i.error || Math.abs(i.solution.outputs[0].achieved - 12288000) <= 500);
});

test('its refusals: no output, ten outputs, above 550 MHz, a reference out of the mode\'s range, an unreachable frequency', () => {
  assert.match(solvePll(50e6, []).error, /1 to 9 outputs/);
  assert.match(solvePll(50e6, Array(10).fill(25e6)).error, /1 to 9 outputs/);
  assert.match(solvePll(50e6, [600e6]).error, /550 MHz/);
  assert.match(solvePll(50e6, [25.5]).error, /whole hertz/);
  assert.match(solvePll(4e6, [25e6]).error, /integer mode takes references from 5 to 320 MHz/);
  assert.match(solvePll(40e6, [25e6], true).error, /fractional-N mode takes references from 50 to 100 MHz/);
  assert.match(solvePll(50e6, [100000]).error, /no VCO of the integer mode/);   // (0.1 MHz x 512 under the VCO's 300 MHz)
});

test('the frequencies\' text: Quartus\'s parsing (six decimals at most) and the parameters written', () => {
  assert.equal(parseHz('50.0 MHz'), 50000000);
  assert.equal(parseHz('12.288 MHz'), 12288000);
  assert.equal(parseHz('25MHz'), 25000000);
  assert.equal(parseHz('1.0000001 MHz'), 0);
  assert.equal(parseHz('50 kHz'), 0);
  assert.equal(mhzParam(50000000), '50.0 MHz');
  assert.equal(mhzParam(12288000), '12.288 MHz');
  assert.equal(mhzParam(148500001), '148.500001 MHz');
  for (const hz of [1, 999999, 25000000, 123456789]) assert.equal(parseHz(mhzParam(hz)), hz);
});
