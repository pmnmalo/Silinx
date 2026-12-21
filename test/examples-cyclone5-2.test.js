// The examples on the DE1-SoC through the Silinx toolchain (#5377): test/examples-cyclone5-lib.mjs (the DE0-CV's and the
// DE10-Nano's: test/examples-cyclone5.test.js, #9257: each file within a test file's 15 minutes).
import { cyclone5Tests } from './examples-cyclone5-lib.mjs';

cyclone5Tests(['de1-soc']);
