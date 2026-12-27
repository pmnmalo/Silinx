// Silinx - the Arduino Uno, Nano and Uno R4 Minima (#5212, #10124; the Mega 2560's, the Leonardo's, the Pro Mini's and the Uno R4 WiFi's own parts: emulator-arduino-mega.js, -leonardo.js, -pro-mini.js, -r4-wifi.js): Silinx's own drawing, as the FPGA boards' (web/js/emulator-pcb.js): the
// board, its microcontroller, its USB connector, its headers, its LED L (D13) and its power LED. The pins'
// names are data (the board's, core/bench-doc.js MCU_BOARDS). Its headers are where the circuit's part has its pins
// (core/circuit-boards.js: BOARD_ART, the part's pins), and its drawing (arduinoArt) is the circuit editor's too (#5366).
import { svgText, ic, mountingHoles } from './emulator-pcb.js';
import { BOARD_ART, BOARD_PARTS } from '/core/circuit-boards.js';
import { megaArt } from './emulator-arduino-mega.js';
import { leonardoArt } from './emulator-arduino-leonardo.js';
import { UNO_R4_WIFI_L, UNO_R4_WIFI_ON, unoR4WifiParts } from './emulator-arduino-r4-wifi.js';
import { proMiniArt } from './emulator-arduino-pro-mini.js';
import { proMicroArt } from './emulator-arduino-pro-micro.js';

const C = { pcb: '#00748a', edge: '#004f5e', metal: '#b9bec2', metalEdge: '#7d8286', black: '#151515', dark: '#202020', silk: '#eaf6f8' };
// an Uno's headers, [first, last, row] on the grid (its power header's first pin not connected)
const UNO_HEADERS = [[0, 9, 0], [11, 18, 0], [4, 11, 19], [13, 18, 19]];

// the Uno's outline and its mounting holes (#6275, #5636), 180 px an inch, its digital headers at the top: its outline
// KiCad's Arduino_UNO_R3 footprint's (68.58 x 53.34 mm, the right edge out 2.54 mm from 10.8 to 342 px, its corners cut
// at 45°), its four holes of 3.2 mm Arduino's reference drawing's (14.0, 2.5), (15.3, 50.7), (66.1, 7.6), (66.1, 35.5)
// mm from its bottom left corner; 1 px in, for the edge's stroke
const UNO_OUTLINE = 'M1 1 H457.2 L467 10.8 V91.8 L485 109.8 V342 L467 360 V377 H1 Z';
const UNO_HOLES = [[99, 360], [108, 18], [468, 324], [468, 126]];
// its parts where Arduino's picture of it has them (docs.arduino.cc/hardware/uno-rev3, turned half a turn, #10737): its TX and RX
// LEDs under L, its two capacitors by its jack, its USB chip's crystal, its two ICSP headers' first pins, [x, y, columns, rows]
// (the USB chip's moved left, clear of the names of SCL and SDA)
const UNO_LEDS = [['TX', 198, 118], ['RX', 198, 137]], UNO_CAPS = [127, 177], UNO_ICSPS = [[450, 163, 2, 3], [81, 44, 3, 2]];
// a Nano's four holes, of 1.65 mm, and its ICSP header's, as Arduino's picture of it (docs.arduino.cc/hardware/nano, #10737)
const NANO_HOLES = [[18.2, 15.6], [18.2, 159.6], [397, 15.6], [397, 159.6]], NANO_ICSP = [18.7, 62.6];

// the Uno R4 Minima's (#10124): its outline, its holes and its parts where Arduino's full pinout of the ABX00080, drawn to
// scale, has them; its TX and RX LEDs, L above them, its power LED on the right
const UNO_R4_OUTLINE = 'M9 1 H459 Q467 1 467 9 V89.5 L485 108 V339 L467 364 V369 Q467 377 459 377 H9 Q1 377 1 369 V9 Q1 1 9 1 Z';
const UNO_R4_HOLES = [[99, 360], [105.5, 17.9], [467.9, 323.7], [467.9, 125.8]];
/** Its TX and RX LEDs' places (web/js/circuit-draw-mcu.js draws them). */
export const UNO_R4_LEDS = { TX: { x: 197.4, y: 118.7 }, RX: { x: 197.4, y: 134.8 } };
const UNO_R4_L = { x: 197.4, y: 78.7 }, UNO_R4_ON = { x: 415.1, y: 118.7 };
// a connector's pins, `cols` x `rows`, from its first's place, 0.1 inch (or `d` px) apart
const pinGrid = (x, y, cols, rows, d, r) => Array.from({ length: cols * rows }, (_, i) => `<circle cx="${x + (i % cols) * d}" cy="${y + Math.floor(i / cols) * d}" r="${r}" fill="${C.metal}"/>`).join('');
function unoR4Parts(board) {
  const chip = { x: 273.3, y: 118.7, w: 70.7 };
  // (its LQFP64's leads, 16 a side)
  const leads = Array.from({ length: 16 }, (_, i) => 4 + i * 4.18).map(d => `<rect x="${chip.x + d - 1}" y="${chip.y - 9}" width="2" height="${chip.w + 18}" fill="${C.metal}"/><rect x="${chip.x - 9}" y="${chip.y + d - 1}" width="${chip.w + 18}" height="2" fill="${C.metal}"/>`).join('');
  const box = (x, y, w, h, fill = C.dark) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${fill}"/>`;
  return `<rect x="0" y="77" width="38.6" height="63" rx="6" fill="${C.metal}" stroke="${C.metalEdge}"/>`
    + box(0, 290, 81, 57) + box(0, 283, 8.5, 70)
    + box(22.8, 5.9, 42, 42, C.metal) + `<circle cx="43.8" cy="26.9" r="11" fill="${C.dark}"/>`
    // (its DC-DC converter, its inductor and its two diodes)
    + box(57.5, 223, 21.7, 28.6) + box(17, 238.4, 34, 34) + box(53.7, 188.5, 29.3, 10.4) + box(53.7, 169.6, 29.3, 10.4)
    + leads + ic(chip.x, chip.y, chip.w, chip.w, [board.mcu, `${board.clockHz / 1e6} MHz`], 9)
    + box(443.9, 153.6, 33.9, 52.8) + pinGrid(451.9, 162, 2, 3, 18, 3.5) + svgText(461, 218, 'ICSP', { size: 7, fill: C.silk })
    + box(427.8, 66, 18, 47) + pinGrid(432.3, 71.5, 2, 5, 9, 2) + svgText(437, 62, 'SWD', { size: 7, fill: C.silk })
    + svgText(205, 235, 'UNO R4', { size: 26, fill: C.silk }) + svgText(205, 254, 'MINIMA', { size: 13, fill: C.silk })
    + Object.entries(UNO_R4_LEDS).map(([s, p]) => svgText(p.x - 16, p.y + 3, s, { size: 8, fill: C.silk })).join('');
}

/** The board's drawing: { art (an SVG's body), W, H, at(pin) its place, l and on its LEDs' places }. */
export function arduinoArt(board) {
  if (board.id === 'arduino-mega') return megaArt(board, C);
  if (board.id === 'arduino-leonardo') return leonardoArt(board, C);
  if (/^arduino-pro-mini/.test(board.id)) return proMiniArt(board, C);
  if (/^pro-micro/.test(board.id)) return proMicroArt(board, C);
  const nano = board.id === 'arduino-nano', wifi = board.id === 'uno-r4-wifi', r4 = wifi || board.id === 'uno-r4-minima';
  const a = BOARD_ART[board.id], part = BOARD_PARTS.find(p => p.type === board.id);
  const W = a.w, H = a.h, xy = (dx, dy) => ({ x: a.pin1[0] + dx * a.pitch, y: a.pin1[1] + dy * a.pitch });
  const at = (name) => { const q = part.pins.find(p => p.name === name); return xy(q.dx, q.dy); };
  const top = (q) => q.dy === Math.min(...part.pins.map(p => p.dy));
  // each pin's name beside it, toward the board's middle (an Uno's turned along its header)
  const labels = part.pins.map(q => {
    const { x, y } = xy(q.dx, q.dy);
    if (nano) return svgText(x, top(q) ? y + 20 : y - 12, q.name, { size: 8, fill: C.silk });
    return svgText(x + 3, top(q) ? y + 14 : y - 14, q.name, { size: 8, fill: C.silk, anchor: top(q) ? 'end' : 'start', rotate: true });
  }).join('');
  const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="${C.metal}"/><circle cx="${x}" cy="${y}" r="3" fill="${C.black}"/>`;
  const pins = nano
    ? part.pins.map(q => { const { x, y } = xy(q.dx, q.dy); return hole(x, y); }).join('')
    : UNO_HEADERS.map(([x0, x1, dy]) => { const s = xy(x0, dy); return `<rect x="${s.x - 9}" y="${s.y - 9}" width="${(x1 - x0 + 1) * a.pitch}" height="18" rx="2" fill="${C.black}"/>`
      + Array.from({ length: x1 - x0 + 1 }, (_, i) => `<rect x="${s.x + i * a.pitch - 3}" y="${s.y - 3}" width="6" height="6" fill="${C.metalEdge}"/>`).join(''); }).join('');
  const mhz = `${board.clockHz / 1e6} MHz`;
  const l = wifi ? UNO_R4_WIFI_L : r4 ? UNO_R4_L : nano ? { x: 137, y: 48 } : { x: at('D13').x, y: 62 }, on = wifi ? UNO_R4_WIFI_ON : r4 ? UNO_R4_ON : nano ? { x: 137, y: 75 } : { x: 405, y: 100 };
  const art = (nano ? `<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="6" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + mountingHoles(NANO_HOLES, 7.8, 7.8)
    : `<path d="${r4 ? UNO_R4_OUTLINE : UNO_OUTLINE}" fill="${C.pcb}" stroke="${C.edge}" stroke-width="2"/>` + mountingHoles(r4 ? UNO_R4_HOLES : UNO_HOLES, 11.3, 14))
    + pins
    + (r4 ? (wifi ? unoR4WifiParts(board, C) : unoR4Parts(board)) + svgText(xy(7.5, 19).x, 322, 'POWER', { size: 8, fill: C.silk }) + svgText(xy(15.5, 19).x, 322, 'ANALOG IN', { size: 8, fill: C.silk })
      : nano
      // a Nano: its mini-USB by D12 and D13, then its microcontroller, its reset button and its four LEDs across it (L by the
      // analog pins, ON, RX, TX), its ICSP header at the other end, as Arduino's pinout diagram of it
      ? `<rect x="${W - 44}" y="62" width="44" height="50" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/>`
        + `<rect x="166" y="72" width="26" height="30" rx="2" fill="${C.metal}"/><circle cx="179" cy="87" r="7" fill="${C.dark}"/>`
        + ic(235, 58, 56, 56, [board.mcu, mhz], 6) + svgText(335, 126, 'NANO', { size: 14, fill: C.silk })
        + [['RX', 102], ['TX', 129]].map(([t, y]) => `<rect x="131" y="${y - 4}" width="12" height="8" rx="1" fill="${C.metal}"/>` + svgText(119, y + 4, t, { size: 9, fill: C.silk })).join('')
        + `<rect x="212" y="108" width="10" height="16" rx="2" fill="${C.metal}"/>`
        + Array.from({ length: 6 }, (_, i) => hole(NANO_ICSP[0] + (i % 2) * 24, NANO_ICSP[1] + Math.floor(i / 2) * 24)).join('') + svgText(31, 50, 'ICSP', { size: 7, fill: C.silk })
      // an Uno: its USB-B socket and its power jack on the left edge, its reset button, its USB chip, its microcontroller (a
      // DIP-28) over the power and analog headers, its ICSP header on the right edge, its USB chip's by its reset button
      : `<rect x="0" y="68" width="70" height="85" rx="3" fill="${C.metal}" stroke="${C.metalEdge}"/><rect x="0" y="292" width="82" height="62" rx="4" fill="${C.dark}"/>`
        + `<rect x="30" y="14" width="22" height="22" rx="2" fill="${C.metal}"/><circle cx="41" cy="25" r="6" fill="${C.dark}"/>`
        + ic(120, 90, 34, 34, ['16U2'], 6) + ic(200, 250, 250, 46, [board.mcu, mhz])
        + UNO_CAPS.map(x => `<rect x="${x - 22}" y="291" width="44" height="44" rx="3" fill="${C.black}"/><circle cx="${x}" cy="313" r="21" fill="${C.metal}"/>`).join('')
        + `<rect x="101" y="176" width="81" height="32" rx="16" fill="${C.metal}" stroke="${C.metalEdge}" stroke-width="2"/>`
        + UNO_LEDS.map(([t, x, y]) => `<rect x="${x - 6}" y="${y - 4}" width="12" height="8" rx="1" fill="${C.metal}"/>` + svgText(x + 10, y + 3, t, { size: 8, fill: C.silk, anchor: 'start' })).join('')
        + UNO_ICSPS.map(([x, y, cols, rows]) => `<rect x="${x - 9}" y="${y - 9}" width="${cols * 18}" height="${rows * 18}" rx="2" fill="${C.black}"/>` + pinGrid(x, y, cols, rows, 18, 3.5)).join('')
        + svgText(99, 82, 'ICSP', { size: 7, fill: C.silk }) + svgText(459, 220, 'ICSP', { size: 7, fill: C.silk })
        + svgText(320, 160, 'UNO', { size: 30, fill: C.silk })
        + svgText(xy(7.5, 19).x, 302, 'POWER', { size: 8, fill: C.silk }) + svgText(xy(15.5, 19).x, 302, 'ANALOG IN', { size: 8, fill: C.silk }))
    + svgText(l.x - 14, l.y + 4, 'L', { size: 9, fill: C.silk }) + svgText(on.x - 18, on.y + 4, 'ON', { size: 9, fill: C.silk })
    + labels;
  return { art, W, H, at, l, on };
}
