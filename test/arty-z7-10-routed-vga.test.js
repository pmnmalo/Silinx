// vga's post-place & route model (#4362) on the Arty Z7-10's XC7Z010 (#4682): test/zynq-examples-lib.mjs (the other
// examples': test/arty-z7-10-routed.test.js, #10022: each file within a test file's 15 minutes). Its routed design's cells:
// the examples' but the block RAM, the DSP48E1 and the F7 / F8 multiplexers.
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('arty-z7', '10', { examples: ['vga-fpga'],
  cells: ['BUFGCTRL', 'CARRY4', 'IOB33_INBUF_EN', 'IOB33_OUTBUF', 'PAD', 'PSEUDO_GND', 'PSEUDO_VCC', 'SLICE_FFX', 'SLICE_LUTX'] });
