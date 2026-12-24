// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Black Pill (#10122) drawn as it is (#5636), seen from above, its USB-C socket on the left, from its maker's board
// shape and schematic (WeAct Studio's MiniSTM32F4x1 V3.1, github.com/WeActStudio/WeActStudio.MiniSTM32F4x1): its black PCB,
// 52.81 x 20.78 mm, its two rows of 20 pins with their silkscreen names (5V G 3V3 B10… C13 VB along the top, B12… B9 5V G 3V3
// along the bottom), its NRST, BOOT0 and KEY buttons, its STM32F411CEU6 turned by 45°, its 25 MHz and 32.768 kHz crystals,
// its blue LED C13 (`l`) and its red power LED PWR, its regulator, its SWD header (GND, SCK, DIO, 3V3). Its pins are where
// the circuit's part has them (core/circuit-boards.js: BOARD_ART). Loaded when one is first drawn
// (web/js/circuit-draw-board.js); its KEY, live on the bench's run, web/js/circuit-draw-mcu.js's.
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB = '#17150f', EDGE = '#000', BLUE = '#1f6fc4', RED = '#e04a3a', CAPACITOR = '#8d7a62', CAP = '#c9bfa5', CHIP = '#3a3a3a';
const SILK = { GND: 'G', NRST: 'R', VBAT: 'VB', '3V3': '3V3', '5V': '5V' };
const silkOf = (name) => SILK[name] ?? name.replace(/^P/, '');
// its small parts' places, [x, y, w, h] (pixels, 0.1 inch 24), as in WeAct's picture
const PARTS = [[86, 96, 15, 7], [86, 86, 15, 7], [108, 104, 7, 14], [172, 76, 7, 14], [181, 76, 7, 14], [172, 94, 14, 6], [172, 103, 14, 6], [314, 56, 6, 14],
  [314, 74, 6, 14], [318, 98, 6, 14], [318, 114, 6, 14], [366, 68, 6, 14], [362, 88, 13, 6], [410, 45, 6, 14], [410, 138, 6, 14]];
const box = ([x, y, w, h], fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place (C13), on its power LED's }. */
export function blackPillArt(id = 'blackpill') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  // (a pad: gold, round, pin 1's square; its name by the board's edge)
  const pad = (x, y, square) => (square ? box([x - 8.5, y - 8.5, 17, 17], C.gold) : `<circle cx="${x}" cy="${y}" r="8.5" fill="${C.gold}"/>`) + `<circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/>`;
  const pads = part.pins.map((q) => {
    const { x, y } = xy(q);
    return pad(x, y, q.no === 1) + svgText(x, q.dy < 0 ? 13 : H - 7, silkOf(q.name), { size: 8, fill: C.silk });
  }).join('');
  const lines = [38.5, 158.5].map((y) => `<path d="M0 ${y}H480" stroke="${C.silk}" stroke-width="2"/>`).join('');
  const usb = box([68, 64, 10, 68], C.gold) + `<rect x="0" y="55" width="69" height="86" rx="4" fill="${C.metal}" stroke="${C.metalEdge}"/>`;
  const button = (x, y) => box([x - 24, y - 15, 48, 30], C.metalEdge) + box([x - 20, y - 15, 40, 30], CAP, 2) + `<rect x="${x - 13}" y="${y - 9}" width="26" height="18" rx="8" fill="${CAP}" stroke="${C.metalEdge}"/>`;
  // (its chip on its corner, pin 1's mark to its right)
  const chip = `<g transform="rotate(45 248.5 98)">${box([211, 60.5, 75, 75], C.gold)}${box([215.5, 65, 66, 66], CHIP, 2)}</g>`
    + svgText(248.5, 96, 'STM32', { size: 9, fill: C.silk }) + svgText(248.5, 107, 'F411CEU6', { size: 9, fill: C.silk }) + `<circle cx="304" cy="98" r="2.5" fill="${C.silk}"/>`;
  const crystals = box([323, 57, 25, 34], C.gold) + box([326, 60, 19, 28], C.metal, 2) + box([325, 100, 18, 30], C.gold) + box([326, 104, 16, 22], C.metal, 2);
  const l = { x: 391.6, y: 52 }, on = { x: 391.6, y: 145 };
  const led = (p, colour, name) => box([p.x - 12, p.y - 4, 24, 8], C.gold) + box([p.x - 6, p.y - 4, 12, 8], colour) + svgText(p.x - 20, p.y + 3, name, { size: 8, fill: C.silk, anchor: 'end' });
  // (its SWD header, its names beside it; 3V3 its pin 1)
  const swd = ['GND', 'SCK', 'DIO', '3V3'].map((n, i) => pad(433.6, 61.8 + 24 * i, i === 3) + svgText(471, 52 + 24.2 * i, n, { size: 8, fill: C.silk })
    + `<path d="M457 ${61.8 + 24 * i}H494" stroke="${C.silk}" stroke-width="2"/>`).join('') + svgText(471, 152, 'SW', { size: 8, fill: C.silk })
    + `<rect x="446" y="50" width="11" height="96" fill="none" stroke="${C.silk}" stroke-width="2"/>`;
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="${PCB}" stroke="${EDGE}" stroke-width="2"/>` + lines + pads
    + PARTS.map((p) => box(p, CAPACITOR)).join('') + usb + box([80, 51, 28, 13], CHIP) + box([88, 68, 24, 14], CHIP)
    + button(143.6, 75) + button(143.6, 120) + button(387, 117) + svgText(143.6, 55, 'NRST', { size: 9, fill: C.silk }) + svgText(143.6, 150, 'BOOT0', { size: 9, fill: C.silk })
    + svgText(356, 117, 'KEY', { size: 8, fill: C.silk, rotate: true }) + chip + crystals + box([382, 66, 18, 28], CHIP)
    + led(l, BLUE, 'C13') + led(on, RED, 'PWR') + swd;
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l, on };
}
