// The MSP-EXP430FR2433's examples run as the Board Emulator runs them (#6648's phase 6): test/processor-examples-msp430-lib.mjs
// (the generator's files and the MSP-EXP430G2ET's: test/processor-examples-msp430.test.js, #9257: each file within a test
// file's 15 minutes).
import { ok, msp430BoardTests } from './processor-examples-msp430-lib.mjs';

// (the tools' names here: scripts/related-tests.mjs chooses this file by them, #8675, #10022)
msp430BoardTests('fr2433', { create: a => ok('new_project_from_example', a), tryIt: a => ok('try_it', a), simulate: a => ok('simulate', a) });
