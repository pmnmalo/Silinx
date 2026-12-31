// The examples gates to blinky on the Atlys's XC6SLX45 with nextpnr's Map (#3138), against Silinx's Map (#3139):
// examples-nextpnr-s6-pack-lib.mjs (the Nexys3's: examples-nextpnr-s6-pack.test.js). pong to clock in
// examples-nextpnr-s6-pack-atlys-2.test.js (#12066), vga to selftest in examples-nextpnr-s6-pack-atlys-clock.test.js
// (#6991, #10331): each file within a test file's 15 minutes.
import { S6_TARGETS } from './examples-lib.mjs';
import { packTests } from './examples-nextpnr-s6-pack-lib.mjs';

packTests(S6_TARGETS.find(t => t.board === 'atlys'), ['gates-fpga', 'traffic-fpga', 'blinky-fpga']);
