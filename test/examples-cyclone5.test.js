// The examples on the Cyclone V's boards through the Silinx toolchain (#5377, MISTRAL_TARGETS): every example's ports with a
// pin, and the examples on the DE0-CV and the DE10-Nano (test/examples-cyclone5-lib.mjs; the DE1-SoC's:
// test/examples-cyclone5-2.test.js, #9257: each file within a test file's 15 minutes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXAMPLES, MISTRAL_TARGETS, exampleUcf } from './examples-lib.mjs';
import { cyclone5Tests } from './examples-cyclone5-lib.mjs';

test('the examples\' ports on the Cyclone V\'s boards: every one with a pin', () => {
  for (const t of MISTRAL_TARGETS) for (const name of EXAMPLES) assert.deepEqual(exampleUcf(name, t).unmatched, [], `${name} on the ${t.board}`);
});

cyclone5Tests(['de0-cv', 'de10-nano']);
