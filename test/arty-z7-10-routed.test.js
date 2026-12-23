// The examples' post-place & route models (#4362) on the Arty Z7-10's XC7Z010 (#4682), but vga's, whose simulation takes as
// long as the others together (test/arty-z7-10-routed-vga.test.js, #10022): test/zynq-examples-lib.mjs (the Z7-20's:
// test/arty-z7-routed.test.js and test/arty-z7-routed-2.test.js; a file a part, #6991, #9257).
import { EXAMPLES } from './examples-lib.mjs';
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('arty-z7', '10', { examples: EXAMPLES.filter(e => e !== 'vga-fpga') });
