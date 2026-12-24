// The PICDEM 2 Plus's drawing (#5506, web/js/emulator-picdem2plus.js), Microchip's red board of 2002: its parts' names,
// each once; its headers' holes, one for each port pin of the PIC16F877A, drawn where the circuit's grid has them; the
// parts that show or take something, those of its pins' table, where the board has them, none over another; its colours
// the stylesheet's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './ui/core-hooks.js';
import { Pic16Node, PICDEM_2_PLUS } from '../packages/silinx-pic24/src/pic16/index.js';

globalThis.document ??= { createElementNS: () => ({ setAttribute() {} }) };
const { picdemArt, PICDEM_ART, PICDEM_HOLES, PICDEM_PLACES } = await import('../web/js/emulator-picdem2plus.js');
const { knobArrow } = await import('../web/js/circuit-draw-picdem-parts.js');
const art = picdemArt();
const texts = [...art.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);

test('#5506 its parts, each drawn once, its silkscreen\'s names; the board\'s, not the newer one\'s (no J3, no J4)', () => {
  const parts = [...art.matchAll(/data-part="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(parts).size, parts.length);
  for (const p of ['J1', 'J2', 'J5', 'J6', 'J7', 'J8', 'J9', 'U1', 'U2', 'U3', 'U4', 'U5', 'U6', 'U8', 'Y1', 'Y2', 'Y3', 'P1', 'Q1', 'LCD1', 'R16', 'R20', 'RA', 'RB', 'RC', 'RD', 'RE', ...Array.from({ length: 6 }, (_, k) => `R${19 + k}`)]) assert.ok(parts.includes(p), p);
  assert.ok(!parts.includes('J3') && !parts.includes('J4'));
  for (const t of ['PICDEM 2 PLUS', 'DEMO BOARD', '©2002', 'RESET', 'S1', 'S2', 'S3', 'CONTRAST', 'RS-232', 'ICD', 'PIC16F877A', '18 PIN', '28 PIN', '40 PIN', 'RA PORT', 'RB PORT', 'RC PORT', 'RD PORT', 'RE PORT']) assert.equal(texts.filter((x) => x === t).length, 1, t);
  // (RA4 and RB0 also their buttons' names; RA0 the potentiometer's)
  assert.deepEqual(['RB3', 'RB2', 'RB1', 'RB0', 'RA4', 'RA0'].map((t) => texts.filter((x) => x === t).length), [1, 1, 1, 2, 1, 1]);
  assert.doesNotMatch(art, /undefined|NaN/);
});

test('#5506 its headers: the device\'s 33 port pins, each at a hole of its own on the grid, drawn there', () => {
  const pins = Object.keys(PICDEM_HOLES).filter((n) => /^R/.test(n));
  assert.deepEqual(pins.sort(), [...new Pic16Node({}).pins].sort());
  const places = Object.values(PICDEM_HOLES);
  assert.equal(new Set(places.map(String)).size, places.length);
  assert.ok(places.flat().every(Number.isInteger));
  // (the drawing's holes, from the photograph's pixels to its own)
  const [, k, x0, y0] = /scale\(([\d.]+)\) translate\((-?\d+) (-?\d+)\)/.exec(art).map(Number);
  const drawn = [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)"/g)].map((m) => [(+m[1] + x0) * k, (+m[2] + y0) * k]);
  for (const [name, [dx, dy]] of Object.entries(PICDEM_HOLES)) {
    const x = PICDEM_ART.pin1[0] + dx * PICDEM_ART.pitch, y = PICDEM_ART.pin1[1] + dy * PICDEM_ART.pitch;
    assert.ok(drawn.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01), name);
  }
});

test('#5506 its LEDs, buttons, LCD, potentiometer and buzzer: the pins\' table\'s, inside the board, none over another', () => {
  const of = (kind) => PICDEM_PLACES.filter((q) => q.kind === kind).map((q) => q.part);
  assert.deepEqual(of('led').sort(), Object.keys(PICDEM_2_PLUS.leds));
  assert.deepEqual(of('btn'), [PICDEM_2_PLUS.reset, ...Object.keys(PICDEM_2_PLUS.buttons)]);
  assert.deepEqual([of('pot'), of('lcd'), of('buzzer')], [Object.keys(PICDEM_2_PLUS.analog), ['LCD1'], ['P1']]);
  const boxes = PICDEM_PLACES.map((q) => [q.x - q.w / 2, q.y, q.x + q.w / 2, q.y + q.h]);
  for (const [l, t, r, b] of boxes) assert.ok(l > 0 && t > 0 && r < PICDEM_ART.w && b < PICDEM_ART.h);
  boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1])));
  // (the LEDs from the left: RB3 to RB0)
  assert.deepEqual(PICDEM_PLACES.filter((q) => q.kind === 'led').sort((a, b) => a.x - b.x).map((q) => PICDEM_2_PLUS.leds[q.part]), ['RB3', 'RB2', 'RB1', 'RB0']);
});

test('#5506 the potentiometer\'s arrow: up half way, down left at 0 and down right at 1, on its knob', () => {
  const q = PICDEM_PLACES.find((p) => p.kind === 'pot'), cy = q.y + q.h / 2;
  const points = (share) => [...knobArrow(q, share).matchAll(/[ML](-?[\d.]+),(-?[\d.]+)/g)].map((m) => [m[1] - q.x, m[2] - cy]);
  const tip = (share) => points(share)[1].map(Math.round);
  assert.deepEqual([tip(0), tip(0.5), tip(1)], [[-11, 11], [0, -16], [11, 11]]);
  for (const share of [0, 0.3, 1]) assert.ok(points(share).every(([x, y]) => Math.hypot(x, y) < q.w / 2));
});

test('#5506 its colours: each the stylesheet\'s, none written in it', () => {
  const css = fs.readFileSync(new URL('../web/css/system-editor.css', import.meta.url), 'utf8');
  const defined = [...css.matchAll(/(--p2p-[\w-]+):/g)].map((m) => m[1]).sort();
  assert.deepEqual([...new Set([...art.matchAll(/var\((--p2p-[\w-]+)\)/g)].map((m) => m[1]))].sort(), defined);
  assert.doesNotMatch(art, /#[0-9a-f]{3,8}"/i);
});
