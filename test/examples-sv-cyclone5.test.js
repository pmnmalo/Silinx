// The examples with drawings in SystemVerilog (#8034, phase 5) on the Cyclone V's boards (Mistral's database): the Silinx
// toolchain's flow to the .rbf, the Verilog build's byte for byte and its warnings (test/examples-sv-lib.mjs).
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISTRAL_TARGETS } from './examples-lib.mjs';
import { svBoardTests } from './examples-sv-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-sv-cyclone5-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

svBoardTests('the examples in SystemVerilog on the Cyclone V\'s boards', MISTRAL_TARGETS, tmp);
