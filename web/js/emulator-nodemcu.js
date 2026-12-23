// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The NodeMCU DevKit v1.0 (#10123) drawn as it is (#5636), seen from above, its micro-USB socket on the left, from its
// project's picture, pin map and schematic (github.com/nodemcu/nodemcu-devkit-v1.0; its sheet 8 its parts' places): its black PCB, 48.1 x 25.4 mm, its two rows of 15 pins with their
// names, its RST and FLASH buttons by the socket, its CP2102, its LED (GPIO16's, not live), its regulator and capacitors, its
// ESP-12E module with its antenna printed at the other end and its LED (GPIO2's, `l`), its four holes. Its pins are where the
// circuit's part has them (core/circuit-boards.js: BOARD_ART). Loaded when a NodeMCU is first drawn (web/js/circuit-draw-board.js).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB = '#1c1f24', EDGE = '#0b0d10', MODULE = '#23272e', COPPER = '#c9a24a', TANTALUM = '#c98a2b', CAPACITOR = '#8d7a62';
const NAME = { GPIO16: 'D0', GPIO5: 'D1', GPIO4: 'D2', GPIO0: 'D3', GPIO2: 'D4', GPIO14: 'D5', GPIO12: 'D6', GPIO13: 'D7', GPIO15: 'D8', GPIO3: 'RX', GPIO1: 'TX', '5V': 'VIN' };
const box = (x, y, w, h, fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place }. */
export function nodeMcuArt(id = 'nodemcu-v1') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  const pins = part.pins.map((q) => {
    const { x, y } = xy(q);
    return `<circle cx="${x}" cy="${y}" r="7.5" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/>`
      + svgText(x, q.dy < 0 ? y + 16 : y - 10, NAME[q.name] ?? q.name, { size: 8, fill: C.silk });
  }).join('');
  const holes = [[22, 22], [22, H - 22], [W - 22, 22], [W - 22, H - 22]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="#fff" stroke="${COPPER}" stroke-width="2"/>`).join('');
  const usb = `<rect x="-6" y="85" width="54" height="69" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/><path d="M30 98h10M30 141h10" stroke="${C.metalEdge}" stroke-width="4"/>`;
  const button = (y, name) => box(10, y - 14, 38, 28, C.metal, 2) + `<circle cx="29" cy="${y}" r="7" fill="${C.black}"/>` + svgText(66, y + 3, name, { size: 8, fill: C.silk });
  // (the module to the board's end, its 22 pads along three sides, its shield, its antenna past it)
  const mx = 229, mod = box(mx, 44, W - mx - 1, 152, MODULE, 2)
    + Array.from({ length: 8 }, (_, i) => mx + 11 + i * 18.9).map((x) => box(x, 44, 8, 10, C.gold) + box(x, 186, 8, 10, C.gold)).join('')
    + Array.from({ length: 6 }, (_, i) => box(mx, 69 + i * 18.8, 9, 8, C.gold)).join('')
    + `<rect x="${mx + 12}" y="62" width="138" height="114" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + svgText(mx + 81, 100, 'ESP8266MOD', { size: 11, fill: C.black }) + svgText(mx + 81, 118, 'AI-THINKER', { size: 9, fill: C.black }) + svgText(mx + 81, 134, 'ISM 2.4GHz', { size: 9, fill: C.black })
    + `<path d="M${W - 58} 62H${W - 10}V80H${W - 46}V98H${W - 10}V116H${W - 46}V134H${W - 10}V152H${W - 46}V170H${W - 10}" fill="none" stroke="${COPPER}" stroke-width="5"/>`;
  // (its regulator, its tab below; its CP2102; its transistors, diode and capacitors; its resistors, a row and three by the module)
  const regulator = box(173, 146, 31, 14, C.metal) + [166, 188, 210].map((x) => box(x - 4, 102, 8, 16, C.metal)).join('') + ic(156, 116, 63, 31, ['LD33'], 7);
  const chip = `<rect x="67" y="107" width="49" height="49" fill="${C.metalEdge}"/>` + ic(70, 110, 43, 43, ['CP2102'], 7);
  const small = box(171, 38, 34, 24, TANTALUM, 2) + ic(83, 40, 18, 12) + ic(166, 175, 12, 26) + ic(98, 175, 12, 26) + box(163, 73, 20, 12, CAPACITOR)
    + [[82, 71], [82, 86], [204, 77], [388, 32], [361, 32], [335, 32], [307, 203], [280, 203], [253, 203], ...[41, 57, 72, 88, 104, 119, 135, 150, 166, 182, 197].map((y) => [133, y - 2])].map(([x, y]) => box(x, y, 10, 5, CAPACITOR)).join('');
  const l = { x: W - 66, y: 54 };
  const art = `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="21" fill="${PCB}" stroke="${EDGE}" stroke-width="2"/>` + holes + usb + button(61, 'RST') + button(178, 'FLASH')
    + regulator + chip + small + box(109, 72, 8, 16, C.silk) + mod + box(l.x - 6, l.y - 4, 12, 8, C.silk) + pins;
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l };
}
