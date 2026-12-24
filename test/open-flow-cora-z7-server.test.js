// The local server runs the 7-series' back end on the Cora Z7-10 (#4692): every example (gates … micro80) on its XC7Z010, from
// HDL to its .bit, as on the Arty Z7 (test/open-flow-arty-z7-server.test.js, test/xc7-examples-lib.mjs): the same part, other
// pins. The board has two push-buttons and two RGB LEDs: the examples' other LEDs, their switches and their display are on its
// Pmods and its shield header.
// (The Z7-07S's: test/open-flow-cora-z7-07s-server.test.js.) Its clock is 125 MHz too: pong and micro80 do not meet it by nextpnr's estimate (120.38 and 108.84 MHz), their two timing
// warnings expected (test/zynq-examples-lib.mjs).
import { xc7ExampleTests } from './xc7-examples-lib.mjs';
import { zynqTargets, zynqParts, SLOW_ARTY } from './zynq-examples-lib.mjs';

// each example's LUTs, registers and frequency (MHz, nextpnr's estimate, router2, seed 1), measured with
// @silinx/nextpnr-himbaechel-xc7 (#4692), held as the Arty Z7's are
const QUALITY = {
  'cora-z7-10': { 'gates-fpga': [1, 0, null], 'traffic-fpga': [75, 60, 137.97], 'blinky-fpga': [79, 96, 175.41],
    'pong-fpga': [235, 270, 120.38], 'stopwatch-fpga': [176, 213, 131.75], 'clock-fpga': [143, 168, 138.56], 'vga-fpga': [117, 59, 140.08],
    'isqrt-fpga': [66, 87, 193.69], 'uart-fpga': [106, 143, 179.99], 'micro80-fpga': [150, 187, 108.84], 'lock-fpga': [105, 163, 144.24], 'selftest-fpga': [85, 63, 156.4] },
};
// the warnings of the examples below the 125 MHz clock (#4877)
const EXPECTED = { 'cora-z7-10': SLOW_ARTY };

xc7ExampleTests(zynqTargets('cora-z7', '10'), { parts: zynqParts('cora-z7'), quality: QUALITY, expected: EXPECTED });
