// The Explorer 16/32's pins, data alone (#6117: packages/silinx-pic24/src/explorer1632-pins.js, moved out of
// explorer1632.js so that the page draws the board, core/circuit-boards.js, without loading the PIC24 emulator): the
// same tables through the package's entry and explorer1632.js, and the module imports nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as pins from '../packages/silinx-pic24/src/explorer1632-pins.js';
import * as board from '../packages/silinx-pic24/src/explorer1632.js';
import * as api from '../packages/silinx-pic24/src/index.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

test('#6117 the pins\' tables: the same ones through explorer1632.js and the entry', () => {
  assert.deepEqual(Object.keys(pins).sort(), ['EXPLORER_1632', 'EXPLORER_1632_MU810', 'EXPLORER_1632_MX360', 'EXPLORER_NETS', 'MU810_PIM_PINS', 'MX360_PIM_PINS', 'PIM_PINS', 'explorerWith']);
  for (const k of ['EXPLORER_1632', 'PIM_PINS']) { assert.equal(board[k], pins[k], k); assert.equal(api[k], pins[k], k); }
});

test('#6117 the tables as the schematic gives them: the PIM\'s pins, the LEDs, the EEPROM\'s CS', () => {
  assert.equal(Object.keys(pins.PIM_PINS).length, 83);   // (100, but the supplies', MCLR's, 73, 74 and 86)
  assert.deepEqual([pins.PIM_PINS[17], pins.PIM_PINS[79], pins.PIM_PINS[13], pins.PIM_PINS[2]], ['RA0', 'RG0', undefined, undefined]);
  assert.deepEqual(Object.values(pins.EXPLORER_1632.leds), ['RA0', 'RA1', 'RA2', 'RA3', 'RA4', 'RA5', 'RA6', 'RA7']);
  assert.equal(pins.EXPLORER_1632.eeprom.cs, 'RG0');
  // (every pin the board names is one the PIM brings out)
  const out = new Set(Object.values(pins.PIM_PINS));
  for (const pin of [...Object.values(pins.EXPLORER_1632.leds), ...Object.values(pins.EXPLORER_1632.buttons), ...pins.EXPLORER_1632.lcd.data]) assert.ok(out.has(pin), pin);
});

test('#5506 one table of the board\'s nets: through the PIC24\'s module, its board; through the dsPIC33\'s, the sockets\' lines it has not', () => {
  assert.deepEqual(pins.explorerWith(pins.PIM_PINS, pins.EXPLORER_1632.analog), pins.EXPLORER_1632);
  const { A, B } = pins.EXPLORER_1632_MU810.mikrobus;
  assert.deepEqual(A, { AN: 'RB0', RST: 'RG14', CS: 'RG9', SCK: 'RG6', MISO: 'RG7', MOSI: 'RG8', PWM: 'RD0', INT: 'RA15', RX: 'RF2', TX: 'RF3', SCL: 'RG2', SDA: 'RG3' });
  assert.deepEqual(B, { AN: 'RB1', RST: 'RE9', CS: 'RB2', SCK: 'RD0', MISO: null, MOSI: 'RF8', PWM: 'RD3', INT: 'RE8', RX: 'RF4', TX: 'RF5', SCL: 'RG2', SDA: 'RG3' });
});

test('#5506 the PIC32\'s module: each of its pins the chip\'s own of that number, every port once; every line of the sockets on one', () => {
  const { A, B } = pins.EXPLORER_1632_MX360.mikrobus, p = pins.MX360_PIM_PINS;
  assert.deepEqual([Object.keys(p).length, new Set(Object.values(p)).size, p[54], p[55], p[25], p[13], p[86]], [85, 85, 'RF7', 'RF6', 'RB0', undefined, undefined]);
  assert.deepEqual(A, { AN: 'RB0', RST: 'RG14', CS: 'RG9', SCK: 'RG6', MISO: 'RG7', MOSI: 'RG8', PWM: 'RD0', INT: 'RA15', RX: 'RF2', TX: 'RF3', SCL: 'RG2', SDA: 'RG3' });
  assert.deepEqual(B, { AN: 'RB1', RST: 'RE9', CS: 'RB2', SCK: 'RF6', MISO: 'RF7', MOSI: 'RF8', PWM: 'RD3', INT: 'RE8', RX: 'RF4', TX: 'RF5', SCL: 'RG2', SDA: 'RG3' });
  assert.equal(pins.EXPLORER_1632_MX360.eeprom.cs, 'RD12');
});

test('#6117 the pins\' module imports nothing (no emulator behind it)', () => {
  const text = fs.readFileSync(path.join(ROOT, 'packages/silinx-pic24/src/explorer1632-pins.js'), 'utf8');
  assert.deepEqual(text.match(/^\s*(import|export)\b[^;]*\bfrom\b.*$/gm) || [], []);
});
