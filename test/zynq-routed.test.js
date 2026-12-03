// The examples' post-place & route models (#4362) on the Zybo Z7-20's XC7Z020 and Z7-10's XC7Z010 (#4681), their
// programmable logic, the 7-series' back end's (#4680): test/zynq-examples-lib.mjs (the Arty Z7's: test/arty-z7-routed.test.js).
// The Z7-20's here, the Z7-10's in test/zybo-z7-10-routed.test.js (#6991: each within a test file's 15 minutes).
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('zybo-z7', '20');
