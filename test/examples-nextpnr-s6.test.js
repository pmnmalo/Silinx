// uart, blinky and clock on the Spartan-6's boards by the nextpnr engine, every seed routed (#2791, #2800):
// test/examples-nextpnr-s6-lib.mjs (stopwatch and micro80: test/examples-nextpnr-s6-2.test.js, #10022: each file within a
// test file's 15 minutes).
import { nextpnrS6Tests } from './examples-nextpnr-s6-lib.mjs';

nextpnrS6Tests(['uart-fpga', 'blinky-fpga', 'clock-fpga']);
