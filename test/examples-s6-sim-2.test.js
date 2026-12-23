// The Nexys3's examples clock to selftest (its XC6SLX16), their routed designs simulated against their netlists
// (#7512): test/examples-s6-sim-lib.mjs (gates to stopwatch: test/examples-s6-sim.test.js, #10022: each file
// within a test file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'nexys3' }, 'Nexys3', ['clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']);
