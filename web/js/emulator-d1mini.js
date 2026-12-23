// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The LOLIN D1 mini V4.0.0 (#10123) drawn as it is (#5636), seen from above, its USB-C socket on the left, from WEMOS's
// pictures and dimension drawing of it (www.wemos.cc/en/latest/d1/d1_mini.html): its blue PCB, 34.3 x 25.4 mm, its corner cut by the RST button, the
// I2C connector, its LED between the socket and that connector (GPIO2's, `l`), its CH340 and regulator, its bare ESP8266EX
// with its flash and its 26 MHz crystal, its antenna printed at the other end, by its two holes. Its pins' names (the GPIOs'
// numbers) are printed under the real board: here beside the pins. Its pins are where the circuit's part has them
// (core/circuit-boards.js: BOARD_ART). Loaded when a D1 mini is first drawn (web/js/circuit-draw-board.js).
import { svgText, ic } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { ESP32_COLOURS as C } from './emulator-esp32.js';

const PCB = '#1d4f91', EDGE = '#123763', COPPER = '#2b67ad', ANTENNA = '#1f7f9c';
const NAME = { GPIO1: 'TX', GPIO3: 'RX', '5V': 'VBUS' };
const nameOf = (n) => NAME[n] ?? n.replace(/^GPIO/, '');
// a chip's leads, along its two long sides (n each side), its body over them
const leads = (x, y, w, h, n) => Array.from({ length: n }, (_, i) => { const at = y + (h * (i + 0.5)) / n - 2; return `<rect x="${x - 6}" y="${at}" width="${w + 12}" height="4" fill="${C.metal}"/>`; }).join('');

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l its LED's place }. */
export function d1MiniArt(id = 'd1-mini') {
  const a = BOARD_ART[id], part = BOARD_PARTS.find((p) => p.type === id), W = a.w, H = a.h;
  const xy = (q) => ({ x: a.pin1[0] + q.dx * a.pitch, y: a.pin1[1] + q.dy * a.pitch });
  const pins = part.pins.map((q) => {
    const { x, y } = xy(q);
    return `<circle cx="${x}" cy="${y}" r="7.5" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="4.5" fill="${C.metalEdge}"/>`
      + svgText(x, q.dy < 0 ? y + 16 : y - 10, nameOf(q.name), { size: 8, fill: C.silk });
  }).join('');
  const outline = `M2 16V${H - 9}A8 8 0 0 0 10 ${H - 1}H${W - 31}A30 30 0 0 0 ${W - 1} ${H - 31}V31A30 30 0 0 0 ${W - 31} 1H75L64 16Z`;
  const antenna = `<path d="M280 32H${W - 1}V${H - 32}H280Z" fill="${ANTENNA}" opacity="0.55"/>`
    + `<path d="M282 46H318V68H294V90H318V112H294V136H318V182H272M318 154H272" fill="none" stroke="${COPPER}" stroke-width="4"/>`;
  const holes = [23, H - 24].map((y) => `<circle cx="294" cy="${y}" r="10" fill="#fff" stroke="${EDGE}"/>`).join('');
  const usb = `<rect x="1" y="75" width="74" height="87" rx="4" fill="${C.metal}" stroke="${C.metalEdge}"/><path d="M20 95v47" stroke="${C.metalEdge}" stroke-width="3"/>`;
  const reset = `<rect x="25" y="4" width="19" height="13" fill="#4a5262"/><rect x="13" y="16" width="45" height="23" fill="#d9d5c8" stroke="${C.metalEdge}"/>` + svgText(71, 40, 'RST', { size: 8, fill: C.silk, rotate: true });
  const i2c = `<rect x="3" y="197" width="64" height="42" fill="#d9d5c8" stroke="${C.metalEdge}"/>${[0, 1, 2, 3].map((i) => `<rect x="${14 + i * 12}" y="188" width="4" height="10" fill="${C.metal}"/>`).join('')}` + svgText(77, 198, 'I2C', { size: 8, fill: C.silk, rotate: true });
  const chips = leads(101, 116, 38, 94, 8) + ic(101, 116, 38, 94) + svgText(124, 163, 'CH340C', { size: 8, rotate: true, fill: '#d6d6d6' })
    + leads(94, 31, 19, 26, 3) + ic(94, 31, 19, 26) + ic(123, 79, 19, 13)
    + `<rect x="172" y="119" width="52" height="53" fill="${C.metalEdge}"/>` + ic(174, 121, 48, 49) + svgText(196, 146, 'ESP8266EX', { size: 8, rotate: true, fill: '#d6d6d6' })
    + leads(181, 36, 37, 47, 4) + ic(181, 36, 37, 47, ['FLASH'], 7)
    + `<rect x="184" y="183" width="32" height="25" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>` + svgText(200, 199, '26 MHz', { size: 7, fill: C.black });
  const l = { x: 17, y: 174 };
  const art = `<path d="${outline}" fill="${PCB}" stroke="${EDGE}" stroke-width="2"/>` + antenna + holes + usb + reset + i2c + chips
    + `<rect x="${l.x - 9}" y="${l.y - 4}" width="18" height="8" fill="${C.silk}"/>` + pins;
  return { art, W, H, at: (name) => xy(part.pins.find((p) => p.name === name)), l };
}
