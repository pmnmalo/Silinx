// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The device folder's layout (#7013, roadmap #6906's phase 3; one layout since #7925): every FPGA example made in its
// device's folder, its files in basys2/ (#7063), against the same example's files at its root (copied from outside): Check Syntax, its test bench's simulation and its bitstream the
// same, the same warnings (the root's, which the examples' own tests assert), its .bit byte for byte.
//
// The examples gates to stopwatch; clock to lock in test/device-folder-examples-2.test.js (#7158: each file within a test
// file's 15 minutes), the battery in test/device-folder-examples-lib.mjs.
import { EXAMPLE_ORDER } from '../core/examples.js';
import { deviceFolderTests } from './device-folder-examples-lib.mjs';

deviceFolderTests(EXAMPLE_ORDER.slice(0, EXAMPLE_ORDER.indexOf('clock-fpga')));
