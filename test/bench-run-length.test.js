// The bench's Try it's run length (core/bench-run-length.js, #8134, #8502): paced by the engine's own time, a run's fixed
// cost (its round trip: messages, the boards' state, a VGA frame, the page's thread) left out. With a round trip of 100 ms
// whatever the run's length, the length grows to the most (50 ms of board time), where before #8502 it stayed at the
// least (10 µs: 0.0001× real time); an engine slower than real time is still cut to about RUN_MS of its time a run (a
// ceiling: Pause, Stop and clicks seen between runs), and the slow-down warning still said when the engine is the slow part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runLength, MIN_STEP, MAX_STEP, RUN_MS } from '../core/bench-run-length.js';
import { slowWatch } from '../core/emulation-load.js';

// `runs` runs from 0, each taking `fixed` ms of round trip plus the engine's `perPs` ms a ps of board time: the lengths
// (and the slow-down warning, as web/js/bench-emu-view.js measures the rate: every 500 ms of the user's, slowWatch's; each
// run's engine time, `took`)
function runs(n, { fixed, perPs, engine = true }) {
  let wall = 0, now = 0, at = { wall: 0, now: 0 }, warned = null;
  const pace = runLength(() => wall), lengths = [], took = [], slow = slowWatch();
  for (let i = 0; i < n; i++) {
    const ps = pace.from(now), ms = ps * perPs;
    lengths.push(ps); took.push(ms);
    wall += fixed + ms; now += ps;
    pace.done(now, engine ? ms : null);
    if (wall - at.wall > 500) { if (slow.feed((now - at.now) / 1e9 / (wall - at.wall), wall) && warned == null) warned = wall; at = { wall, now }; }
  }
  return { lengths, took, rate: now / 1e9 / wall, warned };
}

test('#8502 a round trip of 100 ms at any length: the run grows to its most, 50 ms of board time, about half of real time', () => {
  // (an engine that runs 1 ms of board time in 0.1 ms: ten times real time)
  const { lengths, rate } = runs(20, { fixed: 100, perPs: 0.1 / 1e9 });
  assert.equal(lengths[0], MIN_STEP);
  assert.deepEqual(lengths.slice(1, 4), [4 * MIN_STEP, 16 * MIN_STEP, 64 * MIN_STEP], 'four times the last, each run');
  assert.equal(lengths.at(-1), MAX_STEP);
  assert.ok(rate > 0.3, `${rate}× real time`);
});

test('#8502 the round trip\'s time (no engine time given, as before #8502): a fixed 100 ms holds every run at 10 µs', () => {
  const { lengths, rate } = runs(20, { fixed: 100, perPs: 0.1 / 1e9, engine: false });
  assert.deepEqual(new Set(lengths), new Set([MIN_STEP]));
  assert.ok(rate < 0.001, `${rate}× real time`);
});

test('an engine slower than real time: its runs about RUN_MS of its own time; a fast one at the most, a slow one at the least', () => {
  // (an engine that runs 1 ms of board time in 5 ms: 10 ms of board time a run, 50 ms of its time)
  let { lengths } = runs(20, { fixed: 30, perPs: 5 / 1e9 });
  assert.equal(lengths.at(-1), (RUN_MS / 5) * 1e9);
  ({ lengths } = runs(20, { fixed: 0, perPs: 1e-6 / 1e9 }));
  assert.equal(lengths.at(-1), MAX_STEP);
  ({ lengths } = runs(20, { fixed: 0, perPs: 1e4 / 1e9 }));
  assert.equal(lengths.at(-1), MIN_STEP);
});

test('no time gone by (a run that did not move): its length kept; an engine time that is not a number: the round trip\'s', () => {
  let wall = 0;
  const pace = runLength(() => wall);
  pace.from(0); pace.done(0, 1);
  assert.equal(pace.from(0), MIN_STEP);
  wall = 1; pace.done(MIN_STEP, NaN);   // (1 ms of round trip: four times, the most it grows)
  assert.equal(pace.from(MIN_STEP), 4 * MIN_STEP);
});

test('#8502 a run\'s ceiling: once paced, each run takes about RUN_MS of its engine\'s time at most and goes 50 ms of board time at most, whatever the engine (Pause, Stop and clicks seen between runs)', () => {
  for (const perPs of [1e-6, 0.01, 0.1, 1, 5, 50].map((x) => x / 1e9)) for (const fixed of [0, 30, 100, 300]) {
    const { lengths, took } = runs(60, { fixed, perPs });
    assert.ok(lengths.every((ps) => ps <= MAX_STEP), 'at most 50 ms of board time');
    // (after its first runs: its engine's time at most RUN_MS, but for a run at its least, 10 µs, that cannot be shorter)
    assert.ok(took.slice(10).every((ms, k) => ms <= RUN_MS + 1e-9 || lengths[k + 10] === MIN_STEP), `${perPs * 1e9} ms a ms, ${fixed} ms fixed: ${Math.max(...took.slice(10))} ms a run`);
  }
});

test('#8502 the slow-down warning still said when the engine itself is slow (its worker\'s time large): 5 ms for 1 ms of board time, 0.2× real time', () => {
  const { rate, warned } = runs(400, { fixed: 10, perPs: 5 / 1e9 });
  assert.ok(rate < 0.25, `${rate}× real time`);
  assert.ok(warned != null && warned < 7000, `warned at ${warned} ms`);
  // (and an engine that keeps up, its fixed cost small: none)
  assert.equal(runs(400, { fixed: 10, perPs: 0.1 / 1e9 }).warned, null);
});
