// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The iCEBreaker by its maker's PCB (v1.0a to v1.0e, icebreaker-fpga/icebreaker): its snap-off LEDs' places, colours and
// names (#10723), each figure written here from it; a circuit saved before keeps each wire on its pin.
import '../scripts/web-import-hooks.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PARTS, PINOUT, withPinout } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { circuitNets } from '../core/circuit-net.js';
import { checkCircuit } from '../core/circuit-check.js';
import { addPart, addWire } from '../core/circuit-edit.js';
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

// the own I/O's places before, in the drawing's pixels then (pin 1 at (98, 50), 31 a pitch), as v16.0.3 had them
const BEFORE = { LED0: [842, 253], LED1: [813, 253], LED2: [871, 253], LED3: [842, 221], LED4: [842, 285] };
const step = ([x, y]) => [(x - 98) / 31, (y - 50) / 31], round = (v) => Math.round(v * 100) / 100 || 0;
const turned = ([x, y], rot) => { for (let k = 0; k < rot; k++) [x, y] = [-y, x]; return [x, y]; };
// a wire on each of `points` ([x, y] from the part's pin 1), the board at (100, 60) turned `rot`
const bench = (type, points, rot, more = {}) => ({ parts: [{ id: 'F1', type, x: 100, y: 60, ...(rot ? { rot } : {}), ...more }],
  wires: points.map((p, i) => { const [x, y] = turned(p, rot); return { id: `w${i}`, points: [[round(100 + x), round(60 + y)], [500 + i, 500]] }; }) });
const names = (m) => { const nets = circuitNets(m).nets; return m.wires.map((w) => nets.find((n) => n.wires.includes(w.id)).pins.map((p) => p.name).join()); };

test('#10723 a circuit saved before: a wire on each of the board\'s own I/O still on it, the board turned or not, though an LED is where another was; read again, the same; one saved now left alone', () => {
  for (const type of TYPES) for (const rot of [0, 1, 2, 3]) {
    const io = PARTS[type].pins.filter((p) => p.onboard), all = io.map((p) => p.name);
    assert.equal(all.length, 14);
    const old = normalizeCircuit(bench(type, io.map((p) => (BEFORE[p.name] ? step(BEFORE[p.name]) : [p.dx, p.dy])), rot));
    const now = normalizeCircuit(bench(type, io.map((p) => [p.dx, p.dy]), rot, { pinout: PINOUT }));
    for (const [what, m] of [['before', old], ['now', now]]) {
      assert.deepEqual(names(m), all, `${type} turned ${rot}, ${what}`);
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
