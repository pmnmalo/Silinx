// The MSP430 LaunchPads as the circuit editor's parts (#6648, core/circuit-boards.js): their BoosterPack headers J1 and J2
// as TI's user's guides give them (SLAU772's and SLAU739's pinouts, typed out here again, the reference), J2 1.8 inch
// right of J1, J3's 5V and GND by J1's top; each port pin once, at 3.3 V, the System's board's pins (core/system-doc.js
// MCU_BOARDS, named P1_0 as Energia names them); TEST and RST not connected; the supplies joined inside the board; their
// bodies their drawings' (BOARD_ART); their details.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_PARTS, BOARD_ART } from '../core/circuit-boards.js';
import { mcuBoard } from '../core/system-doc.js';
import { partInfo } from '../core/circuit-part-info.js';

const part = (type) => BOARD_PARTS.find((p) => p.type === type);
// a header's pins by their numbers, its port pins as TI names them (P1.0)
const header = (p, from, to) => p.pins.filter((q) => q.n >= from && q.n <= to).sort((a, b) => a.n - b.n).map((q) => q.name.replace('_', '.')).join(' ');

for (const [id, J1, J2] of [
  ['msp-exp430g2et', '3V3 P1.0 P1.1 P1.2 P1.3 P1.4 P1.5 P2.0 P2.1 P2.2', 'P2.3 P2.4 P2.5 P1.6 P1.7 RST TEST P2.7 P2.6 GND'],
  ['msp-exp430fr2433', '3V3 P1.0 P1.5 P1.4 P1.6 P1.7 P2.4 P2.7 P1.3 P1.2', 'P2.0 P2.1 P3.1 P2.5 P2.6 RST P3.2 P2.2 P1.1 GND'],
]) {
  test(`#6648 the ${id}: J1 and J2 as TI gives them, J2 1.8 inch right of J1, J3; each port pin once at 3.3 V; TEST and RST not connected`, () => {
    const p = part(id), b = mcuBoard(id);
    assert.equal(header(p, 1, 10), J1, 'J1, pins 1 to 10');
    assert.equal(header(p, 11, 20), J2, 'J2, pins 11 to 20');
    // (J1 by the left edge top to bottom; J2 18 pitches to its right, its pin 20 at the top; J3 beside J1's top)
    assert.deepEqual([1, 10, 20, 11, 21, 22].map((n) => p.pins.find((q) => q.n === n)).map((q) => [q.dx, q.dy]), [[0, 0], [0, 9], [18, 0], [18, 9], [1, 0], [1, 1]]);
    const ports = p.pins.filter((q) => q.dir === 'board');
    assert.deepEqual(ports.map((q) => q.name).sort(), [...b.pins].sort(), 'its port pins the System\'s board\'s');
    assert.equal(new Set(ports.map((q) => q.name)).size, ports.length, 'each once');
    assert.ok(ports.every((q) => q.volts === 3.3));
    assert.deepEqual(p.pins.filter((q) => q.dir === 'nc').map((q) => q.name).sort(), id === 'msp-exp430g2et' ? ['RST', 'TEST'] : ['RST']);
    assert.deepEqual(p.pins.filter((q) => q.supply).map((q) => `${q.name}${q.volts ? ` ${q.volts}` : ''}`), ['3V3 3.3', 'GND', '5V 5', 'GND']);
    assert.deepEqual(p.bridges, [[20, 22]], 'its GNDs joined');
    assert.equal(p.title, b.name);
    assert.match(partInfo(id).about, /^Its BoosterPack headers J1 and J2 \(10 pins each, 1\.8 inch apart\) and J3 \(5V, GND\)/);
  });
}

test('#6648 their bodies: the G2ET 2.29 x 2.98 inch, the FR2433 2.39 x 3.17 inch (180 pixels an inch), J1\'s pin 1 about 1.57 inch from the top', () => {
  const inch = (v) => Math.round((v / 180) * 100) / 100;
  assert.deepEqual([BOARD_ART['msp-exp430g2et'], BOARD_ART['msp-exp430fr2433']].map((a) => [inch(a.w), inch(a.h), inch(a.pin1[1])]), [[2.29, 2.98, 1.57], [2.39, 3.17, 1.58]]);
  assert.deepEqual(part('msp-exp430g2et').size, { x0: -2.39, y0: -15.72, x1: 20.5, y1: 14.06 });
});
