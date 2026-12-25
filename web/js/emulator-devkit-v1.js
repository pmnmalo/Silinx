// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ESP32 DevKit V1 (#10123) drawn as it is (#5636), seen from above, its antenna on the left and its micro-USB socket on the
// right, as the DevKitC: its parts from DOIT's schematic, their places and the board's size (51.3 x 28.1 mm) measured on a
// photograph of one, by its pins' 0.1 inch. Its black PCB, its ESP32-WROOM-32 module, its row of resistors with its red power
// LED (`on`) at one end and its blue one (GPIO2's, `l`) at the other, its tantalum, its transistors, its regulator, its
// CP2102, its EN and BOOT buttons, its four holes, its two rows of 15 pins with their names. Its pins are where the circuit's part
// has them (core/circuit-boards.js: BOARD_ART). Loaded when one is first drawn (web/js/circuit-draw-board.js).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS, DEVKIT_V1_SILK } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB_W = 484, INK = '#3a3d40', CAPACITOR = '#b08a5a', TANTALUM = '#3f7fae';
const box = ([x, y, w, h], fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const framed = ([x, y, w, h]) => `<rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" fill="none" stroke="${C.silk}"/>`;
// its small parts, [x, y, w, h] (pixels, 0.1 inch 24): the resistors between its two LEDs, by the module and by the socket; its capacitors
const RESISTORS = [[267, 156, 27, 9], [267, 141, 27, 9], [267, 127, 27, 9], [267, 112, 27, 9], [267, 97, 27, 9], [266, 45, 10, 28], [285, 45, 11, 28],
  [305, 149, 28, 9], [305, 45, 28, 9], [408, 189, 10, 28], [408, 157, 10, 28], [408, 78, 10, 28], [408, 44, 10, 28]];
const CAPACITORS = [[266, 186, 10, 30], [285, 186, 11, 30], [408, 122, 10, 28]];

// a small part: its two metal ends, its body between them, along its longer side
function chip([x, y, w, h], fill) {
  const body = w > h ? [x + 6, y, w - 12, h] : [x, y + 6, w, h - 12];
  return box([x, y, w, h], C.metal) + box(body, fill);
}

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place, on its power LED's }. */
export function devkitV1Art(id = 'esp32-devkit-v1') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  const pins = part.pins.map((q) => {
    const { x, y } = xy(q);
    return `<circle cx="${x}" cy="${y}" r="8" fill="${C.metal}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/>`
      + svgText(x, q.dy < 0 ? y + 19 : y - 12, DEVKIT_V1_SILK[q.name] ?? q.name.replace(/^GPIO/, 'D'), { size: 8, fill: C.silk });
  }).join('');
  const holes = [[25, 24], [25, H - 24], [464, 24], [464, H - 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13.6" fill="#fff" stroke="${C.edge}"/>`).join('');
  // (the module within the board: its antenna's trace at the board's end, its pads along three sides, its shield)
  const module = box([2, 48, 243, 172], C.module, 2)
    + Array.from({ length: 14 }, (_, i) => 70 + i * 12).map((x) => box([x, 48, 8, 8], C.gold) + box([x, 212, 8, 8], C.gold)).join('')
    + Array.from({ length: 10 }, (_, i) => box([237, 75 + i * 12, 14, 8], C.metal)).join('')
    + `<path d="M8 205V165H48V143H8V121H48V99H8V77H54" fill="none" stroke="${C.metalEdge}" stroke-width="4"/>`
    + `<rect x="64" y="55" width="173" height="153" rx="3" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/>`
    + svgText(150, 120, 'ESP-WROOM-32', { size: 15, fill: INK }) + svgText(150, 142, 'WiFi', { size: 11, fill: INK, weight: 'normal' });
  const tantalum = box([312, 171, 19, 38], TANTALUM) + box([312, 199, 19, 5], C.silk) + framed([312, 171, 19, 38]);
  const transistor = (y) => box([311, y, 13, 17], C.black) + [[304, y + 6], [324, y + 1], [324, y + 11]].map(([x, t]) => box([x, t, 7, 5], C.metal)).join('');
  const regulator = box([352, 192, 33, 25], C.metal) + [340, 363, 384].map((x) => box([x, 139, 14, 26], C.metal)).join('') + ic(340, 163, 62, 31, ['AMS1117', '3.3'], 7);
  const usbChip = `<rect x="344" y="47" width="55" height="58" fill="${C.metalEdge}"/>` + ic(347, 50, 49, 52, ['CP2102'], 7);
  const button = (y) => box([437, y, 39, 28], C.metal, 2) + box([443, y + 2, 27, 24], C.black, 2) + `<circle cx="456.5" cy="${y + 14}" r="7" fill="${INK}"/>`;
  const usb = `<rect x="432" y="95" width="${W - 433}" height="75" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/><path d="M455 108h16M455 157h16" stroke="${C.metalEdge}" stroke-width="5"/>`;
  // (its LEDs, each in its frame at an end of the row)
  const l = { x: 281, y: 87 }, on = { x: 281, y: 174 };
  const led = (p) => box([p.x - 14, p.y - 4.5, 28, 9], C.metal) + framed([p.x - 14, p.y - 4.5, 28, 9]);
  const art = `<rect x="1" y="1" width="${PCB_W - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + holes + module + pins
    + RESISTORS.map((r) => chip(r, C.black)).join('') + CAPACITORS.map((r) => chip(r, CAPACITOR)).join('') + tantalum + transistor(121) + transistor(63) + regulator + usbChip
    + usb + button(197) + button(42) + svgText(456, 188, 'EN', { size: 9, fill: C.silk }) + svgText(456, 84, 'BOOT', { size: 9, fill: C.silk }) + led(l) + led(on);
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l, on, colour: 'blue' };
}
