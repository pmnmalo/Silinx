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
  assert.deepEqual(Object.keys(pins).sort(), ['EXPLORER_1632', 'PIM_PINS']);
  for (const k of Object.keys(pins)) { assert.equal(board[k], pins[k], k); assert.equal(api[k], pins[k], k); }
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

test('#6117 the pins\' module imports nothing (no emulator behind it)', () => {
  const text = fs.readFileSync(path.join(ROOT, 'packages/silinx-pic24/src/explorer1632-pins.js'), 'utf8');
  assert.deepEqual(text.match(/^\s*(import|export)\b[^;]*\bfrom\b.*$/gm) || [], []);
});
