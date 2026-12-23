// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Arduino Nano 33 BLE Rev2 (#10124) drawn as it is (#5636), seen from above, its micro-USB socket on the right, from
// Arduino's own picture and photographs (docs.arduino.cc/hardware/nano-33-ble-rev2, its user manual): its blue PCB, 43.18 x 17.78 mm (its data sheet, section 5.1),
// its 30 pads with their half holes on its edges, its u-blox module with its antenna at the left, its motion sensors (the
// BMI270 and, below it, the BMM150), its VUSB pads, its reset button, its LED (D13's, `l`) and its power LED by the socket, its
// RGB LED (not live). Its pads' names are printed under the real board: here beside the pads. Its pads are where the circuit's
// part has its pins (core/circuit-boards.js: BOARD_ART, NANO33_SILK). Loaded when one is first drawn (web/js/circuit-draw-board.js).
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS, NANO33_SILK } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB = '#31737f', EDGE = '#1d4a53', ANTENNA = '#77983e', COPPER = '#c9a24a', CAPACITOR = '#8d7a62', GREY = '#8a8f94';
// its parts' places, [x, y, w, h] (pixels, 0.1 inch 24), as in Arduino's picture: its chips, capacitors, resistors, bare pads
const CHIPS = [[222.1, 72, 29.4, 23.9], [191, 101, 15.1, 15], [238.9, 45.2, 16.5, 20.1], [269.3, 36.2, 15.1, 19.7], [341.4, 46.5, 7.9, 15], [332.1, 81.3, 26.9, 11.5]];
const CAPACITORS = [[289.4, 36.9, 9.3, 19], [302.6, 36.9, 9.4, 19], [260.8, 60.6, 19, 9.3], [260.8, 72, 19, 9.3], [336, 115, 19, 13.9], [219.3, 62, 12.5, 6.4], [181.9, 99.2, 6.5, 12.6], [297.3, 111.1, 13, 6.4], [259, 44.1, 6.4, 12.6], [316.3, 46.2, 6.1, 12.5]];
const RESISTORS = [[162.6, 52, 12.9, 6.4], [162.6, 61.3, 12.9, 6.4], [169.1, 122.8, 12.9, 6.1], [324.9, 46.2, 6.4, 12.5]];
const PADS = [[182.3, 74.1, 6.4, 6.5], [191, 74.1, 6.4, 6.5], [199.9, 74.1, 6.4, 6.5], [208.5, 74.1, 6.8, 6.5], [182.3, 86.7, 6.4, 6.4], [191, 86.7, 6.4, 6.4], [199.9, 86.7, 6.4, 6.4], [208.5, 86.7, 6.8, 6.4], [263.7, 96.4, 14.3, 12.2]];
const box = ([x, y, w, h], fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place, on its power LED's }. */
export function nano33Art(id = 'nano-33-ble') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  // (a pad: its gold to the board's edge, its half hole there, its hole on the pin's place, its name)
  const pads = part.pins.map((q) => {
    const { x, y } = xy(q), top = q.dy < 0, edge = top ? 1 : H - 1;
    return `<path d="M${x - 7} ${edge}V${y}a7 7 0 0 ${top ? 0 : 1} 14 0V${edge}Z" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/><circle cx="${x}" cy="${edge}" r="3" fill="${C.black}"/>`
      + svgText(x, top ? y + 16 : y - 10, NANO33_SILK[q.name] ?? q.name, { size: 7, fill: C.silk });
  }).join('');
  const holes = [[12, 12], [12, H - 12], [W - 12, 12], [W - 12, H - 12]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7.8" fill="#fff" stroke="${EDGE}"/>`).join('');
  const usb = box([367.1, 46.2, 13.4, 76.6], C.metalEdge) + `<rect x="369.7" y="49.4" width="48.9" height="70.3" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>`;
  // (the module: its antenna's green end, its shield and what is printed on it)
  const module = box([0.5, 37.9, 143.3, 92.8], GREY) + box([1, 37.9, 35.8, 92.8], ANTENNA)
    + `<path d="M31.6 48.3V120.4L19.4 111.1V58.4L27.5 48.3ZM14.3 63.7V104.3L3.9 93.1V75.2Z" fill="${PCB}"/>`
    + box([40.9, 42.3, 98.1, 84.5], C.metal, 2) + svgText(89.9, 81, 'u-blox', { size: 13, fill: C.black }) + svgText(89.9, 95.9, 'NINA-B306', { size: 8, fill: C.black });
  const vusb = box([167.2, 35.6, 29.3, 14.8], C.silk, 2) + box([168.7, 37.1, 11.5, 11.9], COPPER) + box([183.4, 37.1, 11.5, 11.9], COPPER) + svgText(210.1, 46.4, 'VUSB', { size: 6, fill: C.silk });
  const reset = box([298.7, 62, 15.4, 43.7], GREY) + box([294.1, 65.9, 24.4, 35.1], C.metal)
    + `<circle cx="306.7" cy="84.2" r="8" fill="#e9ebed"/>` + svgText(329.1, 102.8, 'RST', { size: 6, fill: C.silk });
  const rgb = box([150.8, 111.8, 12.5, 13.8], GREY) + box([153, 113.9, 8.6, 9.4], C.silk);
  // (its LEDs, each its letter: L, ON)
  const l = { x: 389.8, y: 35.6 }, on = { x: 389.8, y: 132.4 };
  const led = (p, name) => box([p.x - 10, p.y - 4, 20, 8], C.metal) + svgText(p.x - 16, p.y + 3, name, { size: 7, fill: C.silk });
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="3" fill="${PCB}" stroke="${EDGE}" stroke-width="2"/>` + holes + pads + module + vusb
    + PADS.map((p) => box(p, GREY)).join('') + CAPACITORS.map((p) => box(p, CAPACITOR)).join('') + RESISTORS.map((p) => box(p, C.black)).join('') + CHIPS.map((p) => box(p, C.black)).join('')
    + reset + rgb + usb + led(l, 'L') + led(on, 'ON') + svgText(284, 124.5, 'NANO 33', { size: 7, fill: C.silk }) + svgText(284, 133.4, 'BLE REV2', { size: 7, fill: C.silk });
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l, on };
}
