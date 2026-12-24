// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Nano ESP32 (#10123) drawn as it is (#5636), seen from above, its USB-C socket on the right, from Arduino's data
// sheet ABX00083 (its front view, section 5.1, and its outline, section 13): its blue PCB, 43.18 x 17.78 mm, its 30 pads with their half holes on its
// edges, its u-blox module with its antenna at the left, its 32 kHz crystal, its flash, its regulator, its diode, its RST
// button, its RGB LED (not live), its LED (D13's, `l`) and its power LED (`on`) by the socket. Its pads' names are printed
// under the real board: here beside the pads. Loaded when one is first drawn (web/js/circuit-draw-board.js).
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS, NANO_ESP32_SILK } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB = '#31737f', EDGE = '#1d4a53', PCB_W = 408;
const box = ([x, y, w, h], fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
// its small parts, [x, y, w, h] (pixels, 0.1 inch 24): its crystal, its flash, its ESD protection, its transistor; its regulator
const CHIPS = [[213.7, 78.3, 48.4, 57.8], [323.5, 78, 27.5, 16], [331.8, 36, 14.8, 8], [274, 42, 14.7, 20]];

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place, on its power LED's }. */
export function nanoEsp32Art(id = 'nano-esp32') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  // (a pad: its gold to the board's edge, its half hole there, its hole on the pin's place, its name)
  const pads = part.pins.map((q) => {
    const { x, y } = xy(q), top = q.dy < 0, edge = top ? 1 : H - 1;
    return `<path d="M${x - 7} ${edge}V${y}a7 7 0 0 ${top ? 0 : 1} 14 0V${edge}Z" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/><circle cx="${x}" cy="${edge}" r="3" fill="${C.black}"/>`
      + svgText(x, top ? y + 16 : y - 10, NANO_ESP32_SILK[q.name] ?? q.name, { size: 7, fill: C.silk });
  }).join('');
  const holes = [[12, 12], [12, H - 12], [PCB_W - 12, 12], [PCB_W - 12, H - 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.8" fill="${C.silk}" stroke="${EDGE}"/>`).join('');
  const usb = `<rect x="354" y="42" width="${W - 355}" height="84" rx="4" fill="${C.metal}" stroke="${C.metalEdge}"/><path d="M400 62v44" stroke="${C.metalEdge}" stroke-width="3"/>`;
  // (the module: its board, its shield and what is printed on it)
  const module = box([1, 35.2, 134.2, 98], C.module) + `<rect x="37.2" y="37.5" width="92.1" height="90.9" rx="2" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + svgText(83, 81, 'u-blox', { size: 13, fill: C.black }) + svgText(83, 96, 'NORA-W106', { size: 8, fill: C.black });
  const reset = box([292.2, 66, 27.2, 36.5], C.metal) + `<circle cx="305.8" cy="84.2" r="8" fill="${C.silk}" stroke="${C.metalEdge}"/>` + svgText(283, 87, 'RST', { size: 6, fill: C.silk });
  const others = box([144.6, 52.3, 15.4, 31.3], C.metal) + CHIPS.map((p) => box(p, C.black)).join('') + box([270.4, 96, 18.3, 29], C.black) + box([301, 113, 9.5, 9], C.silk);
  // (its LEDs, each its letter: L, ON)
  const l = { x: 394.4, y: 29.3 }, on = { x: 394.4, y: 138.7 };
  const led = (p, name) => box([p.x - 8, p.y - 4, 16, 8], C.metal) + svgText(p.x - 13, p.y + (p.y > H / 2 ? -7 : 11.5), name, { size: 7, fill: C.silk });
  const art = `<rect x="1" y="1" width="${PCB_W - 2}" height="${H - 2}" rx="3" fill="${PCB}" stroke="${EDGE}" stroke-width="2"/>` + holes + pads + module + others + reset + usb
    + led(l, 'L') + led(on, 'ON') + svgText(190, 60, 'NANO', { size: 10, fill: C.silk }) + svgText(190, 71, 'ESP32', { size: 10, fill: C.silk });
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l, on };
}
