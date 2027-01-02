// The timers that would keep this process alive (#11478): a test file's process ends only once they are over, so one
// left running (a limit never cleared, a follower that tries again) is minutes of CI with no test in them.
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';

const left = () => process.getActiveResourcesInfo().filter(k => k === 'Timeout').length;

/** Asserts that no timer keeps the process alive for more than `ms` (what just ended may have short ones). Called last in a
 *  file's `after`. Its own wait keeps nothing alive. */
export async function noTimersLeft(ms = 2000) {
  for (const t0 = Date.now(); left() && Date.now() - t0 < ms;) await sleep(20, null, { ref: false });
  assert.equal(left(), 0, 'timers keep the process alive');
}
