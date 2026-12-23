// vga's post-place & route model (#4362) on the Cora Z7-10's XC7Z010 (#4692): test/zynq-examples-lib.mjs (the other
// examples': test/cora-z7-routed.test.js). Its routed design's cells: the Arty Z7-10's (test/arty-z7-10-routed-vga.test.js).
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('cora-z7', '10', { examples: ['vga-fpga'],
  cells: ['BUFGCTRL', 'CARRY4', 'IOB33_INBUF_EN', 'IOB33_OUTBUF', 'PAD', 'PSEUDO_GND', 'PSEUDO_VCC', 'SLICE_FFX', 'SLICE_LUTX'] });
