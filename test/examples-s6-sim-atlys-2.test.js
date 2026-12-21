// The Atlys's examples clock to selftest (its XC6SLX45), their routed designs simulated against their netlists (#7577):
// test/examples-s6-sim-lib.mjs (gates to stopwatch: test/examples-s6-sim-atlys.test.js, #9257: each file within a test
// file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'atlys' }, 'Atlys', ['clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']);
