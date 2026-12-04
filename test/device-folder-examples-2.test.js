// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The device folder's layout (#7013) on the examples clock to lock: each made in basys2/ against the same example made
// at its root, as test/device-folder-examples.test.js says (#7158: split from it, each file within 15 minutes).
import { EXAMPLE_ORDER } from '../core/examples.js';
import { deviceFolderTests } from './device-folder-examples-lib.mjs';

deviceFolderTests(EXAMPLE_ORDER.slice(EXAMPLE_ORDER.indexOf('clock-fpga')));
