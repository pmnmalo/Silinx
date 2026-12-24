// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The ESP32-C3 SuperMini (#10123) drawn as it is (#5636), seen from above, its USB-C socket on the left, from Nologo Tech's
// dimension drawing and pin map (www.nologo.tech): its black PCB, 22.52 x 18 mm, its 16 pads with their half holes on its edges, its
// BOOT and RST buttons, its ESP32-C3 turned by 45°, its crystal, its regulator, its diode, its LEDs PWR and IO8, its antenna. Its
// pads' names but 5V, G, 3.3, 21 and 0 are printed under the real board: here beside their pads, as 21 and 0 are. Loaded when
// one is first drawn (web/js/circuit-draw-board.js).
import { svgText } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const ID = 'esp32c3-supermini', PCB_X = 17.7;   // (its socket past its end)
const rect = (x, y, w, h, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"` + more + '/>';

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's }. */
export function superMiniArt() {
  const a = BOARD_ART[ID], part = BOARD_PARTS.find((p) => p.type === ID), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  const at = (name) => xy(part.pins.find((p) => p.name === name));
  // (a pad: its gold to the board's edge, its half hole there, its hole on the pin's place)
  const pads = part.pins.map((q) => {
    const { x, y } = xy(q), top = q.dy < 0, edge = top ? 1 : H - 1;
    return `<path d="M${x - 8} ${edge}V${y}a8 8 0 0 ${top ? 0 : 1} 16 0V${edge}Z" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="4" fill="${C.black}"/><circle cx="${x}" cy="${edge}" r="4" fill="${C.black}"/>`;
  }).join('');
  const names = part.pins.map((q) => {
    const { x, y } = xy(q), t = { '5V': '5V', GND: 'G', '3V3': '3.3' }[q.name];
    return t ? svgText(x, y + 18, t, { size: 8, fill: C.silk }) : svgText(x + 12.2, q.dy < 0 ? 10 : H - 6, q.name.slice(4), { size: 6, fill: C.silk });
  }).join('');
  const usb = rect(1, 43, 72, 88, C.metal, ` rx="4" stroke="${C.metalEdge}"`) + `<path d="M20 63v48" stroke="${C.metalEdge}" stroke-width="3"/>`;
  const button = (y, name) => rect(86, y - 19.5, 29, 39, C.silk, ' rx="1"') + `<circle cx="100.7" cy="${y}" r="6.8" fill="${C.metalEdge}"/>`;
  const buttons = button(111.6) + button(59.4) + svgText(103, 142, 'BOOT', { size: 7, fill: C.silk }) + svgText(103, 34, 'RST', { size: 7, fill: C.silk });
  const chip = `<g transform="rotate(45 154.7 78.3)">` + rect(130.2, 53.8, 49, 49, C.black, ` stroke="${C.gold}" stroke-width="2" stroke-dasharray="3 2.5"`)
    + `</g><circle cx="182.5" cy="78.6" r="2.4" fill="${C.metalEdge}"/>`
    + svgText(154.7, 82, 'ESP32-C3', { size: 8, fill: C.silk });
  const legs = [[127, 120], [127, 144], [147, 120], [147, 132], [147, 144]].map(([x, y]) => rect(x, y, 5, 5, C.metal)).join('');
  const others = rect(174, 111, 20, 30, C.metal, ` rx="2" stroke="${C.gold}" stroke-width="2"`)       // (its crystal)
    + legs + rect(131.4, 120, 15, 29, C.metalEdge)                                                     // (its regulator)
    + rect(27, 136, 17, 12, C.metalEdge)                                                               // (its diode)
    + rect(208, 57, 21, 58, C.gold, ' rx="1"')                                                         // (its antenna)
    + rect(64, 137, 6, 10, C.silk) + svgText(80, 141, 'PWR', { size: 7, fill: C.silk })
    + rect(119.7, 37, 6, 10, C.silk) + svgText(136, 40, 'IO8', { size: 7, fill: C.silk });
  const art = rect(PCB_X, 1, W - PCB_X - 1.5, H - 2, C.pcb, ` stroke="${C.edge}" stroke-width="2"`) + pads + usb + buttons + chip + others + names;
  return { art, W, H, at, l: { x: 122.7, y: 42 } };
}
