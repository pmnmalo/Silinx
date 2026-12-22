// The warnings Vivado gives on each example, by board (test/vivado-examples-config.mjs): lock's led(3), driven by '0' on
// every board, is synthesis's Synth 8-3917 on each (#6872: run on the Basys 3, listed for the Boolean and the Urbana only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VIVADO_WARNINGS, VIVADO_TEST_BOARDS, vivadoDrc } from './vivado-examples-config.mjs';
import { EXAMPLES } from './examples-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCK_LED3 = 'WARNING: [Synth 8-3917] design top has port led[3] driven by constant 0';

test('lock-fpga\'s top drives led(3) with a constant \'0\' (the reference of its warning)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'examples/lock-fpga/src/top.vhd'), 'utf8');
  // led <= digit & '0' & locked & alarm & opened (at LED_LOW false, the boards' Vivado builds on, #8481): digit's 4 bits,
  // then led(3)
  const m = /^\s*led\s*<=.*when\s+LED_LOW\s+else\b[^\n]*\n\s*digit\s*&\s*'0'\s*&\s*locked\s*&\s*alarm\s*&\s*opened\s*;/m.exec(src);
  assert.ok(m, 'led(3) is \'0\'');
  assert.match(src, /digit\s*:\s*(?:out\s+)?STD_LOGIC_VECTOR\s*\(\s*3\s+downto\s+0\s*\)/i);
});

test('every Vivado board lists lock-fpga\'s led[3] driven by constant 0, once (regression #6872)', () => {
  for (const [board, warnings] of Object.entries(VIVADO_WARNINGS)) {
    assert.deepEqual(warnings['lock-fpga'], [LOCK_LED3], board);
    for (const name of EXAMPLES) assert.ok(Array.isArray(warnings[name]), `${board}: ${name}'s warnings`);
  }
});

test('every board the Vivado test builds on has its expected warnings, and the test takes its boards from the list (regression #6985)', () => {
  assert.deepEqual(VIVADO_TEST_BOARDS, ['basys3', 'nexys-a7', 'cmod-a7', 'arty-s7', 'boolean', 'urbana', 'zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2']);
  for (const b of VIVADO_TEST_BOARDS) assert.ok(VIVADO_WARNINGS[b], `${b}'s warnings`);
  const src = fs.readFileSync(path.join(ROOT, 'test/vivado/examples.test.js'), 'utf8');
  assert.match(src, /for \(const b of VIVADO_TEST_BOARDS\./);
  // (the Cmod A7's 12 MHz as the Arty S7's: vga's pace counter, stopwatch's multipliers with no DPOP-2; its stopwatch's
  // x2 and x3 merged into x1, as on the Boolean, run on Vivado)
  assert.deepEqual({ ...VIVADO_WARNINGS['cmod-a7'], 'stopwatch-fpga': [] }, { ...VIVADO_WARNINGS['arty-s7'], 'stopwatch-fpga': [] });
  assert.deepEqual(VIVADO_WARNINGS['cmod-a7']['stopwatch-fpga'], [
    'WARNING: [Synth 8-6014] Unused sequential element x2_reg was removed. [/work/src/src/to_decimal.vhd:48]',
    'WARNING: [Synth 8-6014] Unused sequential element x3_reg was removed. [/work/src/src/to_decimal.vhd:49]']);
  assert.deepEqual(VIVADO_WARNINGS['arty-s7']['stopwatch-fpga'], []);
  assert.deepEqual(VIVADO_WARNINGS['cmod-a7']['vga-fpga'], ['WARNING: [Synth 8-6014] Unused sequential element pace_reg was removed. [/work/src/src/vga_sync.vhd:50]']);
  assert.deepEqual(vivadoDrc('cmod-a7', 'stopwatch-fpga'), [['DPIP-1', 'Warning', 'Input pipelining', 3]]);
  assert.deepEqual(vivadoDrc('basys3', 'stopwatch-fpga').map((r) => r[0]), ['DPIP-1', 'DPOP-2']);
});
