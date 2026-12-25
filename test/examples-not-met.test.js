// The examples' tests' known clocks not met (#9940, micro80-fpga on the Mimas V2 until #10332; test/examples-lib.mjs's
// expectedWarnings), on an entry of the test's own: exactly as expected, and anything else fails: met,
// another period, another constraint, one more warning.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_WARNINGS, expectedWarnings } from './examples-lib.mjs';

const period = 10.5, within = 0.15, REQUIRED = 10, P = period.toFixed(3);
const W = (ns, port = 'clk', required = REQUIRED) => `WARNING:Timing - constraint PERIOD ${required} ns on ${port} not met: the clock needs ${ns} ns`;
const log = (...w) => [`constraint PERIOD ${REQUIRED} ns on clk: NOT MET (period ${P} ns, slack ${(REQUIRED - period).toFixed(3)} ns)`, ...w, `${w.length} constraint(s) not met.`];
const ENTRY = { 'mimas-v2': { 'micro80-fpga': { issue: '#9940', required: REQUIRED, port: 'clk', period, within } } };
const micro80 = lines => expectedWarnings('micro80-fpga', 'mimas-v2', lines, ENTRY);

test('#9940 a clock known not met: its warning after the board\'s; met, another period or constraint, or one more: a failure', () => {
  assert.deepEqual(micro80(log(W(P))), [...BOARD_WARNINGS['mimas-v2']['micro80-fpga'], W(P)]);
  assert.throws(() => micro80(['All constraints were met.']), /#9940: its constraint is met now: take its entry out of NOT_MET and close the issue/);
  const others = [period + within + 0.02, period - within - 0.02, REQUIRED - 0.01].map(ns => W(ns.toFixed(3)));
  for (const w of [...others, W(P, 'clk2'), W(P, 'clk', 2 * REQUIRED)]) assert.throws(() => micro80(log(w)), new RegExp(`#9940: about ${period} ns expected`), w);
  assert.throws(() => micro80(log(W(P), W(P))), /#9940/);
});

test('every other example and board: its board\'s warnings alone', () => {
  assert.deepEqual(expectedWarnings('micro80-fpga', 'atlys', log(W(P)), ENTRY), []);
  assert.deepEqual(expectedWarnings('uart-fpga', 'mimas-v2', [], ENTRY), BOARD_WARNINGS['mimas-v2']['uart-fpga']);
});
