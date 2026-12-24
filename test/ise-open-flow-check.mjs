// What scripts/check-open-flow.mjs says of an example's routed design (test/ise/examples.test.js), read apart from the run
// so that it is tested without ISE (test/ise-open-flow-check.test.js).
import assert from 'node:assert/strict';
import { expectedWarnings } from './examples-lib.mjs';

/**
 * ISE's design rule check clean, Silinx's .bit byte-identical (the Spartan-6's PROM .bin too, #6956), and the open flow's
 * warnings the board's (fewer pins than the example's ports, #7337) and a known clock not met's (expectedWarnings, #9940).
 */
export function assertOpenFlowCheck(name, { board, family }, stdout, notMet) {
  assert.match(stdout, /DRC 0 errors, 0 warnings; xdl2ncd 0 warnings; \.bit vs ISE's bitgen: byte-identical \(CRC on and off\)/);
  if (family === 'spartan6') assert.match(stdout, /; PROM \.bin: byte-identical/);
  const said = /: open flow ok; (\d+) warning\(s\)(?:: (.*))?$/m.exec(stdout);
  assert.ok(said, stdout);
  const warnings = said[2]?.split(' | ') ?? [], missed = warnings.filter(l => /not met/i.test(l));
  assert.equal(warnings.length, +said[1], stdout);
  // (the script prints the log's warnings alone: the timing step's count of the misses, which is none, is given here)
  assert.deepEqual(warnings, expectedWarnings(name, board, missed.length ? [...warnings, `${missed.length} constraint(s) not met.`] : warnings, notMet), stdout);
}
