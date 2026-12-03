// The warnings Vivado gives on each example, by board (test/vivado-examples-config.mjs): lock's led(3), driven by '0' on
// every board, is synthesis's Synth 8-3917 on each (#6872: run on the Basys 3, listed for the Boolean and the Urbana only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIVADO_WARNINGS } from './vivado-examples-config.mjs';
import { EXAMPLES } from './examples-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_LED3 = 'WARNING: [Synth 8-3917] design top has port led[3] driven by constant 0';

test('lock-fpga\'s top drives led(3) with a constant \'0\' (the reference of its warning)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'examples/lock-fpga/src/top.vhd'), 'utf8');
  // led <= digit & '0' & locked & alarm & opened: digit's 4 bits, then led(3)
  const m = /^\s*led\s*<=\s*digit\s*&\s*'0'\s*&\s*locked\s*&\s*alarm\s*&\s*opened\s*;/m.exec(src);
  assert.ok(m, 'led(3) is \'0\'');
  assert.match(src, /digit\s*:\s*(?:out\s+)?STD_LOGIC_VECTOR\s*\(\s*3\s+downto\s+0\s*\)/i);
});

test('every Vivado board lists lock-fpga\'s led[3] driven by constant 0, once (regression #6872)', () => {
  for (const [board, warnings] of Object.entries(VIVADO_WARNINGS)) {
    assert.deepEqual(warnings['lock-fpga'], [LOCK_LED3], board);
    for (const name of EXAMPLES) assert.ok(Array.isArray(warnings[name]), `${board}: ${name}'s warnings`);
  }
});
