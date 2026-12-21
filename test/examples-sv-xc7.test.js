// The examples with drawings in SystemVerilog (#8034, phase 5) on the 7-series' boards and the Zynq-7000's: the Silinx
// toolchain's flow to the .bit, the Verilog build's byte for byte and its warnings (test/examples-sv-lib.mjs). gates and traffic
// here, blinky and lock in examples-sv-xc7-2.test.js (#9257: each file within a test file's 15 minutes).
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { XC7_TARGETS, ZYNQ_TARGETS } from './examples-lib.mjs';
import { svBoardTests } from './examples-sv-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-sv-xc7-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

svBoardTests('the examples in SystemVerilog on the 7-series\' and the Zynq-7000\'s boards', [...XC7_TARGETS, ...ZYNQ_TARGETS], tmp, { examples: ['gates-fpga', 'traffic-fpga'] });
