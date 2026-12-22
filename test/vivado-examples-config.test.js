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
  assert.deepEqual(VIVADO_TEST_BOARDS, ['basys3', 'nexys-a7', 'cmod-a7', 'arty-s7', 'boolean', 'urbana', 'zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7']);
  for (const b of VIVADO_TEST_BOARDS) assert.ok(VIVADO_WARNINGS[b], `${b}'s warnings`);
  const src = fs.readFileSync(path.join(ROOT, 'test/vivado/examples.test.js'), 'utf8');
  assert.match(src, /for \(const b of VIVADO_TEST_BOARDS\./);
  // (the Cmod A7's 12 MHz as the Arty S7's: vga's pace counter)
  assert.deepEqual(VIVADO_WARNINGS['cmod-a7'], VIVADO_WARNINGS['arty-s7']);
  assert.deepEqual(VIVADO_WARNINGS['cmod-a7']['vga-fpga'], ['WARNING: [Synth 8-6014] Unused sequential element pace_reg was removed. [/work/src/src/vga_sync.vhd:50]']);
});

test('stopwatch-fpga\'s x2 and x3, equal to x1, are removed on every board, their lines the source\'s (regression #10373)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'examples/stopwatch-fpga/src/to_decimal.vhd'), 'utf8').split('\n');
  const line = (x) => src.findIndex((l) => new RegExp(`^\\s*${x} <= value;`).test(l)) + 1;
  const want = ['x2', 'x3'].map((x) => `WARNING: [Synth 8-6014] Unused sequential element ${x}_reg was removed. [/work/src/src/to_decimal.vhd:${line(x)}]`);
  assert.deepEqual([line('x2'), line('x3')], [48, 49]);
  for (const [board, warnings] of Object.entries(VIVADO_WARNINGS)) assert.deepEqual(warnings['stopwatch-fpga'], want, board);
});

test('stopwatch-fpga\'s DRC: DPOP-2 alone, as measured on the Cmod A7; none on a Spartan-7; a Zynq-7000\'s ZPS7-1 besides (regression #10374)', () => {
  const DPOP2 = ['DPOP-2', 'Warning', 'MREG Output pipelining', 3], ZPS7 = ['ZPS7-1', 'Warning', 'PS7 block required', 1];
  for (const b of ['basys3', 'nexys-a7', 'cmod-a7']) assert.deepEqual(vivadoDrc(b, 'stopwatch-fpga'), [DPOP2], b);
  for (const b of ['arty-s7', 'boolean', 'urbana']) assert.deepEqual(vivadoDrc(b, 'stopwatch-fpga'), [], b);
  for (const b of ['zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2']) assert.deepEqual([vivadoDrc(b, 'stopwatch-fpga'), vivadoDrc(b, 'lock-fpga')], [[DPOP2, ZPS7], [ZPS7]], b);
});
