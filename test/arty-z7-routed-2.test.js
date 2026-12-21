// The examples isqrt to selftest's post-place & route models (#4362) on the Arty Z7-20's XC7Z020 (#4682):
// test/zynq-examples-lib.mjs (gates to vga: test/arty-z7-routed.test.js, #9257: each file within a test file's 15 minutes).
// Their routed designs' cells: the examples' but the DSP48E1 (stopwatch's multipliers alone).
import { zynqRoutedTests } from './zynq-examples-lib.mjs';

zynqRoutedTests('arty-z7', '20', { examples: ['isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga'],
  cells: ['BUFGCTRL', 'CARRY4', 'IOB33_INBUF_EN', 'IOB33_OUTBUF', 'PAD', 'PSEUDO_GND', 'PSEUDO_VCC', 'RAMB18E1_RAMB18E1', 'SELMUX2_1', 'SLICE_FFX', 'SLICE_LUTX'] });
