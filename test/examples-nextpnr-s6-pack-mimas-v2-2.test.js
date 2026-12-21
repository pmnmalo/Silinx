// The examples vga to selftest on the Mimas V2's XC6SLX9-2 with nextpnr's Map (#3138), against Silinx's Map (#3139):
// examples-nextpnr-s6-pack-lib.mjs (gates to clock: examples-nextpnr-s6-pack-mimas-v2.test.js; #9257, each file within a
// test file's 15 minutes).
import { S6_TARGETS } from './examples-lib.mjs';
import { packTests } from './examples-nextpnr-s6-pack-lib.mjs';

packTests(S6_TARGETS.find(t => t.board === 'mimas-v2'), ['vga-fpga', 'isqrt-fpga', 'uart-fpga', 'micro80-fpga', 'lock-fpga', 'selftest-fpga']);
