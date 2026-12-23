// The EDGE Spartan 6's examples gates to stopwatch (its XC6SLX9 in TQG144), their routed designs simulated against their netlists
// (#7577): test/examples-s6-sim-lib.mjs (clock to selftest: test/examples-s6-sim-edge-spartan6-2.test.js, #10022: each file
// within a test file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'edge-spartan6' }, 'EDGE Spartan 6', ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga']);
