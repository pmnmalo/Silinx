// The PICDEM 4's drawing (#10068, web/js/emulator-picdem4.js), Microchip's dark blue board of 2003: its parts' names, each
// once; its prototype area's holes, one for each pin of the PIC16F628A, drawn where the circuit's grid has them; its sockets,
// the device in the PIC16's of 18 pins, the others empty; the parts that show or take something, those of its pins' table,
// none over another; its colours the stylesheet's. (Its live parts: test/board-drawn-parts.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { PICDEM_4 } from '../packages/silinx-pic24/src/pic16/index.js';
import { mcuBoard } from '../core/bench-doc.js';

globalThis.document ??= { createElementNS: () => ({ setAttribute() {} }) };
const { picdem4Art, PICDEM4_ART, PICDEM4_HOLES, PICDEM4_PLACES } = await import('../web/js/emulator-picdem4.js');
const art = picdem4Art();
const texts = [...art.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
const count = (t) => texts.filter((x) => x === t).length;

test('#10068 its parts, each drawn once, its silkscreen\'s names; the maker\'s logo and name left out', () => {
  const parts = [...art.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(parts).size, parts.length);
  const range = (p, a, b) => Array.from({ length: b - a + 1 }, (_, k) => `${p}${a + k}`);
  for (const p of [...range('U', 1, 8), ...range('J', 1, 28), 'J29', 'Y1', 'Y2', 'Y3', 'Q1', 'VR1', 'CR1', 'CR2', 'D3', 'LCD1', ...range('C', 1, 23), 'Q3', 'R35', 'R36', 'R4', 'R12', 'R15', 'R33', 'R34', ...range('R', 25, 32)]) assert.ok(parts.includes(p), p);
  // (the LEDs and the buttons are the bench's, drawn with their state)
  assert.deepEqual([...Object.keys(PICDEM_4.leds), ...Object.keys(PICDEM_4.buttons)].filter((p) => parts.includes(p)), []);
  for (const t of ['PICDEM 4 DEMO BOARD ©2003', 'RESET', 'S1', 'S2', 'S3', 'CONTRAST', 'RS-232', 'ICD', 'MOTOR', 'LIN', 'EEPROM', 'CANNED OSC', 'REAL TIME CLOCK', 'PROTOTYPE AREA', 'LCD DISPLAY', 'PIC16F628A', '8/14 PIN', 'RA0 POT', 'RA3 POT']) assert.equal(count(t), 1, t);
  // (a pin's name by its LED and in the prototype area; RA4 and RB0 also a button's, RB4 and RB5 J8's, RA1 and RB1 a port's)
  assert.deepEqual(['RB7', 'RB6', 'RA0', 'RA2', 'RA3', 'RA4', 'RB0', 'OSC1', 'OSC2'].map(count), [2, 2, 2, 2, 2, 2, 2, 1, 1]);
  assert.doesNotMatch(art, /undefined|NaN|Microchip/i);
});

test('#10068 the device in U7, by its name; U5, U8 and Y1 empty sockets, every hole of them drawn', () => {
  assert.match(picdem4Art('PIC16F648A'), />PIC16F648A</);
  const group = (name) => art.slice(art.indexOf(`<g data-part="${name}">`), art.indexOf('</g>', art.indexOf(`<g data-part="${name}">`)));
  const holes = (name) => [...group(name).matchAll(/<circle /g)].length / 2;
  assert.deepEqual(['U5', 'U8', 'Y1'].map((n) => [holes(n), /<text/.test(group(n))]), [[14, false], [18, false], [14, false]]);
  assert.match(group('U7'), />PIC16F628A</);
});

test('#10068 its prototype area\'s holes: the device\'s 16 pins and the supply, each a hole of its own on the grid, drawn there', () => {
  assert.deepEqual(Object.keys(PICDEM4_HOLES).filter((n) => /^R/.test(n)).sort(), [...mcuBoard('picdem4').pins].sort());
  assert.equal(new Set(Object.values(PICDEM4_HOLES).map(String)).size, 18);
  const [, k, x0, y0] = /scale\(([\d.]+)\) translate\((-?\d+) (-?\d+)\)/.exec(art).map(Number);
  const drawn = [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [(+m[1] + x0) * k, (+m[2] + y0) * k]);
  for (const [name, [dx, dy]] of Object.entries(PICDEM4_HOLES)) {
    const x = PICDEM4_ART.pin1[0] + dx * PICDEM4_ART.pitch, y = PICDEM4_ART.pin1[1] + dy * PICDEM4_ART.pitch;
    assert.ok(drawn.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01), name);
  }
});

test('#10068 its LEDs, buttons, potentiometers and LCD: the pins\' table\'s, inside the board, none over another', () => {
  const of = (kind) => PICDEM4_PLACES.filter((q) => q.kind === kind).map((q) => q.part);
  assert.deepEqual([of('led').sort(), of('btn'), of('pot'), of('lcd')], [Object.keys(PICDEM_4.leds).sort(), Object.keys(PICDEM_4.buttons), Object.keys(PICDEM_4.analog), ['LCD1']]);
  const boxes = PICDEM4_PLACES.map((q) => [q.x - q.w / 2, q.y, q.x + q.w / 2, q.y + q.h]);
  for (const [l, t, r, b] of boxes) assert.ok(l > 0 && t > 0 && r < PICDEM4_ART.w && b < PICDEM4_ART.h);
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])));
  // (from the left, as the silkscreen names them)
  assert.deepEqual(PICDEM4_PLACES.filter((q) => q.kind === 'led').sort((a, b) => a.x - b.x).map((q) => PICDEM_4.leds[q.part]), ['RB7', 'RB6', 'RB5', 'RB4', 'RA3', 'RA2', 'RA1', 'RA0']);
});

test('#10068 its colours: each the stylesheet\'s, none written in it', () => {
  const css = fs.readFileSync(new URL('../web/css/system-editor.css', import.meta.url), 'utf8');
  const defined = [...css.matchAll(/(--p4d-[\w-]+):/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set([...art.matchAll(/var\((--p4d-[\w-]+)\)/g)].map((m) => m[1]))].sort(), defined);
  assert.doesNotMatch(art, /#[0-9a-f]{3,8}"/i);
});
