// The examples pong to clock on the Atlys's XC6SLX45 with nextpnr's Map (#3138), against Silinx's Map (#3139):
// examples-nextpnr-s6-pack-lib.mjs (gates to blinky: examples-nextpnr-s6-pack-atlys.test.js; #12066, each file within a
// test file's 15 minutes).
import { S6_TARGETS } from './examples-lib.mjs';
import { packTests } from './examples-nextpnr-s6-pack-lib.mjs';

packTests(S6_TARGETS.find(t => t.board === 'atlys'), ['pong-fpga', 'stopwatch-fpga', 'clock-fpga']);
