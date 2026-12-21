// The examples with drawings in SystemVerilog (#8034, phase 5) on the Spartan-3E's and the Spartan-6's boards but the
// Basys2-250 (examples-sv.test.js): the Silinx toolchain's whole flow, the Verilog build's bitstream byte for byte and its
// warnings (test/examples-sv-lib.mjs). blinky and traffic here, gates and lock in examples-sv-s3e-s6.test.js (#9257: each
// file within a test file's 15 minutes).
import { after } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TARGETS } from './examples-lib.mjs';
import { svBoardTests } from './examples-sv-lib.mjs';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-examples-sv-s3e-s6-2-'));
process.env.SILINX_CONFIG_DIR = path.join(tmp, 'config');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

svBoardTests('the examples in SystemVerilog on the Spartan-3E\'s and the Spartan-6\'s boards', TARGETS.filter(t => !(t.board === 'basys2' && t.variant === '250')), tmp,
  { examples: ['blinky-fpga', 'traffic-fpga'], steps: ['synth', 'translate', 'map', 'par', 'trce', 'bitgen'] });
