// The processor boards as a circuit's parts, a module of their own (#10534, core/circuit-boards-mcu.js), and what the boards'
// parts are made with (core/circuit-boards-grid.js): core/circuit-boards.js's own, under the names it had.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as boards from '../core/circuit-boards.js';
import * as mcu from '../core/circuit-boards-mcu.js';
import * as grid from '../core/circuit-boards-grid.js';
import { MCU_BOARDS } from '../core/boards-mcu.js';

test('the processor boards\' parts: each board of the table once, on its board, at its level; first in BOARD_PARTS, in their order', () => {
  const ids = mcu.MCU_BOARD_PARTS.map((p) => p.type);
  assert.deepEqual([...ids].sort(), MCU_BOARDS.map((b) => b.id).sort());
  assert.deepEqual(ids.slice(0, 10), ['arduino-uno', 'arduino-nano', 'arduino-pro-mini', 'arduino-pro-mini-3v3', 'arduino-mega', 'arduino-leonardo', 'pro-micro', 'pro-micro-3v3', 'nano-33-ble', 'uno-r4-minima']);
  for (const p of mcu.MCU_BOARD_PARTS) {
    const b = MCU_BOARDS.find((x) => x.id === p.type);
    assert.deepEqual([p.kind, p.board, p.title, p.vio], ['board', b.id, b.name, b.vio], p.type);
    assert.deepEqual(p.size, grid.artSize(p.type), p.type);
  }
  // (the parts themselves, not copies: what is added to one is seen by both)
  mcu.MCU_BOARD_PARTS.forEach((p, i) => assert.equal(boards.BOARD_PARTS[i], p, p.type));
  assert.ok(boards.BOARD_PARTS.slice(ids.length).every((p) => p.type.startsWith('fpga-')));
});

test('core/circuit-boards.js exports the names that moved, the same values; neither new module reads it', () => {
  for (const name of ['NANO33_SILK', 'ESP32_DEVKIT_HEADERS', 'XIAO_SILK', 'NANO_ESP32_SILK']) assert.equal(boards[name], mcu[name], name);
  assert.equal(boards.BOARD_ART, grid.BOARD_ART);
  for (const f of ['circuit-boards-grid', 'circuit-boards-mcu']) {
    assert.doesNotMatch(fs.readFileSync(new URL(`../core/${f}.js`, import.meta.url), 'utf8'), /from '\.\/circuit-boards\.js'/, f);
  }
});

test('what the parts are made with: a pin, the power pins of one name joined, the connectors\' runs, a name\'s connector and number, a body on the grid', () => {
  const at = [grid.pin(1, 'GND', 'gnd', 0, 0, { supply: true }), grid.pin(2, 'D2', 'board', 1, 0), grid.pin(3, 'GND', 'gnd', 2, 0, { supply: true }), grid.pin(4, '5V', 'vcc', 3, 0, { supply: true, volts: 5 })];
  assert.deepEqual(at[1], { n: 2, name: 'D2', dir: 'board', dx: 1, dy: 0 });
  assert.deepEqual(grid.power(at), [[1, 3]]);
  assert.deepEqual(grid.power([at[1]]), []);
  assert.deepEqual(grid.onHeaders(at, [['J1', 2], ['J2', 2]]).map((p) => [p.conn, p.no]), [['J1', 1], ['J1', 2], ['J2', 1], ['J2', 2]]);
  assert.deepEqual(['JA1', 'JP1_5', 'P1A7', 'JAB_0', 'D13'].map(grid.connOf), [{ conn: 'JA', no: 1 }, { conn: 'JP1', no: 5 }, { conn: 'P1A', no: 7 }, { conn: 'JAB' }, {}]);
  assert.deepEqual([grid.r2(1.005), grid.r2(-0.001), Object.is(grid.r2(-0.001), 0)], [1, 0, true]);
  // (an Uno's drawing: 486 x 378, 18 to a pitch, its SCL at 133.2, 18)
  assert.deepEqual(grid.artSize('arduino-uno'), { x0: -7.4, y0: -1, x1: 19.6, y1: 20 });
});
