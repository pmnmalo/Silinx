// The processor boards' own parts drawn where their makers' photos and drawings have them (#9766, #9767, #9768, #9769, #9775,
// #5636), the Nexys2's and the Basys2's (#10498, #10499), and Xilinx's Starter Kits' (#10530, #10535, #10536), and Numato's Mimas V2 (#10538): their order along and across the board, written here from the makers' documents, against the points Show inside
// wires (core/board-chip-mcu.js) and the drawings (web/js/emulator-*.js), which must agree with each other.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import './ui/core-hooks.js';
import { MCU_CHIP } from '../core/board-chip-mcu.js';
import { BOARD_ART, BOARD_PARTS } from '../core/circuit-boards.js';
import { mcuBoard, mcuType } from '../core/bench-doc.js';
import { BOARDS } from '../core/boards.js';
import { S3_CHIPS } from '../core/board-chip-s3.js';
import { resolveBoard } from '../core/devices.js';

const { arduinoArt } = await import('../web/js/emulator-arduino.js');
const { picoArt } = await import('../web/js/emulator-pico.js');
const { stm32Art } = await import('../web/js/emulator-stm32.js');
const { esp32BoardArt } = await import('../web/js/emulator-esp32.js');
const { msp430Art } = await import('../web/js/emulator-msp430.js');
const { microbitArt } = await import('../web/js/emulator-microbit-art.js');
const { explorerArt } = await import('../web/js/emulator-explorer.js');
const { EXPLORERS } = await import('../core/explorer-boards.js');
const { boardArtLoaded, boardDrawing } = await import('../web/js/circuit-draw-board.js');
// the processor boards' drawings loaded on first use (web/js/circuit-draw-board.js's MCU_LAZY, #10446): each its module and its art
const ON_FIRST_USE = {
  picdem2plus: ['circuit-draw-picdem', 'picdemArt'],
  picdem4: ['circuit-draw-picdem4', 'picdemArt'],
  'esp32-devkit-v1': ['emulator-devkit-v1', 'devkitV1Art'],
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
    const art = own ? drawn.art ?? drawn : fpga ? fpga[0](BOARDS.find((q) => q.id === d.board)) : id === 'explorer-1632' ? explorerArt(EXPLORERS[id].mark) : id === 'microbit-v2' ? microbitArt({ breakout: true }).art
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

// a drawing's rectangle by its size, its middle; a text's place
const part = (art, w, h) => { const m = new RegExp(`<rect x="([\\d.]+)" y="([\\d.]+)" width="${w}" height="${h}"`).exec(art); return m && [Number(m[1]) + w / 2, Number(m[2]) + h / 2]; };
const said = (art, t) => { const m = new RegExp(`<text x="([\\d.]+)" y="([\\d.]+)"[^>]*>${t.replace(/[()]/g, '\\$&')}<`).exec(art); return m && [Number(m[1]), Number(m[2])]; };

test('#10498 the Nexys2: its parts where its layout has them (Digilent\'s schematic, rev. C.0, the last page), in inches from JA\'s pin 7', async () => {
  const { nexys2Art, nexys2Places } = await import('../web/js/emulator-nexys2.js');
  const b = resolveBoard('nexys2'), art = nexys2Art(b), a = BOARD_ART.nexys2, places = nexys2Places(b);
  const inch = ([x, y]) => [(x - a.pin1[0]) / a.pitch / 10, (y - a.pin1[1]) / a.pitch / 10];
  const c = S3_CHIPS.nexys2.chip, placed = (kind, i, h) => { const p = places.filter((q) => q.kind === kind)[i]; return [p.x, p.y + (p.h ?? h) / 2]; };
  for (const [what, got, want] of [
    ['the FPGA', [c.x + c.w / 2, c.y + c.h / 2], [1.35, 2.08]], ['the flash, IC14', part(art, 104.5, 87), [1.35, 0.79]],
    ['the Platform Flash', part(art, 27.5, 41), [2.81, 0.95]], ['the 50 MHz oscillator', part(art, 44, 45), [2.53, 2.08]],
    ['the socket IC12', part(art, 61.5, 61.5), [0.13, 2.08]], ['RESET', part(art, 36, 36), [3.54, 0.27]],
    ['the USB controller', part(art, 53, 53), [-0.04, 3.17]], ['the PS/2 connector', part(art, 75, 77), [-0.8, 3.81]], ['the USB connector', part(art, 60, 65), [-0.85, 3.2]],
    ['BTN3', placed('btn', 0), [2.02, 4.21]], ['BTN0', placed('btn', 3), [3.04, 4.21]], ['SW7', placed('sw', 0), [-0.33, 4.15]], ['SW0', placed('sw', 7), [1.63, 4.15]],
    ['LD0', placed('led', 7), [1.63, 3.69]], ['the display', part(art, 202, 66), [2.55, 3.7]],
  ]) near(inch(got), want, what, 0.05);
  assert.deepEqual([c.w, c.h].map((n) => Math.round(n / a.pitch / 10 * 25.4)), [19, 19], 'the FPGA, a 19 mm FG320');
  // (its RAM, IC13, is on the back: not drawn)
  assert.deepEqual([!!said(art, 'FLASH'), !!said(art, 'RAM')], [true, false]);
  // the socket's name, the board's (IC7 is a regulator's in the manual's table 1), in the drawing and in the description
  assert.deepEqual([/IC7/.test(art), !!said(art, '(U9) IC12'), b.resources.find((r) => r.name === 'clk1').label], [false, true, 'Clock socket IC12 (GCLK1)']);
  // Show inside's points on their parts
  for (const n of ['clk 0', 'clk1 0', 'vga_red 0', 'vga_vsync 0', 'rs232_rx 0', 'rs232_tx 0', 'ps2_clk 0', 'ps2_data 0']) { const p = S3_CHIPS.nexys2.points[n]; assert.ok(drawn(art, [p.x, p.y]), `${n}: on its part's drawing`); }
});

test('#10499 the Basys2: JP4\'s and the IC6 socket\'s holes 0.1 inch apart, the socket\'s rows 0.3 inch (its reference manual, figure 5)', async () => {
  const { basys2Art } = await import('../web/js/emulator-basys2.js');
  const art = basys2Art(resolveBoard('basys2')), { pitch } = BOARD_ART.basys2;
  const holes = [...art.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="3" fill="#c9a94a"/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const jp4 = holes.filter(([x, y]) => y === 122 && x > 390), ic6 = holes.filter(([x]) => x > 600);
  const steps = (l) => l.slice(1).map(([x], i) => Math.round((x - l[i][0]) / pitch * 10) / 10);
  assert.deepEqual([steps(jp4), steps(ic6.slice(0, 4)), steps(ic6.slice(4)), Math.round((ic6[4][1] - ic6[0][1]) / pitch * 10) / 10], [[1, 1], [1, 1, 1], [1, 1, 1], 3]);
  for (const n of ['mclk 0', 'uclk 0']) { const p = S3_CHIPS.basys2.points[n]; assert.ok(drawn(art, [p.x, p.y]), `${n}: on its part's drawing`); }
});

// a chip of a drawing by its marking's first line: its middle, in the board's width and height
const chipAt = (art, name, W, H) => {
  const m = new RegExp(`<rect x="([\\d.]+)" y="([\\d.]+)" width="([\\d.]+)" height="([\\d.]+)" rx="2" fill="#141414" stroke="#2c2c2c"/><text [^>]*>${name}<`).exec(art);
  return m && [(Number(m[1]) + m[3] / 2) / W, (Number(m[2]) + m[4] / 2) / H];
};
// the gold pins drawn within a header's body, its middle and its number of columns and rows given by them
const grid = (art, x0, y0, x1, y1) => {
  const pins = [...art.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="[\d.]+" height="[\d.]+" fill="#c9a94a"/g)].map((m) => [Number(m[1]), Number(m[2])]).filter(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1);
  return [new Set(pins.map(([x]) => x.toFixed(1))).size, new Set(pins.map(([, y]) => y.toFixed(1))).size, pins.length];
};

test('#10530 the Spartan-3 Starter Board: J8 is the mode header, three columns of two pins (UG130, table 9-1, figure 10-2)', async () => {
  const { s3StarterArt } = await import('../web/js/emulator-s3-starter.js');
  const art = s3StarterArt(resolveBoard('s3-starter'));
  const [x, y] = said(art, 'J8'), [mx, my] = said(art, 'M0 M1 M2');
  assert.ok(y > 98 && y < my && x > mx, 'J8 beside the mode header, over its names\' line');
  assert.deepEqual([...art.matchAll(/<rect x="330" y="(\d+)" width="(\d+)" height="(\d+)" fill="#141414"/g)].map((m) => m.slice(1).map(Number)), [[62, 24, 14], [98, 34, 24]]);
});

test('#10535 the Spartan-3E Starter Kit: its Ethernet PHY, flashes and DONE LED where the board has them (UG230, figures 2-3, 4-1, 4-2, 14-1)', async () => {
  const { s3eArt } = await import('../web/js/emulator-s3e.js');
  const art = s3eArt(resolveBoard('s3e-starter')), at = (n) => chipAt(art, n, 860, 736);
  for (const [n, want] of [['ETH', [0.22, 0.51]], ['SPI', [0.30, 0.24]], ['XCF04S', [0.68, 0.31]], ['XC2C64A', [0.75, 0.24]], ['IC4', [0.10, 0.75]]]) near(at(n), want, n, 0.03);
  const done = said(art, 'DONE'), [cx] = at('XC2C64A'), [px, py] = at('XCF04S');
  assert.ok(done[0] / 860 < cx && Math.abs(done[0] / 860 - px) < 0.03 && done[1] / 736 < py, 'DONE left of the CPLD, over the Platform Flash');
});

test('#10536 the Spartan-3A Starter Kit: its headers\' pins, converters, flashes and status LEDs as its guide shows them (UG334)', async () => {
  const { s3aArt } = await import('../web/js/emulator-s3a.js');
  const art = s3aArt(resolveBoard('s3a-starter')), at = (n) => chipAt(art, n, 820, 890);
  // J2 and J15: 2 x 17 (tables 15-2, 15-3); J21 and J22: six pins (figures 9-1, 10-1)
  assert.deepEqual([grid(art, 366, 190, 595, 220), grid(art, 364, 660, 590, 688), grid(art, 9, 400, 22, 482), grid(art, 34, 400, 47, 482)], [[17, 2, 34], [17, 2, 34], [1, 6, 6], [1, 6, 6]]);
  // the chips (figures 4-1, 9-1, 10-1): the converters under the Ethernet connector, the NOR flash on the right, the SPI
  // flashes over J2, the Platform Flash by the power supplies
  for (const [n, want] of [['ADC', [0.14, 0.47]], ['DAC', [0.12, 0.54]], ['AMP', [0.19, 0.53]], ['NOR', [0.87, 0.65]], ['SPI', [0.43, 0.14]], ['XCF04S', [0.31, 0.18]]]) near(at(n), want, n, 0.03);
  assert.equal([...art.matchAll(/>SPI</g)].length, 2, 'the two SPI flashes');
  // the status LEDs (figure 2-14): INIT, DONE, AWAKE left to right, in a row under PROG_B
  const [prog, ...leds] = ['PROG_B', 'INIT', 'DONE', 'AWAKE'].map((t) => said(art, t));
  assert.ok(leds[0][0] < leds[1][0] && leds[1][0] < leds[2][0] && leds.every(([, y]) => y === leds[0][1] && y > prog[1]), 'in a row under PROG_B');
  // the mode header's rows (figure 1-2), and the name on the board (figure 15-1; the FPGA's marking apart)
  const m = ['M0', 'M1', 'M2', 'J26'].map((t) => said(art, t)[1]);
  assert.deepEqual([m, m.toSorted((a, b) => a - b), !!said(art, 'SPARTAN-3')], [m, m, true]);
});

test('#10538 the Mimas V2: 120 x 73 mm, its headers\' pins, names and FW UP as Numato\'s figure of its dimensions has them', async () => {
  const { mimasV2Art } = await import('../web/js/emulator-mimas-v2.js');
  const { boardIoPoints } = await import('../core/board-io-table.js');
  const { w, h, pitch } = BOARD_ART['mimas-v2'], art = mimasV2Art(resolveBoard('mimas-v2')), io = boardIoPoints('mimas-v2');
  assert.ok(Math.abs(w / h - 120 / 73) < 0.005 && Math.abs(pitch - (2.54 * w) / 120) < 0.01, `${w} x ${h}, ${pitch}`);
  // its mounting holes 112 x 65 mm apart, 4 mm from the edges
  const holes = [...art.matchAll(/<circle cx="(\d+)" cy="(\d+)" r="10"/g)].map((m) => [m[1] / 7.5, m[2] / 7.5].map((v) => Math.round(v)));
  assert.deepEqual(holes, [[4, 4], [116, 4], [4, 69], [116, 69]]);
  // P6..P9: the first pin 9.58 mm from the holes' column, 2.54 mm apart, 7.99 mm between two headers; two rows of six
  const pins = [...art.matchAll(/<rect class="mv2-hpin" x="([\d.]+)" y="(\d+)" width="7"/g)].map((m) => [Number(m[1]) + 3.5, Number(m[2])]);
  assert.equal(pins.length, 48);
  const names = [...art.matchAll(/<text x="([\d.]+)" y="[\d.]+"[^>]*rotate\(-90[^>]*>(3V3|GND)</g)].map((m) => [Number(m[1]), m[2]]);
  for (let n = 0; n < 4; n++) {
    const x0 = (4 + 9.58 + n * (5 * 2.54 + 7.99)) * 7.5, cols = pins.slice(n * 12, n * 12 + 6).map(([x]) => x);
    cols.forEach((x, i) => assert.ok(Math.abs(x - (x0 + i * 19.05)) < 2, `P${6 + n} column ${i}: ${x}`));
    // 3V3 (pins 11, 12) and GND (9, 10) over the two left columns; the I/O 0..7 on pins 1..8: 1 at the upper right, 2 under it
    const own = names.slice(n * 2, n * 2 + 2);
    assert.deepEqual(own.map(([, t]) => t), ['3V3', 'GND']);
    own.forEach(([x], i) => assert.ok(Math.abs(x - cols[i]) < 5, `P${6 + n} ${own[i][1]}`));
    for (let k = 0; k < 8; k++) {
      const [x, y] = io[`io_p${6 + n} ${k}`];
      assert.ok(Math.abs(x - cols[5 - (k >> 1)]) < 1 && (y > 470) === !!(k & 1), `P${6 + n} pin ${k + 1}: ${x}, ${y}`);
    }
  }
  // P3, FW UP: two pins under the ICSP header's first two
  assert.deepEqual([...art.matchAll(/<rect class="mv2-p3" x="([\d.]+)"/g)].map((m) => Number(m[1])), [107, 126.05]);
  assert.ok(said(art, 'P2')[1] < said(art, 'P3')[1] && said(art, 'P3')[0] < said(art, 'FW UP')[0]);
});
