// The ISE runs' reading of scripts/check-open-flow.mjs's output (test/ise-open-flow-check.mjs, #9940), without ISE: a clock
// known not met expected exactly, as the examples' own tests do; another period, one met, one not known: failures.
// Copyright 2026 Pedro Maló
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_WARNINGS } from './examples-lib.mjs';
import { assertOpenFlowCheck } from './ise-open-flow-check.mjs';

const KNOWN = { 'mimas-v2': { 'micro80-fpga': { issue: '#1', required: 10, port: 'clk', period: 10.5, within: 0.15 } } };
const PIN = BOARD_WARNINGS['mimas-v2']['micro80-fpga'];
const miss = ns => `WARNING:Timing - constraint PERIOD 10 ns on clk not met: the clock needs ${ns} ns`;
/** The script's output for one project (scripts/check-open-flow.mjs). */
const output = (warnings, { drc = 0, bin = '; PROM .bin: byte-identical' } = {}) => [
  `micro80-fpga-mimas-v2: open flow ok; ${warnings.length} warning(s)${warnings.length ? `: ${warnings.join(' | ')}` : ''}`,
  `micro80-fpga-mimas-v2: DRC 0 errors, ${drc} warnings; xdl2ncd 0 warnings; .bit vs ISE's bitgen: byte-identical (CRC on and off)${bin}`, ''].join('\n');
const check = (warnings, notMet = KNOWN, board = 'mimas-v2', opts = {}) => assertOpenFlowCheck('micro80-fpga', { board, family: 'spartan6' }, output(warnings, opts), notMet);

test('#9940 the ISE check of an example with a clock known not met: that warning after the board\'s, about that period', () => {
  check([...PIN, miss('10.500')]);
  check([...PIN, miss('10.600')]);
  assert.throws(() => check([...PIN, miss('10.700')]), /#1: about 10\.5 ns expected/);
  assert.throws(() => check([...PIN, miss('10.500'), miss('10.500')]), /#1/);
  assert.throws(() => check([miss('10.500')]), { code: 'ERR_ASSERTION' }, 'the board\'s warning missing');
});

test('#9940 one met: the check says to take its entry out', () => {
  assert.throws(() => check(PIN), /#1: its constraint is met now: take its entry out of NOT_MET and close the issue/);
});

test('an example with no known miss: the board\'s warnings alone; a clock not met, the DRC or the PROM\'s .bin: failures', () => {
  check(PIN, {});
  check([], {}, 'atlys');
  for (const w of [[...PIN, miss('10.500')], []]) assert.throws(() => check(w, {}), { code: 'ERR_ASSERTION' });
  assert.throws(() => check([miss('10.500')], KNOWN, 'atlys'), { code: 'ERR_ASSERTION' });
  assert.throws(() => check(PIN, {}, 'mimas-v2', { drc: 1 }), { code: 'ERR_ASSERTION' });
  assert.throws(() => check(PIN, {}, 'mimas-v2', { bin: '; PROM .bin: DIFFERENT' }), { code: 'ERR_ASSERTION' });
  assert.throws(() => assertOpenFlowCheck('micro80-fpga', { board: 'atlys', family: 'spartan6' }, output([]).replace('open flow ok', 'open flow FAILED'), {}), { code: 'ERR_ASSERTION' });
});
