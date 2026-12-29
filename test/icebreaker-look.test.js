// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The iCEBreaker by its maker's PCB (v1.0a to v1.0e, icebreaker-fpga/icebreaker): its snap-off LEDs' places, colours and
// names (#10723), its Pmods 9 pitches apart, its size and its snap-off part's place (#10724), each figure written here from it; a circuit saved before keeps each wire on its pin.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, PINOUT, withPinout } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { addPart, addWire } from '../core/circuit-edit.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { findBoard } from '../server/devices.js';

const { icebreakerArt, icebreakerPlaces } = await import('../web/js/emulator-icebreaker.js');
const TYPES = ['fpga-icebreaker', 'fpga-icebreaker-vga'];

test('#10723 the snap-off LEDs by the PCB: LED1 red in the middle on pin 26, LED2 left 27, LED3 right 25, LED4 top 23, LED5 bottom 21, the others green, each named beside it', () => {
  for (const id of ['icebreaker', 'icebreaker-vga']) {
    const b = findBoard(id), pins = b.resources.find((r) => r.name === 'led').pins;
    const leds = icebreakerPlaces(b).filter((q) => q.kind === 'led' && !q.part).map((q) => ({ pin: pins[q.k], x: q.x, y: q.y + q.h / 2, colour: q.colour ?? 'green' }));
    const cx = leds.reduce((a, q) => a + q.x, 0) / 5, cy = leds.reduce((a, q) => a + q.y, 0) / 5;
    const where = (q) => (Math.abs(q.x - cx) > 5 ? (q.x < cx ? 'left' : 'right') : Math.abs(q.y - cy) > 5 ? (q.y < cy ? 'top' : 'bottom') : 'middle');
    const names = [...icebreakerArt(b).matchAll(/<text x="([\d.]+)" y="([\d.]+)"[^>]*>(LED\d)</g)].map((m) => [+m[1], +m[2], m[3]]);
    const near = (q) => names.sort((m, n) => Math.hypot(m[0] - q.x, m[1] - q.y) - Math.hypot(n[0] - q.x, n[1] - q.y))[0][2];
    assert.deepEqual(leds.map((q) => [near(q), q.pin, where(q), q.colour]).sort(), [['LED1', '26', 'middle', 'red'], ['LED2', '27', 'left', 'green'],
      ['LED3', '25', 'right', 'green'], ['LED4', '23', 'top', 'green'], ['LED5', '21', 'bottom', 'green']], id);
    assert.match(b.resources.find((r) => r.name === 'led').label, /LED2, LED3, LED5, LED4, LED1/, 'its label in its pins\' order');
  }
});

test('#10724 by the PCB: PMOD1B 9 pitches from PMOD1A; the main board 50 x 37 mm, PMOD1A\'s pin 1 7.3 mm from its left edge and 4.5 from its top one; the snap-off part 21 x 37 mm, 2 mm from it, 73 x 37 mm in all', () => {
  const a = BOARD_ART.icebreaker, mm = (v) => Math.round(v / a.pitch * 25.4) / 10, art = icebreakerArt(findBoard('icebreaker'));
  const boards = [...art.matchAll(/<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="1[48]" fill="url\(#icbpcb\)/g)].map((m) => m.slice(1).map(Number));
  // (each PCB's edge drawn 4 pixels inside its place, but the snap-off part's left one)
  const [main, snap] = boards;
  assert.equal(boards.length, 2);
  const right = main[0] + main[2] + 4;
  assert.deepEqual([mm(right), mm(a.h), mm(a.w)], [50, 37, 73]);
  assert.deepEqual([mm(snap[0] - right), mm(a.w - snap[0]), snap[1], snap[3]], [2, 21.1, main[1], main[3]]);
  assert.deepEqual(a.pin1.map(mm), [7.3, 4.5]);
  const at = (n) => { const p = PARTS['fpga-icebreaker'].pins.find((q) => q.name === n); return [p.dx, p.dy]; };
  assert.deepEqual(['P1A1', 'P1A7', 'P1B1', 'P1B4', 'P1B7', 'P1B10'].map(at), [[0, 0], [0, -1], [9, 0], [12, 0], [9, -1], [12, -1]]);
  // (a gold hole drawn under each header's pin)
  const holes = new Set([...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="8" fill="#d8c67e"/g)].map((m) => `${m[1]},${m[2]}`));
  const pins = PARTS['fpga-icebreaker'].pins.filter((p) => !p.onboard);
  assert.deepEqual([pins.length, pins.filter((p) => !holes.has(`${a.pin1[0] + p.dx * a.pitch},${a.pin1[1] + p.dy * a.pitch}`)).map((p) => p.name)], [24, []]);
});

// the own I/O's places before, in the drawing's pixels then (pin 1 at (98, 50), 31 a pitch), as v16.0.3 had them
const BEFORE = { CLK: [116, 116], LED0: [842, 253], LED1: [813, 253], LED2: [871, 253], LED3: [842, 221], LED4: [842, 285], BTN0: [938, 162], BTN1: [955, 239], BTN2: [938, 346],
  LEDR_N: [114, 372], LEDG_N: [114, 348], BTN_N: [49, 365], RX: [264, 230], TX: [264, 244] };
const step = ([x, y]) => [(x - 98) / 31, (y - 50) / 31], round = (v) => Math.round(v * 100) / 100 || 0;
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x, y]; };
// a wire on each of `points` ([x, y] from the part's pin 1), the board at (100, 60) turned `rot`
const bench = (type, points, rot, more = {}) => ({ parts: [{ id: 'F1', type, x: 100, y: 60, ...(rot ? { rot } : {}), ...more }],
  wires: points.map((p, i) => { const [x, y] = turned(p, rot); return { id: `w${i}`, points: [[round(100 + x), round(60 + y)], [500 + i, 500]] }; }) });
const names = (m) => { const nets = circuitNets(m).nets; return m.wires.map((w) => nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name).join()); };

test('#10723 #10724 a circuit saved before: a wire on each of the board\'s pins, its Pmods\' and its own I/O, still on it, the board turned or not, though an LED is where another was; read again, the same; one saved now left alone', () => {
  for (const type of TYPES) for (const rot of [0, 1, 2, 3]) {
    // (PMOD1B's pins from the 10th column on then, PMOD1A's where they are)
    const pins = PARTS[type].pins, before = (p) => (p.onboard ? step(BEFORE[p.name]) : p.conn === 'P1B' ? [p.dx + 1, p.dy] : [p.dx, p.dy]);
    const all = pins.map((p) => p.name);
    assert.deepEqual([all.length, pins.filter((p) => p.conn === 'P1B').length], type.endsWith('vga') ? [14, 0] : [38, 12]);
    const old = normalizeCircuit(bench(type, pins.map(before), rot)), now = normalizeCircuit(bench(type, pins.map((p) => [p.dx, p.dy]), rot, { pinout: PINOUT }));
    // (each wire on its own pin's place, the supplies' too, of which a net has several)
    const place = (p) => { const [x, y] = turned([p.dx, p.dy], rot); return [round(100 + x), round(60 + y)]; };
    for (const [what, m] of [['before', old], ['now', now]]) {
      assert.deepEqual(m.wires.map((w) => w.points[0]), pins.map(place), `${type} turned ${rot}, ${what}`);
      assert.deepEqual(names(m).map((n) => n.split(',')[0]), all, `${type} turned ${rot}, ${what}`);
      assert.equal(m.parts[0].pinout, PINOUT);
      assert.deepEqual(normalizeCircuit(JSON.parse(JSON.stringify(m))), m, `${type} turned ${rot}, ${what}: moved once`);
      assert.deepEqual(checkCircuit(m).map((d) => d.message), all.map((_, i) => `The wire w${i}'s end (${500 + i},500) joins nothing`));
    }
  }
});

test('#10723 a board placed now carries the mark, so its LEDs\' wires stay where they are drawn', () => {
  for (const type of TYPES) {
    assert.equal(withPinout({ id: 'F1', type, x: 0, y: 0 }).pinout, PINOUT);
    const r = addPart(normalizeCircuit({ name: 'c', parts: [], wires: [] }), { type, at: [10, 10] }), q = PARTS[type].pins.find((p) => p.name === 'LED0');
    const w = addWire(r.model, { from: [round(10 + q.dx), round(10 + q.dy)], to: [90, 90] });
    assert.deepEqual([r.error, w.error, names(normalizeCircuit(JSON.parse(JSON.stringify(w.model))))], [undefined, undefined, ['LED0']], type);
  }
});
