// The MSP-EXP430FR2433's examples run as the Board Emulator runs them (#6648's phase 6): test/processor-examples-msp430-lib.mjs
// (the generator's files and the MSP-EXP430G2ET's: test/processor-examples-msp430.test.js, #9257: each file within a test
// file's 15 minutes).
import { msp430BoardTests } from './processor-examples-msp430-lib.mjs';

msp430BoardTests('fr2433');
