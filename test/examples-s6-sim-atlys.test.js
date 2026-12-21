// The Atlys's examples gates to stopwatch (its XC6SLX45), their routed designs simulated against their netlists (#7577):
// test/examples-s6-sim-lib.mjs (clock to selftest: test/examples-s6-sim-atlys-2.test.js, #9257: each file within a test
// file's 15 minutes).
import { simTests } from './examples-s6-sim-lib.mjs';

simTests({ board: 'atlys' }, 'Atlys', ['gates-fpga', 'traffic-fpga', 'blinky-fpga', 'pong-fpga', 'stopwatch-fpga']);
