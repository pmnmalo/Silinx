// Every example on the Mimas V2's XC6SLX9-2 with nextpnr's Map (#3138), against Silinx's Map (#3139):
// examples-nextpnr-s6-pack-lib.mjs (#7337; the Nexys3's: examples-nextpnr-s6-pack.test.js).
import { S6_TARGETS } from './examples-lib.mjs';
import { packTests } from './examples-nextpnr-s6-pack-lib.mjs';

packTests(S6_TARGETS.find(t => t.board === 'mimas-v2'));
