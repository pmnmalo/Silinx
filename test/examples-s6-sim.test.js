// The Nexys3's examples gates to stopwatch (its XC6SLX16), their routed designs simulated against their netlists
// (#7512): test/examples-s6-sim-lib.mjs (clock to selftest: test/examples-s6-sim-2.test.js, #10022: each file
// within a test file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'nexys3' }, 'Nexys3', ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga']);
