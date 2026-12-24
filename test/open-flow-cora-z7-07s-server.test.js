// The local server runs the 7-series' back end on the Cora Z7-07S (#4692): every example (gates … micro80) on its XC7Z007S,
// from HDL to its .bit. The part is the XC7Z010's die (packages/silinx-fpga/src/fpga/xc7/die.js) and the board's pins are the
// Z7-10's, so each build is the Z7-10's (test/open-flow-cora-z7-server.test.js: the same LUTs, registers and frequency, the
// same two examples below its 125 MHz clock), with the part's own ID code, slices and registers.
// No bitstream of Vivado's and no board has confirmed it yet.
import { xc7ExampleTests } from './xc7-examples-lib.mjs';
import { zynqTargets, zynqParts, SLOW_ARTY } from './zynq-examples-lib.mjs';

const QUALITY = {
  'cora-z7-07s': { 'gates-fpga': [1, 0, null], 'traffic-fpga': [75, 60, 137.97], 'blinky-fpga': [79, 96, 175.41],
    'pong-fpga': [235, 270, 120.38], 'stopwatch-fpga': [176, 213, 131.75], 'clock-fpga': [143, 168, 138.56], 'vga-fpga': [117, 59, 140.08],
    'isqrt-fpga': [66, 87, 193.69], 'uart-fpga': [106, 143, 179.99], 'micro80-fpga': [150, 187, 108.84], 'lock-fpga': [105, 163, 144.24], 'selftest-fpga': [85, 63, 156.4] },
};

xc7ExampleTests(zynqTargets('cora-z7', '07s'), { parts: zynqParts('cora-z7'), quality: QUALITY, expected: { 'cora-z7-07s': SLOW_ARTY } });
