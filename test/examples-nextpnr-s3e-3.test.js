// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Examples on the Spartan-3E's devices by the nextpnr engine (#2811), micro80 to selftest: every seed routed with no warning, as
// test/examples-nextpnr-s3e.test.js says (#7158: split from it; clock to uart in test/examples-nextpnr-s3e-2.test.js, #10022: each file within
// 15 minutes).
import { EXAMPLES } from './examples-lib.mjs';
import { nextpnrS3eTests } from './examples-nextpnr-s3e-lib.mjs';

nextpnrS3eTests(EXAMPLES.indexOf('micro80-fpga'), EXAMPLES.length);
