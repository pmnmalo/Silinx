// The EDGE Spartan 6's examples clock to selftest (its XC6SLX9 in TQG144), their routed designs simulated against their netlists
// (#7577): test/examples-s6-sim-lib.mjs (gates to stopwatch: test/examples-s6-sim-edge-spartan6.test.js, #10022: each file
// within a test file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'edge-spartan6' }, 'EDGE Spartan 6', ['clock-fpga', 'vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']);
