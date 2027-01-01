// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Every board's own parts drawn on the bench (#8362, #5636): each LED, switch, button and digit of a board's description
// (core/boards*.js: the FPGA boards'; core/bench-doc.js MCU_BOARDS and silinx-pic24's EXPLORER_1632: the processor
// boards') has a part of the bench's drawing (web/js/circuit-draw-board.js: an FPGA board's places, a processor board's
// live parts), checked against the descriptions, not the drawings' own lists. A resource on a breadboard kit or a Pmod
// module is the module's, not the board's: not asked for. The gaps found by the audit are known, each by its issue, and
// listed exactly: a fix removes its entry. The Explorer 16/32's parts (#8362): where its Show inside wires them
// (core/board-chip-mcu.js), in the board's order, apart, on the board; drawn at rest and live (its LEDs lit, a button
// held, its LCD's rows, R6 and the TC1047A set by their − and +).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { BOARDS } from '../core/boards.js';
import { BOARD_ART } from '../core/circuit-boards.js';
import { PARTS } from '../core/circuit-parts.js';
import fs from 'node:fs';
import { MCU_BOARDS } from '../core/bench-doc.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { MICROBIT_LEDS } from '../core/bench-sim-nrf52.js';
import { EXPLORER_1632 } from '../packages/silinx-pic24/src/explorer1632-pins.js';
import { PICDEM_2_PLUS } from '../packages/silinx-pic24/src/pic16/picdem2plus-pins.js';
import { PICDEM_4 } from '../packages/silinx-pic24/src/pic16/picdem4-pins.js';

const { boardDrawing } = await import('../web/js/circuit-draw-board.js');
const { EXPLORER_PLACES } = await import('../web/js/emulator-explorer.js');
const { PICDEM_PLACES } = await import('../web/js/emulator-picdem2plus.js');
const { PICDEM4_PLACES } = await import('../web/js/emulator-picdem4.js');
const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const { picoArt } = await import('../web/js/emulator-pico.js');
const { stm32Art } = await import('../web/js/emulator-stm32.js');
const { xiaoArt } = await import('../web/js/emulator-xiao.js');
const { superMiniArt } = await import('../web/js/emulator-supermini.js');
const { devkitV1Art } = await import('../web/js/emulator-devkit-v1.js');
const { nanoEsp32Art } = await import('../web/js/emulator-nano-esp32.js');
const { d1MiniArt } = await import('../web/js/emulator-d1mini.js');
const { nodeMcuArt } = await import('../web/js/emulator-nodemcu.js');
const { nano33Art } = await import('../web/js/emulator-nano33.js');
const { mcuPlaces, drawMcuParts, LED_COLOURS } = await import('../web/js/circuit-draw-mcu.js');

// the gaps the audit found (#8362), by board: what is not drawn on the bench, each with its issue
// (#8368's gone: the Tang Nano 20K's WS2812 a place of its own, lit by its data; the Pano Logic G1 and G2 not drawn yet, #10667, #12105)
const KNOWN_FPGA = { 'panologic-g1': ['(no drawing)'], 'panologic-g2': ['(no drawing)'], 'panologic-g2-parts': ['(no drawing)'] };
// (the processor boards: none since #8366)
const KNOWN_MCU = {};

// the kinds of a resource's group drawn as a place of one of those kinds (a button's place a switch's on a few boards, a
// reset its power button's)
const KINDS = { LEDs: ['led'], 'RGB LED': ['led', 'ws2812'], Switches: ['sw', 'btn'], Buttons: ['btn', 'sw', 'power'], Reset: ['btn', 'power'] };
// a resource that is a module's or a breadboard kit's (its label says so), not the board's own
const OFF_BOARD = /breadboard|on Pmod|PmodSWT|on the header|on J\d/i;
const hit = (q, r, i, kinds) => kinds.includes(q.kind) && (q.part === `${r.name}${i}` || (q.part === r.name && r.pins.length === 1)
  || ((q.part == null ? q.res ?? q.kind : q.res) === r.name && (q.k ?? 0) === i));

// an FPGA board's resources with no place on its bench drawing (each by its name once), its digits counted
async function fpgaGaps(b) {
  const d = await boardDrawing(BOARD_ART[b.id] ? b.id : b.id.replace(/-vga$/, ''));
  if (!d) return ['(no drawing)'];
  const places = d[1](b), miss = new Set();
  for (const r of b.resources) {
    const kinds = KINDS[r.group];
    // (a reset the design drives is not a button: the OrangeCrab's rst_n, its header's RST, #8364)
    if (!kinds || r.dir === 'out' && r.group === 'Reset' || (OFF_BOARD.test(r.label) && !/snap-off/.test(r.label))) continue;
    r.pins.forEach((_, i) => { if (!places.some((q) => hit(q, r, i, kinds))) miss.add(r.name); });
  }
  const segs = b.resources.filter((r) => /7-seg/.test(r.group) && !OFF_BOARD.test(r.label));
  const digits = segs.filter((r) => /^an/.test(r.name)).reduce((s, r) => s + r.pins.length, 0) + segs.filter((r) => /^hex\d/.test(r.name)).length;
  if (places.filter((q) => q.kind === 'digit').length !== digits) miss.add('(digits)');
  return [...miss];
}

test('#8362 every FPGA board\'s LEDs, switches, buttons and digits drawn on the bench, but the known gaps', async () => {
  const gaps = {};
  for (const b of BOARDS) { const g = await fpgaGaps(b); if (g.length) gaps[b.id] = g; }
  assert.deepEqual(gaps, KNOWN_FPGA);
  // (the check finds a gap: a board's places without its first LED)
  const basys2 = BOARDS.find((b) => b.id === 'basys2'), d = await boardDrawing('basys2'), places = d[1](basys2);
  const r = basys2.resources.find((x) => x.name === 'led');
  assert.equal(places.some((q) => hit(q, r, 0, ['led'])), true);
  assert.equal(places.filter((q) => !(q.kind === 'led' && (q.k ?? 0) === 0)).some((q) => hit(q, r, 0, ['led'])), false);
});

// a processor board's own parts as its description gives them (core/bench-emu.js EMU_BOARDS: an Arduino's LED L on D13, a
// Pico's on GP25; a micro:bit's display and its buttons A and B, P5 and P11)
function described(b) {
  if (b.id === 'explorer-1632') return [...Object.keys(EXPLORER_1632.leds), ...Object.keys(EXPLORER_1632.buttons), ...Object.keys(EXPLORER_1632.analog), 'LCD1'];
  if (b.id === 'picdem2plus') return [...Object.keys(PICDEM_2_PLUS.leds), 'S1', ...Object.keys(PICDEM_2_PLUS.buttons), ...Object.keys(PICDEM_2_PLUS.analog), 'LCD1', 'P1'];
  if (b.id === 'picdem4') return [...Object.keys(PICDEM_4.leds), ...Object.keys(PICDEM_4.buttons), ...Object.keys(PICDEM_4.analog), 'LCD1'];
  if (b.id === 'microbit-v2') return MICROBIT_LEDS.length === 25 ? ['display', 'A', 'B'] : [];
  const leds = b.leds ? Object.keys(b.leds) : b.arch === 'avr' || b.id === 'pico' || b.led ? ['LED'] : [];
  return [...leds, ...Object.keys(b.buttons ?? {})];
}
// what the bench draws live of it: the Explorer's parts (web/js/circuit-draw-explorer.js), else its LED (its art's `l`) and
// its own parts (web/js/circuit-draw-mcu.js, #8366: the micro:bit's display, buttons and touch logo, #8536, the LaunchPads', the
// Nucleo's B1)
const LOADED = { 'esp32-devkit-v1': devkitV1Art, 'xiao-esp32s3': xiaoArt, 'esp32c3-supermini': superMiniArt, 'nano-esp32': nanoEsp32Art, 'd1-mini': d1MiniArt, 'nodemcu-v1': nodeMcuArt, 'nano-33-ble': nano33Art };   // (a drawing loaded on first use, #10123)
function live(b) {
  if (b.id === 'explorer-1632') return EXPLORER_PLACES.map((q) => q.part);
  if (b.id === 'picdem2plus') return PICDEM_PLACES.map((q) => q.part);
  if (b.id === 'picdem4') return PICDEM4_PLACES.map((q) => q.part);
  const art = LOADED[b.id] ? LOADED[b.id](b.id) : b.arch === 'avr' || b.arch === 'ra4m1' ? arduinoArt(b) : b.arch === 'stm32' ? stm32Art(b.id) : /^rp20|^rp23/.test(b.arch) ? picoArt(b.id) : null;
  return [...(art?.l ? ['LED'] : []), ...new Set(mcuPlaces(b.id).map((q) => q.part))];
}

test('#8362 every processor board\'s LEDs and buttons drawn live on the bench, but the known gaps', () => {
  const gaps = {};
  for (const b of MCU_BOARDS) {
    const have = new Set(live(b)), miss = described(b).filter((p) => !have.has(p));
    if (miss.length) gaps[b.id] = miss;
  }
  assert.deepEqual(gaps, KNOWN_MCU);
});

test('#8362 the Explorer 16/32\'s parts: where Show inside wires them, in the board\'s order, apart, on the board', () => {
  const a = BOARD_ART['explorer-1632'], pts = MCU_CHIP['explorer-1632'].points, at = Object.fromEntries(EXPLORER_PLACES.map((q) => [q.part, q]));
  assert.deepEqual(Object.keys(at), ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10', 'S3', 'S6', 'S5', 'S4', 'LCD1', 'R6', 'TC1047A']);
  // (D10 at the left, D3 at the right; S3, S6, S5, S4 left to right under them; 0.18 inch apart, a button 6 mm)
  const xs = (ns) => ns.map((n) => at[n].x);
  assert.deepEqual(xs(['D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3']), [...xs(['D10', 'D9', 'D8', 'D7', 'D6', 'D5', 'D4', 'D3'])].sort((p, q) => p - q));
  assert.deepEqual(xs(['S3', 'S6', 'S5', 'S4']), [...xs(['S3', 'S6', 'S5', 'S4'])].sort((p, q) => p - q));
  assert.ok(at.S3.y > at.D3.y + at.D3.h, 'the buttons under the LEDs');
  assert.ok(Math.abs(at.S3.w - 6 / 25.4 * 10 * a.pitch) < 1, 'a 6 mm button');
  // (each LED and button where Show inside's wire ends: its point at its middle, on its top or just above it)
  for (const n of [...Object.keys(EXPLORER_1632.leds), ...Object.keys(EXPLORER_1632.buttons)]) {
    const q = at[n], p = pts[n];
    assert.ok(Math.abs(p.x - q.x) <= 1 && p.y <= q.y && q.y - p.y <= 3, `${n}: its point (${p.x}, ${p.y}) at its top (${q.x}, ${q.y})`);
  }
  // (on the board, none over another)
  const box = (q) => ({ l: q.x - q.w / 2, r: q.x + q.w / 2, t: q.y, b: q.y + q.h });
  for (const q of EXPLORER_PLACES) { const r = box(q); assert.ok(r.l >= 0 && r.t >= 0 && r.r <= a.w && r.b <= a.h, q.part); }
  for (const [i, p] of EXPLORER_PLACES.entries()) for (const q of EXPLORER_PLACES.slice(i + 1)) {
    const r = box(p), s = box(q);
    assert.ok(r.r <= s.l || s.r <= r.l || r.b <= s.t || s.b <= r.t, `${p.part} over ${q.part}`);
  }
});

// a small SVG document for the drawing (web/js/dom.js sv's createElementNS, setAttribute, append)
class FakeNode {}
class FakeEl extends FakeNode {
  constructor(tag) { super(); this.tag = tag; this.attrs = {}; this.children = []; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...cs) { this.children.push(...cs); }
  get all() { return this.children.flatMap((c) => (c instanceof FakeEl ? [c, ...c.all] : [])); }
  get text() { return this.children.map((c) => (c instanceof FakeEl ? c.text : c.data)).join(''); }
}
function withFakeDom(fn) {
  const saved = [globalThis.document, globalThis.Node];
  globalThis.Node = FakeNode;
  globalThis.document = { createElementNS: (_, tag) => new FakeEl(tag), createTextNode: (data) => Object.assign(new FakeNode(), { data: String(data) }) };
  try { return fn(); } finally { [globalThis.document, globalThis.Node] = saved; }
}

test('#8362 the Explorer 16/32 drawn on the bench: at rest, and as it shows on the bench\'s run', async () => {
  const { drawExplorerParts } = await import('../web/js/circuit-draw-explorer.js');
  const draw = (live) => withFakeDom(() => { const g = new FakeEl('g'); drawExplorerParts(g, 'explorer-1632', live); return g.all; });
  const of = (els, f) => els.filter(f);
  // (at rest: its LEDs dark, its buttons up and not inputs, R6 half way, no row on its LCD, no − and +)
  const rest = draw(null);
  const leds = of(rest, (e) => /circ-bd-led/.test(e.attrs.class ?? ''));
  assert.deepEqual(leds.map((e) => [e.attrs['data-part'], /circ-bd-on/.test(e.attrs.class)]), Object.keys(EXPLORER_1632.leds).map((d) => [d, false]));
  assert.equal(of(rest, (e) => /circ-bd-btn/.test(e.attrs.class ?? '')).length, 4);
  assert.deepEqual([of(rest, (e) => e.attrs['data-input']).length, of(rest, (e) => e.attrs.class === 'circ-exp-lcd').length], [0, 0]);
  const knob = (els) => Number(els.find((e) => e.attrs.class === 'circ-exp-knob').attrs.x), R6 = EXPLORER_PLACES.find((q) => q.part === 'R6');
  assert.equal(knob(rest), R6.x - R6.w / 2 + 20 + (R6.w - 56) * 0.5);
  // (on the run: D5 lit, D7 half, S4 held, its rows, R6 at its end, 31 °C; each button an input by its name, R6's and the
  // TC1047A's − and +)
  const run = draw({ leds: { D5: 1, D7: 0.5 }, held: { S4: true }, analog: { R6: 1, TC1047A: 31 }, lcd: ['Knight rider', 'Steps 0001  sp 5'], ins: {} });
  assert.deepEqual(of(run, (e) => /circ-bd-on/.test(e.attrs.class ?? '')).map((e) => [e.attrs['data-part'], Number(e.attrs['fill-opacity']).toFixed(2)]), [['D5', '1.00'], ['D7', '0.65']]);
  assert.deepEqual(of(run, (e) => e.attrs['data-input'] === 'bd-btn').map((e) => [e.attrs['data-res'], e.attrs['data-lever'], e.all.some((c) => /circ-bd-pressed/.test(c.attrs.class ?? ''))]),
    [['S3', '0', false], ['S6', '0', false], ['S5', '0', false], ['S4', '0', true]]);
  assert.deepEqual(of(run, (e) => e.attrs.class === 'circ-exp-lcd').map((e) => e.text), ['Knight rider', 'Steps 0001  sp 5']);
  assert.equal(knob(run), R6.x - R6.w / 2 + 20 + (R6.w - 56));
  assert.deepEqual(of(run, (e) => e.attrs['data-input'] === 'bd-nudge').map((e) => `${e.attrs['data-res']}${e.attrs['data-lever']}`), ['R6-1', 'R61', 'TC1047A-1', 'TC1047A1']);
  assert.deepEqual(of(run, (e) => e.attrs.class === 'circ-exp-val').map((e) => e.text), ['100 %', '31 °C']);
  // (a button pressed on the drawing, as set, before the run has it)
  assert.equal(draw({ leds: {}, held: {}, analog: {}, lcd: [], ins: { S3: false, S30: true } }).filter((e) => /circ-bd-pressed/.test(e.attrs.class ?? '')).length, 1);
});

test('#5506 the PICDEM 2 Plus drawn on the bench: its parts on it, apart; at rest, and as it shows on the bench\'s run', async () => {
  const { drawPicdemParts } = await import('../web/js/circuit-draw-picdem.js');
  const a = BOARD_ART.picdem2plus, box = (q) => ({ l: q.x - q.w / 2, r: q.x + q.w / 2, t: q.y, b: q.y + q.h });
  for (const [i, p] of PICDEM_PLACES.entries()) {
    const r = box(p);
    assert.ok(r.l >= 0 && r.t >= 0 && r.r <= a.w && r.b <= a.h, p.part);
    for (const q of PICDEM_PLACES.slice(i + 1)) { const s = box(q); assert.ok(r.r <= s.l || s.r <= r.l || r.b <= s.t || s.b <= r.t, `${p.part} over ${q.part}`); }
  }
  const draw = (live) => withFakeDom(() => { const g = new FakeEl('g'); drawPicdemParts(g, live); return g.all; });
  const cls = (els, c) => els.filter((e) => (e.attrs.class ?? '').split(' ').includes(c));
  const arrow = (els) => cls(els, 'circ-p2p-arrow').map((e) => e.attrs.d)[0];
  // (at rest: dark, no input, no row, no sound, no value)
  const rest = draw(null);
  assert.deepEqual(cls(rest, 'circ-bd-led').map((e) => [e.attrs['data-part'], cls([e], 'circ-bd-on').length]).sort(), [['D2', 0], ['D3', 0], ['D4', 0], ['D5', 0]]);
  assert.deepEqual([cls(rest, 'circ-bd-btn').length, rest.filter((e) => e.attrs['data-input']).length, cls(rest, 'circ-exp-lcd').length, cls(rest, 'circ-p2p-sound').length, cls(rest, 'circ-exp-val').length], [3, 0, 0, 0, 0]);
  // (on the run: D3 lit, D5 half, S2 held, S1 pressed on the drawing, its rows, R16 at its end, 31 °C, its buzzer at 1 kHz)
  const run = draw({ leds: { D3: 1, D5: 0.5 }, held: { S2: true }, ins: { S10: true }, analog: { R16: 1, TC74: 31 }, lcd: ['PIC16', 'row 2'], buzzer: { sounding: true, hz: 1000 } });
  assert.deepEqual(cls(run, 'circ-bd-on').map((e) => [e.attrs['data-part'], Number(e.attrs['fill-opacity']).toFixed(2)]).sort(), [['D3', '1.00'], ['D5', '0.65']]);
  assert.deepEqual(run.filter((e) => e.attrs['data-input'] === 'bd-btn').map((e) => [e.attrs['data-res'], cls(e.all, 'circ-bd-pressed').length]).sort(), [['S1', 1], ['S2', 1], ['S3', 0]]);
  assert.deepEqual(cls(run, 'circ-exp-lcd').map((e) => e.text), ['PIC16', 'row 2']);
  assert.deepEqual(run.filter((e) => e.attrs['data-input'] === 'bd-nudge').map((e) => `${e.attrs['data-res']}${e.attrs['data-lever']}`), ['R16-1', 'R161', 'TC74-1', 'TC741']);
  assert.deepEqual(cls(run, 'circ-exp-val').map((e) => e.text).sort(), ['100 %', '1000 Hz', '31 °C']);
  // (no − nor + over a header's hole, 3 from its middle)
  const boxes = cls(run, 'circ-temp-btn').map((g) => g.all.find((e) => e.tag === 'rect').attrs).map((r) => ['x', 'y', 'width', 'height'].map((k) => Number(r[k])));
  assert.equal(boxes.length, 4);
  for (const p of PARTS.picdem2plus.pins) {
    const px = a.pin1[0] + p.dx * a.pitch, py = a.pin1[1] + p.dy * a.pitch;
    for (const [x, y, w, h] of boxes) assert.ok(px + 3 <= x || px - 3 >= x + w || py + 3 <= y || py - 3 >= y + h, `${p.name} under a button`);
  }
  assert.notEqual(arrow(run), arrow(rest));
  assert.equal(cls(draw({ leds: {}, held: {}, ins: {}, analog: {}, lcd: [], buzzer: { sounding: false, hz: 0 } }), 'circ-p2p-sound').length, 0);
});

test('#10068 the PICDEM 4 drawn on the bench: at rest dark, nothing to press; on its run its LEDs as lit, its buttons and its four potentiometers', async () => {
  const { drawPicdemParts } = await import('../web/js/circuit-draw-picdem4.js');
  const draw = (live) => withFakeDom(() => { const g = new FakeEl('g'); drawPicdemParts(g, live); return g.all; });
  const cls = (els, c) => els.filter((e) => (e.attrs.class ?? '').split(' ').includes(c));
  const arrows = (els) => cls(els, 'circ-p2p-arrow').map((e) => e.attrs.d);
  const rest = draw(null);
  assert.deepEqual([cls(rest, 'circ-bd-led').length, cls(rest, 'circ-bd-on').length, cls(rest, 'circ-bd-btn-grey').length, arrows(rest).length, rest.filter((e) => e.attrs['data-input']).length, cls(rest, 'circ-exp-val').length], [8, 0, 3, 4, 0, 0]);
  const run = draw({ leds: { D8: 1, D10: 0.5, D9: 0.01 }, held: { S3: true }, ins: { S10: true }, analog: { R33: 0.2, R34: 0.5, R15: 0.5, R12: 1 } });
  assert.deepEqual(cls(run, 'circ-bd-on').map((e) => [e.attrs['data-part'], Number(e.attrs['fill-opacity']).toFixed(2)]).sort(), [['D10', '0.65'], ['D8', '1.00']]);
  assert.deepEqual(run.filter((e) => e.attrs['data-input'] === 'bd-btn').map((e) => [e.attrs['data-res'], cls(e.all, 'circ-bd-pressed').length]).sort(), [['S1', 1], ['S2', 0], ['S3', 1]]);
  assert.deepEqual(run.filter((e) => e.attrs['data-input'] === 'bd-nudge').map((e) => `${e.attrs['data-res']}${e.attrs['data-lever']}`), ['R33', 'R34', 'R15', 'R12'].flatMap((r) => [`${r}-1`, `${r}1`]));
  assert.deepEqual(cls(run, 'circ-exp-val').map((e) => [e.attrs['data-value'], e.text]), [['R33', '20 %'], ['R34', '50 %'], ['R15', '50 %'], ['R12', '100 %']]);
  assert.deepEqual(arrows(run).map((d, i) => d === arrows(rest)[i]), [false, true, true, false]);
  // (no − nor + over another)
  const boxes = cls(run, 'circ-temp-btn').map((g) => g.all.find((e) => e.tag === 'rect').attrs).map((r) => ['x', 'y', 'width', 'height'].map((k) => Number(r[k])));
  assert.equal(boxes.length, 8);
  boxes.forEach(([x, y, w, h], i) => boxes.slice(i + 1).forEach(([a, b, c, d]) => assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y)));
});

test('#8363 the boards\' RGB LEDs drawn from their places: red, green and blue, numbered as the board\'s LEDs, on the board', async () => {
  const { ledNumbers } = await import('../core/emulate.js');
  const RGB = { 'arty-a7': ['led0_rgb', 'led1_rgb', 'led2_rgb', 'led3_rgb'], 'cmod-a7': ['led0_rgb'], 'arty-s7': ['led0_rgb', 'led1_rgb'], 'zybo-z7': ['led6_rgb'],
    'arty-z7': ['led4_rgb', 'led5_rgb'], 'pynq-z1': ['led4_rgb', 'led5_rgb'], 'pynq-z2': ['led4_rgb', 'led5_rgb'], 'cora-z7': ['led0_rgb', 'led1_rgb'], boolean: ['rgb0', 'rgb1'], urbana: ['rgb0', 'rgb1'], 'step-mxo2': ['rgb1_n', 'rgb2_n'] };
  for (const [id, list] of Object.entries(RGB)) {
    const b = BOARDS.find((x) => x.id === id), a = BOARD_ART[id], n = ledNumbers(b), places = (await boardDrawing(id))[1](b);
    for (const res of list) {
      const ls = places.filter((q) => q.kind === 'led' && q.res === res);
      assert.deepEqual(ls.map((q) => [q.colour, q.num, q.k]), [['red', n[res], 0], ['green', n[res] + 1, 1], ['blue', n[res] + 2, 2]], `${id} ${res}`);
      // (in a row, left to right, apart, on the board)
      assert.ok(ls.every((q, i) => !i || q.x - ls[i - 1].x >= q.w), `${id} ${res} apart`);
      assert.ok(ls.every((q) => q.x - q.w / 2 >= 0 && q.x + q.w / 2 <= a.w && q.y >= 0 && q.y + q.h <= a.h), `${id} ${res} on the board`);
    }
    // (no other LED's number taken twice)
    const nums = places.filter((q) => q.kind === 'led').map((q) => q.num ?? q.k);
    assert.equal(new Set(nums).size, nums.length, id);
  }
});

test('#8364 the DE0-CV\'s KEY4 (RESET_N) a button of its places, where its art draws it; the OrangeCrab\'s rst_n, an output, none', async () => {
  const b = BOARDS.find((x) => x.id === 'de0-cv'), places = (await boardDrawing('de0-cv'))[1](b);
  const key4 = places.find((q) => q.kind === 'btn' && q.res === 'reset_n'), keys = places.filter((q) => q.kind === 'btn' && q.res == null);
  assert.deepEqual([key4.k, key4.x, key4.y + key4.h / 2], [0, 767, 676]);
  // (right of KEY0, smaller, as the board's art draws them)
  assert.ok(keys.every((q) => q.x < key4.x) && key4.w < keys[0].w);
  assert.ok(places.some((q) => q.kind === 'port' && q.res === 'reset_n'));
  const oc = BOARDS.find((x) => x.id === 'orangecrab');
  assert.equal(oc.resources.find((r) => r.name === 'rst_n').dir, 'out');
  assert.equal((await boardDrawing('orangecrab'))[1](oc).some((q) => q.res === 'rst_n'), false);
});

test('#8365 the iCEstick drawn on the bench: the board alone, its LEDs D1..D5 (D5 green) on it, its + VGA drawn as it', async () => {
  const { BOARD_PARTS } = await import('../core/circuit-boards.js');
  for (const id of ['icestick', 'icestick-vga']) {
    const d = BOARD_PARTS.find((x) => x.board === id), b = BOARDS.find((x) => x.id === id);
    const [art, placesOf] = await boardDrawing(d.art ?? d.board), a = BOARD_ART[d.art ?? d.board];
    assert.match(art(), /iCE40HX1K/, id);
    assert.doesNotMatch(art(), /BREADBOARD/, `${id}: its breadboards not the board's`);
    const leds = placesOf(b).filter((q) => q.kind === 'led');
    assert.deepEqual(leds.map((q) => [q.k, q.colour ?? 'green']), [[0, 'red'], [1, 'red'], [2, 'red'], [3, 'red'], [4, 'green']], id);
    for (const q of leds) assert.ok(q.x >= 0 && q.x + q.w <= a.w && q.y >= 0 && q.y + q.h <= a.h, `${id} LED${q.k + 1} on the board`);
  }
});

test('#10541 the processor boards\' LEDs lit in their own colours: the table of their makers\' documents, each colour the stylesheet\'s', () => {
  assert.deepEqual(Object.entries(LED_COLOURS).map(([id, c]) => `${id}: ${c.led}${c.power ? `, ${c.power}` : ''}`), ['arduino-uno: yellow, green', 'arduino-nano: yellow, green', 'arduino-mega: yellow, green', 'arduino-leonardo: yellow, green',
    'arduino-pro-mini: green, red', 'arduino-pro-mini-3v3: green, red', 'pro-micro: yellow, red', 'pro-micro-3v3: yellow, red', 'uno-r4-minima: yellow, green', 'uno-r4-wifi: yellow, green', 'esp32-devkit-v1: blue, red', 'xiao-esp32s3: orange', 'esp32c3-supermini: blue', 'nano-esp32: yellow, green',
    'd1-mini: blue', 'nano-33-ble: yellow', 'nucleo-f401re: green, red', 'nucleo-f446re: green, red', 'blackpill: blue, red']);
  // (an Arduino's L is its sketches', not in its row)
  for (const id of Object.keys(LED_COLOURS)) assert.ok(MCU_BOARDS.some((b) => b.id === id && (b.led || /^arduino-/.test(id))), `${id}: a board with a LED of its own`);
  // (red is a lit LED's own fill; the others a rule each)
  const css = fs.readFileSync(new URL('../web/css/circuit-editor.css', import.meta.url), 'utf8');
  const ruled = (c) => c === 'red' || css.includes(`.circ-bd-led.circ-bd-on.circ-bd-${c} {`);
  for (const c of new Set(Object.values(LED_COLOURS).flatMap((x) => Object.values(x)))) assert.ok(ruled(c), c);
  // (the LaunchPads', their table's)
  const draw = (id) => withFakeDom(() => { const g = new FakeEl('g'); drawMcuParts(g, id, { lights: { D1: 1, D2: 1, LED1: 1, LED2: 1 }, ins: {} }); return g.all; })
    .filter((e) => /circ-bd-on/.test(e.attrs.class ?? '')).map((e) => `${e.attrs['data-part']} ${e.attrs.class}`);
  assert.deepEqual([draw('msp-exp430g2et'), draw('msp-exp430fr2433')], [['D1 circ-bd-led circ-bd-green circ-bd-on', 'D2 circ-bd-led circ-bd-red circ-bd-on'], ['LED1 circ-bd-led circ-bd-red circ-bd-on', 'LED2 circ-bd-led circ-bd-green circ-bd-on']]);
});

test('#8366 the processor boards\' own parts drawn on the bench, on their drawings: at rest, and as they show on the bench\'s run', () => {
  const draw = (id, live) => withFakeDom(() => { const g = new FakeEl('g'); drawMcuParts(g, id, live); return g.all; });
  const lit = (els) => els.filter((e) => /circ-bd-on/.test(e.attrs.class ?? '')).map((e) => [e.attrs['data-part'], e.attrs['data-k'] ?? null, Number(e.attrs['fill-opacity']).toFixed(2)]);
  const inputs = (els) => els.filter((e) => e.attrs['data-input'] === 'bd-btn').map((e) => [e.attrs['data-res'], e.all.some((c) => /circ-bd-pressed/.test(c.attrs.class ?? ''))]);
  // (each board's parts on its drawing, apart)
  for (const id of ['microbit-v2', 'msp-exp430g2et', 'msp-exp430fr2433', 'nucleo-f401re']) {
    const a = BOARD_ART[id], q = mcuPlaces(id);
    for (const x of q) assert.ok(x.x - x.w / 2 >= -6 && x.x + x.w / 2 <= a.w + 6 && x.y - x.h / 2 >= 0 && x.y + x.h / 2 <= a.h, `${id} ${x.part}`);
    assert.equal(new Set(q.map((x) => `${x.x},${x.y}`)).size, q.length, `${id}: apart`);
    assert.deepEqual([lit(draw(id, null)), inputs(draw(id, null))], [[], []], `${id} at rest: dark, no input`);
  }
  // (the micro:bit: its display's 25 LEDs row after row, lit at their brightness; A held)
  const mb = draw('microbit-v2', { brightness: [9, 0, 0, 0, 0, 0, 3, ...Array(18).fill(0)], ins: { A0: true } });
  assert.equal(mb.filter((e) => e.attrs['data-part'] === 'display').length, 25);
  assert.deepEqual(lit(mb), [['display', '0', '1.00'], ['display', '6', '0.53']]);
  assert.deepEqual(inputs(mb), [['A', true], ['B', false], ['LOGO', false]]);
  // (its touch logo, #8536: an input, drawn touched while held or while the run says it is)
  const touched = (els) => els.filter((e) => /circ-mb-touched/.test(e.attrs.class ?? '')).length;
  assert.deepEqual([touched(mb), touched(draw('microbit-v2', { brightness: [], ins: { LOGO0: true } })), touched(draw('microbit-v2', { brightness: [], ins: {}, senses: { LOGO: 1 } }))], [0, 1, 1]);
  // (the G2ET: D1 and D3's blue lit; its D3 three LEDs side by side; S1 an input)
  const g2 = draw('msp-exp430g2et', { lights: { D1: 1, 'D3 blue': 0.5 }, ins: {} });
  assert.deepEqual(lit(g2), [['D1', null, '1.00'], ['D3 blue', null, '0.65']]);
  assert.deepEqual(mcuPlaces('msp-exp430g2et').filter((x) => /^D3/.test(x.part)).map((x) => [x.colour, x.x]), [['red', 250], ['green', 256], ['blue', 262]]);
  assert.deepEqual(inputs(g2), [['S1', false]]);
  // (the FR2433: S1 and S2 at its two sides; the Nucleo: B1)
  assert.deepEqual(inputs(draw('msp-exp430fr2433', { lights: {}, ins: { S20: true } })), [['S1', false], ['S2', true]]);
  assert.deepEqual(mcuPlaces('msp-exp430fr2433').filter((x) => x.kind === 'btn').map((x) => x.x), [11, BOARD_ART['msp-exp430fr2433'].w - 11]);
  assert.deepEqual(inputs(draw('nucleo-f401re', { led: 0, ins: {} })), [['B1', false]]);
  // (a board of no more than its LED: none)
  assert.deepEqual(mcuPlaces('arduino-uno'), []);
});
