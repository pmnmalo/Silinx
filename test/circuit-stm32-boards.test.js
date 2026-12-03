// The STM32 boards as the circuit editor's parts (#6647, core/circuit-boards.js): the Blue Pill's two rows as its
// silkscreen names them, the Nucleo-64's morpho connectors CN7 and CN10 as UM1724's table gives them (typed out here
// again, the reference), each port pin once, at 3.3 V, the System's board's pins (core/system-doc.js MCU_BOARDS); the
// supplies joined inside the board; the pins not connected; their bodies their drawings' (BOARD_ART); their details.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_PARTS, BOARD_ART } from '../core/circuit-boards.js';
import { mcuBoard } from '../core/system-doc.js';
import { partInfo } from '../core/circuit-part-info.js';

const part = (type) => BOARD_PARTS.find((p) => p.type === type);
const rows = (p, filter) => p.pins.filter(filter).sort((a, b) => a.dx - b.dx || a.dy - b.dy).map((q) => q.name);

test('the Blue Pill: its rows as its silkscreen names them, 0.6 inch apart, each port pin once at 3.3 V', () => {
  const p = part('bluepill'), b = mcuBoard('bluepill');
  // (USB on the left; the silkscreen's B12…3.3 along the bottom, G G 3.3 R B11…VB along the top)
  const SILK_BOTTOM = 'B12 B13 B14 B15 A8 A9 A10 A11 A12 A15 B3 B4 B5 B6 B7 B8 B9 5V G 3.3'.split(' ');
  const SILK_TOP = 'G G 3.3 R B11 B10 B1 B0 A7 A6 A5 A4 A3 A2 A1 A0 C15 C14 C13 VB'.split(' ');
  const silk = (n) => ({ G: 'GND', 3.3: '3V3', R: 'NRST', VB: 'VBAT', '5V': '5V' }[n] ?? `P${n}`);
  assert.deepEqual(rows(p, (q) => q.dy === 0), SILK_BOTTOM.map(silk));
  assert.deepEqual(rows(p, (q) => q.dy === -6), SILK_TOP.map(silk));
  assert.deepEqual(p.pins.map((q) => q.n), Array.from({ length: 40 }, (_, i) => i + 1));
  const ports = p.pins.filter((q) => q.dir === 'board');
  assert.deepEqual(ports.map((q) => q.name).sort(), [...b.pins].sort(), 'its port pins the System\'s board\'s');
  assert.ok(ports.every((q) => q.volts === 3.3));
  assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name), ['NRST', 'VBAT']);
  assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => `${q.name}${q.volts ? ` ${q.volts}` : ''}`), ['5V 5', 'GND', '3V3 3.3', 'GND', 'GND', '3V3 3.3']);
  assert.deepEqual(p.bridges, [[19, 21], [19, 22], [20, 23]], 'its GNDs joined, its 3V3s joined');
  assert.deepEqual(p.size, { x0: -0.92, y0: -7.48, x1: 19.92, y1: 1.48 });
  assert.deepEqual([BOARD_ART.bluepill.w, BOARD_ART.bluepill.h], [500, 215]);
  assert.match(partInfo('bluepill').about, /^Its two rows of 20 pins, 0\.6 inch apart/);
});

test('the Nucleo-F401RE: CN7 and CN10 as UM1724 gives them, CN10 2.4 inch right of CN7; each port pin once at 3.3 V; no PB11', () => {
  const p = part('nucleo-f401re'), b = mcuBoard('nucleo-f401re');
  // (UM1724's morpho connectors' table: CN7's and CN10's pins 1 to 38, odd and even in pairs)
  const UM_CN7 = 'PC10 PC11 PC12 PD2 VDD E5V BOOT0 GND NC NC NC IOREF PA13 RESET PA14 3V3 PA15 5V GND GND PB7 GND PC13 VIN PC14 NC PC15 PA0 PH0 PA1 PH1 PA4 VBAT PB0 PC2 PC1 PC3 PC0';
  const UM_CN10 = 'PC9 PC8 PB8 PC6 PB9 PC5 AVDD U5V GND NC PA5 PA12 PA6 PA11 PA7 PB12 PB6 NC PC7 GND PA9 PB2 PA8 PB1 PB10 PB15 PB4 PB14 PB5 PB13 PB3 AGND PA10 PC4 PA2 NC PA3 NC';
  const of = (n0) => p.pins.filter((q) => q.n > n0 && q.n <= n0 + 38).map((q) => q.name);
  assert.deepEqual(of(0).join(' '), UM_CN7);
  assert.deepEqual(of(38).join(' '), UM_CN10.replace('AGND', 'GND'), 'AGND a ground');
  // (pin 1 top left: odd pins CN7's outer column, CN10's inner)
  assert.deepEqual(p.pins.slice(0, 3).map((q) => [q.dx, q.dy]), [[0, 0], [1, 0], [0, 1]]);
  assert.deepEqual(p.pins.slice(38, 41).map((q) => [q.dx, q.dy]), [[24, 0], [25, 0], [24, 1]]);
  const ports = p.pins.filter((q) => q.dir === 'board');
  assert.deepEqual(ports.map((q) => q.name).sort(), [...b.pins].sort(), 'its port pins the System\'s board\'s');
  assert.equal(new Set(ports.map((q) => q.name)).size, ports.length, 'each once');
  assert.ok(!b.pins.includes('PB11') && !p.pins.some((q) => q.name === 'PB11'), 'the STM32F401RE\'s LQFP64 has no PB11');
  for (const nc of ['PA13', 'PA14', 'PC14', 'PC15', 'PH0', 'PH1', 'BOOT0', 'E5V', 'VIN']) assert.equal(p.pins.find((q) => q.name === nc).dir, 'nc', nc);
  assert.equal(p.pins.filter((q) => q.supply && q.name === 'GND').length, 7, 'CN7\'s four, CN10\'s two and its AGND');
  assert.deepEqual(p.size, { x0: -1, y0: -13, x1: 26.56, y1: 19.5 });
  assert.match(partInfo('nucleo-f401re').about, /LD2 is PA5's, B1 is PC13's \(0 while pressed\)\.$/);
});
