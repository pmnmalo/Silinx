// The examples with drawings in SystemVerilog (#8034, phase 5) on the iCE40's, the ECP5's, the MachXO's and the GateMate's
// boards: the Silinx toolchain's flow to the bitstream, the Verilog build's byte for byte and its warnings
// (test/examples-sv-lib.mjs).
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ICE40_TARGETS, ECP5_TARGETS, MACHXO_TARGETS, GATEMATE_TARGETS } from './examples-lib.mjs';
import { svBoardTests } from './examples-sv-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-sv-lattice-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// (each board's default part: the ULX3S's and the MachXO3 kit's other parts, #8958, the same front end's output)
svBoardTests('the examples in SystemVerilog on the iCE40\'s, the ECP5\'s, the MachXO\'s and the GateMate\'s boards', [...ICE40_TARGETS, ...ECP5_TARGETS, ...MACHXO_TARGETS, ...GATEMATE_TARGETS].filter(t => !t.variant), tmp);
