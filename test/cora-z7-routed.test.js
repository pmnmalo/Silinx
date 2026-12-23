// The examples' post-place & route models (#4362) on the Cora Z7-10's XC7Z010 (#4692), on its own pins, but vga's
// (test/cora-z7-routed-vga.test.js, each file within a test file's 15 minutes, as the Arty Z7-10's:
// test/arty-z7-10-routed.test.js, #10022): test/zynq-examples-lib.mjs.
import { EXAMPLES } from './examples-lib.mjs';
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('cora-z7', '10', { examples: EXAMPLES.filter(e => e !== 'vga-fpga') });
