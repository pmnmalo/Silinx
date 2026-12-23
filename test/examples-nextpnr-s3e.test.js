// Examples on the Spartan-3E's devices by the nextpnr engine: routed on every seed, with no warning (#2811). Place & Route
// tries the seeds from the first on and skips one nextpnr cannot route without a word (open-flow-nextpnr.js), and the
// examples are set to one placement (Optimization Fast), so the test runs Place & Route on each seed itself: 1 to 4, the
// placements of the Normal effort (nextpnrTries). Each example on one of the four devices, in turn (all of them on each,
// seeds 1 to 8: #2811's sweep, every run routed with no warning on 0.19.0 and on 0.20.0; 1.0.0 is 0.20.0's engine: #2438; about 6 minutes here).
// - #2800's router fix (nextpnr-spartan's PR 11, in nextpnr-himbaechel-spartan3e 0.20.0): a net whose box fits in one of
//   nextpnr's router partitions but whose route leaves it. The single-threaded router (the WebAssembly build) retried it
//   only inside the partition and gave it up as unroutable; it now hands it to the whole-device pass.
//
// The examples gates to stopwatch; clock to selftest in test/examples-nextpnr-s3e-2.test.js and -3 (#7158, #10022: each file
// within a test file's 15 minutes), the tests in test/examples-nextpnr-s3e-lib.mjs.
import { EXAMPLES } from './examples-lib.mjs';
import { nextpnrS3eTests } from './examples-nextpnr-s3e-lib.mjs';

nextpnrS3eTests(0, EXAMPLES.indexOf('clock-fpga'));
