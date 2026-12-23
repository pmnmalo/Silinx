// The examples' tests' one known clock not met (#9940, micro80-fpga on the Mimas V2; test/examples-lib.mjs's
// expectedWarnings): exactly as expected, and anything else fails: met, another period, another constraint, one more warning.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_WARNINGS, expectedWarnings } from './examples-lib.mjs';

const W = (ns, port = 'clk', required = 10) => `WARNING:Timing - constraint PERIOD ${required} ns on ${port} not met: the clock needs ${ns} ns`;
const log = (...w) => ['constraint PERIOD 10 ns on clk: NOT MET (period 10.128 ns, slack -0.128 ns)', ...w, `${w.length} constraint(s) not met.`];
const micro80 = lines => expectedWarnings('micro80-fpga', 'mimas-v2', lines);

test('#9940 a clock known not met: its warning after the board\'s; met, another period or constraint, or one more: a failure', () => {
  assert.deepEqual(micro80(log(W('10.128'))), [...BOARD_WARNINGS['mimas-v2']['micro80-fpga'], W('10.128')]);
  assert.throws(() => micro80(['All constraints were met.']), /#9940: its constraint is met now: take its entry out of NOT_MET and close the issue/);
  for (const w of [W('10.300'), W('9.990'), W('10.128', 'clk2'), W('10.128', 'clk', 20)]) assert.throws(() => micro80(log(w)), /#9940: about 10\.128 ns expected/, w);
  assert.throws(() => micro80(log(W('10.128'), W('10.128'))), /#9940/);
});

test('every other example and board: its board\'s warnings alone', () => {
  assert.deepEqual(expectedWarnings('micro80-fpga', 'atlys', log(W('10.128'))), []);
  assert.deepEqual(expectedWarnings('uart-fpga', 'mimas-v2', []), BOARD_WARNINGS['mimas-v2']['uart-fpga']);
});
