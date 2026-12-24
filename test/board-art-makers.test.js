// The processor boards' own parts drawn where their makers' photos and drawings have them (#9766, #9767, #9768, #9769, #9775,
// #5636): their order along and across the board, written here from the makers' documents, against the points Show inside
// wires (core/board-chip-mcu.js) and the drawings (web/js/emulator-*.js), which must agree with each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';
import { mcuBoard, mcuType } from '../core/bench-doc.js';
import { BOARDS } from '../core/boards.js';

const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const { picoArt } = await import('../web/js/emulator-pico.js');
const { stm32Art } = await import('../web/js/emulator-stm32.js');
const { esp32BoardArt } = await import('../web/js/emulator-esp32.js');
const { msp430Art } = await import('../web/js/emulator-msp430.js');
const { microbitArt } = await import('../web/js/emulator-microbit-art.js');
const { explorerArt } = await import('../web/js/emulator-explorer.js');
const { boardArtLoaded, boardDrawing } = await import('../web/js/circuit-draw-board.js');
// the processor boards' drawings loaded on first use (web/js/circuit-draw-board.js's MCU_LAZY, #10446): each its module and its art
const ON_FIRST_USE = {
  picdem2plus: ['circuit-draw-picdem', 'picdemArt'],
  picdem4: ['circuit-draw-picdem4', 'picdemArt'],
  'xiao-esp32c3': ['emulator-xiao', 'xiaoArt'],
  'xiao-esp32s3': ['emulator-xiao', 'xiaoArt'],
  'd1-mini': ['emulator-d1mini', 'd1MiniArt'],
  'nodemcu-v1': ['emulator-nodemcu', 'nodeMcuArt'],
  'nano-33-ble': ['emulator-nano33', 'nano33Art'],
  blackpill: ['emulator-blackpill', 'blackPillArt'],
  'esp32c3-supermini': ['emulator-supermini', 'superMiniArt'],
  'nano-esp32': ['emulator-nano-esp32', 'nanoEsp32Art'],
};

// a part's place in the board's length and width, 0 to 1 (x from the left, y from the top)
const at = (id, name) => { const p = MCU_CHIP[id].points[name], a = BOARD_ART[id]; return [p.x / a.w, p.y / a.h]; };
const mid = (id) => { const c = MCU_CHIP[id].chip, a = BOARD_ART[id]; return [(c.x + c.w / 2) / a.w, (c.y + c.h / 2) / a.h]; };
const near = (got, want, what, by = 0.08) => assert.ok(got.every((g, i) => Math.abs(g - want[i]) < by), `${what}: ${got.map((g) => g.toFixed(2))}, not ${want}`);
// the point is on the edge of a part of the drawing (a rect with an edge through it)
const drawn = (art, [x, y]) => [...art.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/g)].map((m) => m.slice(1).map(Number))
  .some(([a, b, w, h]) => w < 120 && x >= a - 1.5 && x <= a + w + 1.5 && y >= b - 1.5 && y <= b + h + 1.5);

test('#9766 the Picos: Raspberry Pi\'s photos (pico-1s.png, pico-2s.png), the USB on the left', () => {
  for (const id of ['pico', 'pico2', 'pico-w', 'pico2-w']) {
    const w = id.endsWith('-w'), { l, art, W, H } = picoArt(id);
    near([l.x / W, l.y / H], [0.09, 0.74], `${id} LED`);   // (by the pins 1 and 2, a W's too)
    near(at(id, 'BOOTSEL'), [0.23, 0.6], `${id} BOOTSEL`);
    near(at(id, 'FLASH CLK'), [w ? 0.34 : 0.41, 0.64], `${id} flash`);
    near(mid(id), [w ? 0.46 : 0.51, 0.5], `${id} chip`);
    near(at(id, 'XTAL1'), [w ? 0.57 : 0.65, 0.61], `${id} crystal`);
    if (w) near(at(id, 'WL_ON'), [0.63, 0.35], `${id} module`);
    else near(at(id, 'SMPS PS'), [0.24, 0.45], `${id} regulator`);
    assert.ok(at(id, 'SWCLK')[1] > at(id, 'SWDIO')[1], `${id}: SWCLK on the pins 1–20's side`);
    for (const n of ['XTAL1', 'BOOTSEL', 'FLASH CS', ...(w ? ['WL_ON'] : ['LED', 'SMPS PS'])]) { const p = MCU_CHIP[id].points[n]; assert.ok(drawn(art, [p.x, p.y]), `${id} ${n}: on its part's drawing`); }
  }
});

test('#9767 the ESP32 DevKits: Espressif\'s annotated photos and pin layouts, the antenna on the left', () => {
  // (EN on J2's side, 3V3's, the bottom; BOOT on J3's)
  near(at('esp32-devkitc', 'EN button'), [0.88, 0.77], 'EN'); near(at('esp32-devkitc', 'BOOT button'), [0.88, 0.21], 'BOOT');
  const c = esp32BoardArt('esp32-devkitc');
  near([c.on.x / c.W, c.on.y / c.H], [0.74, 0.78], 'power LED');
  assert.ok(at('esp32-devkitc', 'LDO')[0] < at('esp32-devkitc', 'CP2102 RX')[0], 'the regulator between the module and the CP2102');
  near(at('esp32-c3-devkitm', 'RGB'), [0.47, 0.23], 'C3 RGB'); near(at('esp32-c3-devkitm', 'LDO'), [0.46, 0.53], 'C3 regulator');
  near(at('esp32-s3-devkitc', 'RGB'), [0.57, 0.71], 'S3 RGB'); near(at('esp32-s3-devkitc', 'LDO'), [0.42, 0.52], 'S3 regulator');
  const s = esp32BoardArt('esp32-s3-devkitc'), m = esp32BoardArt('esp32-c3-devkitm');
  near([s.on.x / s.W, s.on.y / s.H], [0.49, 0.26], 'S3 power LED'); near([m.on.x / m.W, m.on.y / m.H], [0.78, 0.8], 'C3 power LED');
  // (the antenna past the PCB's end, the board's pin 1 past it: about 6 mm on the WROOM's, 0.24 inch, 57 pixels)
  for (const id of ['esp32-devkitc', 'esp32-s3-devkitc']) {
    const pcb = Number(/^<rect x="([\d.]+)"/.exec(esp32BoardArt(id).art)[1]);
    assert.ok(pcb > 45 && pcb < 70 && BOARD_ART[id].pin1[0] > pcb, `${id}: ${pcb}`);
  }
  for (const id of ['esp32-devkitc', 'esp32-c3-devkitm', 'esp32-s3-devkitc']) for (const [n, p] of Object.entries(MCU_CHIP[id].points)) assert.ok(drawn(esp32BoardArt(id).art, [p.x, p.y]), `${id} ${n}: on its part's drawing`);
});

test('#9768 the Arduinos: Arduino\'s pinout diagram of the Nano, its drawing of the Uno', () => {
  const n = arduinoArt(mcuBoard('arduino-nano'));
  // (from its USB, on the right: the chip, the reset button, the LEDs; L by the analog pins, then the power LED)
  near(mid('arduino-nano'), [0.63, 0.49], 'Nano chip'); near(at('arduino-nano', 'RST button'), [0.45, 0.5], 'Nano reset');
  near([n.l.x / n.W, n.l.y / n.H], [0.33, 0.25], 'Nano L'); near([n.on.x / n.W, n.on.y / n.H], [0.33, 0.42], 'Nano ON');
  const u = arduinoArt(mcuBoard('arduino-uno')), jack = /<rect x="0" y="([\d.]+)" width="82" height="([\d.]+)"/.exec(u.art);
  near([Number(jack[1]) / u.H, (Number(jack[1]) + Number(jack[2])) / u.H], [0.77, 0.94], 'Uno jack', 0.03);
});

test('#9769 the Nucleo-F401RE: ST\'s UM1724, figures 1 and 3', () => {
  const id = 'nucleo-f401re', a = stm32Art(id);
  near(at(id, 'B1'), [0.38, 0.39], 'B1'); near(at(id, 'B2'), [0.63, 0.39], 'B2'); near(at(id, 'LD2'), [0.64, 0.52], 'LD2');
  near(mid(id), [0.47, 0.72], 'its microcontroller'); near(at(id, 'X2 IN'), [0.33, 0.89], 'X2');
  near([a.on.x / a.W, a.on.y / a.H], [0.33, 0.51], 'LD3');
  assert.ok(Math.abs(a.b1.x - MCU_CHIP[id].points.B1.x) < 1 && a.l.x === MCU_CHIP[id].points.LD2.x, 'the live B1 and LD2 where Show inside wires them');
  for (const [n, p] of Object.entries(MCU_CHIP[id].points)) assert.ok(drawn(a.art, [p.x, p.y]), `${n}: on its part's drawing`);
});

test('#9775 the Blue Pill: two photos that agree (stm32-base.org\'s top view, the Zephyr Project\'s pinout diagram), the USB on the left', () => {
  const id = 'bluepill', a = stm32Art(id);
  near(at(id, 'BOOT0 jumper'), [0.26, 0.33], 'BOOT0'); near(at(id, 'RESET button'), [0.3, 0.62], 'reset'); near(mid(id), [0.51, 0.5], 'its microcontroller');
  near(at(id, 'XTAL IN'), [0.64, 0.5], 'its crystal'); near([a.l.x / a.W, a.l.y / a.H], [0.85, 0.68], 'its PC13 LED'); near([a.on.x / a.W, a.on.y / a.H], [0.85, 0.35], 'its power LED');
  // (the SWD header from the top: GND, CLK, IO, 3.3)
  assert.ok(at(id, 'BOOT1 jumper')[1] > at(id, 'BOOT0 jumper')[1] && at(id, 'SWD IO')[1] > at(id, 'SWD CLK')[1]);
  for (const [n, p] of Object.entries(MCU_CHIP[id].points)) assert.ok(drawn(a.art, [p.x, p.y]), `${n}: on its part's drawing`);
});

test('#10296 the Arduino Uno\'s headers: Arduino\'s full pinout of it (A000066-full-pinout.pdf, drawn to scale), inches from its USB\'s edge', () => {
  const a = BOARD_ART['arduino-uno'], part = BOARD_PARTS.find((d) => d.type === 'arduino-uno');
  const inch = (name) => (a.pin1[0] + part.pins.find((p) => p.name === name).dx * a.pitch) / 180;
  for (const [name, x] of [['SCL', 0.74], ['D13', 1.14], ['D8', 1.64]]) assert.ok(Math.abs(inch(name) - x) < 0.005, `${name}: ${inch(name)}, not ${x}`);
  // (after the gap of 0.16 inch, the grid's 0.2: at most 0.04 inch to the right)
  for (const [name, x] of [['D7', 1.8], ['D0', 2.5], ['IOREF', 1.2], ['VIN', 1.8], ['A0', 2], ['A5', 2.5]]) assert.ok(inch(name) - x > -0.005 && inch(name) - x < 0.045, `${name}: ${inch(name)}, not ${x}`);
  // (its LED L, by D13, where Show inside wires it)
  assert.ok(Math.abs(arduinoArt(mcuBoard('arduino-uno')).l.x - MCU_CHIP['arduino-uno'].points.L.x) < 0.01);
});

// a rect's or a path's corners (its curves' ends), and whether a point is inside them
const corners = (tag) => {
  const n = (k) => Number(new RegExp(` ${k}="([-\\d.]+)"`).exec(tag)?.[1] ?? 0);
  if (tag.startsWith('<rect')) { const [x, y, w, h] = ['x', 'y', 'width', 'height'].map(n); return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; }
  const out = []; let x = 0, y = 0;
  for (const [, c, args] of / d="([^"]+)"/.exec(tag)[1].matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const v = (args.match(/-?[\d.]+/g) ?? []).map(Number);
    if (c === 'Z') continue;
    assert.ok('MLHVQA'.includes(c), `a path's ${c}`);
    if (c === 'H') [x] = v; else if (c === 'V') [y] = v; else [x, y] = v.slice(-2);
    out.push([x, y]);
  }
  return out;
};
const inside = (p, x, y) => p.reduce((r, [x1, y1], i) => { const [x0, y0] = p.at(i - 1); return (y1 > y) !== (y0 > y) && x < ((x0 - x1) * (y - y1)) / (y0 - y1) + x1 ? !r : r; }, false);

test('#10296 no pin of a board is off its drawing\'s PCB, on every board drawn', async () => {
  const off = [], seen = new Set();
  for (const d of BOARD_PARTS) {
    const id = d.art ?? d.board, a = BOARD_ART[id], b = mcuBoard(d.board), fpga = await boardDrawing(id);
    const own = ON_FIRST_USE[id], drawn = own && (await import(`../web/js/${own[0]}.js`))[own[1]](id);
    const art = own ? drawn.art ?? drawn : fpga ? fpga[0](BOARDS.find((q) => q.id === d.board)) : id === 'explorer-1632' ? explorerArt() : id === 'microbit-v2' ? microbitArt({ breakout: true }).art
      : (b.arch === 'esp32' ? esp32BoardArt(id) : b.arch === 'msp430' ? msp430Art(id) : mcuType(b) === 'rp2040' ? picoArt(id) : b.arch === 'avr' ? arduinoArt(b) : stm32Art(id)).art;
    // (its PCB: what is filled with its pattern, both boards of the iCEBreaker's; else its first shape; the Atlys's VmodBB beside it and
    // the micro:bit's breakout too)
    const shapes = [...art.matchAll(/<(?:rect|path) [^>]*>/g)].map((m) => m[0]), named = shapes.filter((s) => /fill="url\(#\w*pcb\)/.test(s));
    // (a drawing in units of its own, the PICDEM 2 Plus's: its points on the board's)
    const [, u, tx, ty] = (/^<g transform="scale\(([\d.]+)\) translate\((-?[\d.]+) (-?[\d.]+)\)">/.exec(art) ?? [0, 1, 0, 0]).map(Number), px = ([x, y]) => [(x + tx) * u, (y + ty) * u];
    const pcb = [...(named.length ? named : shapes.slice(0, 1)), ...shapes.filter((s) => (id === 'atlys' && s.includes('width="218" height="310"')) || s.includes('--mb-breakout'))].map(corners).map((q) => q.map(px));
    for (const p of d.pins) { const x = a.pin1[0] + p.dx * a.pitch, y = a.pin1[1] + p.dy * a.pitch; if (!pcb.some((q) => inside(q, x, y))) off.push(`${d.type} ${p.name}`); }
    seen.add(id);
  }
  assert.deepEqual(off, []);
  assert.deepEqual(Object.keys(BOARD_ART).filter((id) => !seen.has(id)), [], 'every drawing seen');
});

test('#10123 the processor boards the bench draws on first use are those of the table above, each with its row in the bench\'s own', () => {
  const own = BOARD_PARTS.filter((d) => !BOARDS.some((b) => b.id === d.board) && !boardArtLoaded(d)).map((d) => d.art ?? d.board);
  assert.deepEqual([...new Set(own)].sort(), Object.keys(ON_FIRST_USE).sort());
});

test('#10440 the Arty A7: GND and VCC written under its Pmods\' pins 5 and 6, as its manual\'s photo has them', async () => {
  const { resolveBoard } = await import('../core/devices.js');
  const [art] = await boardDrawing('arty-a7'), a = BOARD_ART['arty-a7'], svg = art(resolveBoard('arty-a7'));
  const xs = (name) => [...svg.matchAll(new RegExp(`<text x="([\\d.]+)" y="128"[^>]*>${name}<`, 'g'))].map((m) => Math.round((+m[1] - a.pin1[0]) / a.pitch * 100) / 100);
  const pin = (n) => BOARD_PARTS.find((d) => d.board === 'arty-a7').pins.filter((p) => p.no === n).map((p) => p.dx);
  assert.deepEqual([xs('GND'), xs('VCC')], [pin(5), pin(6)]);
  assert.equal(xs('GND').length, 4);
});
