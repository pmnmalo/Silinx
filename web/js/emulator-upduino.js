// Silinx - Board Emulator: the UPduino v3 drawn as the real board (#6638). Our own drawing, after its PCB (its repository's
// KiCad file, UPduino_v3.0.kicad_pcb: each part where it is, as it is turned, at 15 pixels a millimetre; the board 62 x
// 22.2 mm, 930 x 334) and its photo, with its silkscreen's names: its micro-USB on the right, J2 along its top edge and J3
// along its bottom one (a DIP-48 0.7 inch wide). Over and under it, the breadboards on its headers that the board's data
// puts the examples' LEDs (J2) and switches and buttons (J3) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { UPDUINO_J2, UPDUINO_J3 } from '/core/boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const A = BOARD_ART.upduino, W = A.w, BH = A.h;
const T = 150, BB = 236, H = T + BH + BB;                 // the board T down, J2's breadboard over it, J3's under it
const MM = 15, X = (mm) => (mm - 100) * MM, Y = (mm) => (mm - 77.78) * MM;   // (the PCB's millimetres, its origin its top left corner)
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers: pin j + 1 of each from the USB end (the right), J2 0.7 inch over J3 (core/circuit-boards.js: J3's pin 24 the
// circuit's part's place)
const PIN_X = (j) => A.pin1[0] + (23 - j) * A.pitch, J3_Y = A.pin1[1], J2_Y = J3_Y - 7 * A.pitch;
const pinX = (row, pin) => PIN_X(Math.max(0, row.indexOf(pin)));
// what its silkscreen calls each pin: the LED's R, G, B, the others' FPGA pin or their name
const SILK = { 41: 'R', 39: 'G', 40: 'B' };
const headerRow = (y) => Array.from({ length: 24 }, (_, j) => (j ? `<circle cx="${PIN_X(j)}" cy="${y}" r="12.5" fill="#d9b35a"/>`
  : `<rect x="${PIN_X(j) - 12.5}" y="${y - 12.5}" width="25" height="25" fill="#d9b35a"/>`) + `<circle cx="${PIN_X(j)}" cy="${y}" r="7" fill="#151515"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, SILK[p] ?? p, { size: 13 })).join('');
// a solder jumper's two pads (closed: bridged)
const jumper = (x, y, closed = false, turn = false) => (turn
  ? `<rect x="${x - 7}" y="${y - 15}" width="14" height="13" fill="#d9b35a"/><rect x="${x - 7}" y="${y + 2}" width="14" height="13" fill="#d9b35a"/>${closed ? `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#d9b35a"/>` : ''}`
  : `<rect x="${x - 15}" y="${y - 7}" width="13" height="14" fill="#d9b35a"/><rect x="${x + 2}" y="${y - 7}" width="13" height="14" fill="#d9b35a"/>${closed ? `<rect x="${x - 3}" y="${y - 3}" width="6" height="6" fill="#d9b35a"/>` : ''}`);
const chipLegs = (x, y, w, h, n, side) => Array.from({ length: n }, (_, i) => {
  const cx = x + (w / n) * (i + 0.5);
  return `<rect x="${cx - 3}" y="${side === 'top' ? y - 9 : y + h}" width="6" height="9" fill="#bfc3c8"/>`;
}).join('');

// where its own parts are (their centres, on the board): the RGB LED D3, the power switch by the USB
const D3 = [X(110.922), Y(87.046)];
const POWER = [762, 196];
// on the breadboards, each part over or under its pin: LD0..LD7 over J2's; SW0..SW7 and BTN0..BTN3 under J3's
const BB_LED_Y = 66, BB_SW_Y = T + BH + 120;

/** tinyVision.ai UPduino v3.0 / v3.1: black PCB, gold pads, white silkscreen. The micro-USB on the right end, the FT232H
 *  (U3) left of it with the 12 MHz oscillator (U4) over the Winbond flash (U5), the iCE40UP5K (U2, turned a quarter) and
 *  the RGB LED (D3) left of them, the green LED D1 under the flash, the jumpers (Bank VIO Sel, R28, qSPI, CRAM / Flash,
 *  USB BOOT, OSC), J4's 5V and GND on the left end, its four holes; the board's name and its maker's. The board has no
 *  power switch (the USB powers it): the emulator's is by the USB. Over it, the breadboard on J2 (LD0..LD7, each over its
 *  pin); under it, the breadboard on J3 (SW0..SW7, BTN0..BTN3, each under its pin). */
export function upduinoLayout({ board, title, h, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const art = `${topBreadboard(board)}${bottomBreadboard(board)}<g transform="translate(0 ${T})">` + upduinoArt(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under J2's breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => putAt(h('span', { class: `emu-silk upd-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(upduinoPlaces(board), { h, put, silk: 'emu-silk upd-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // J2's breadboard: LD0..LD7 over their pins (the first of ledNumbers'), each named, its port over it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = pinX(UPDUINO_J2, pinsOf(board, 'led')[k]);
    part(putAt(mkLed(k, 'emu-led b2-led upd-bbled'), x, BB_LED_Y - 10), `led${k}`);
    silk(`LD${k}`, x, BB_LED_Y + 14, 'upd-dark');
    port('led', k, x, BB_LED_Y - 50, 'upd-vport');
  }
  // J3's breadboard: SW0..SW7 and BTN0..BTN3 under their pins
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = pinX(UPDUINO_J3, pinsOf(board, 'sw')[k]);
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), x, BB_SW_Y - 24), `sw${k}`);
    silk(`SW${k}`, x, BB_SW_Y + 28, 'upd-dark');
    port('sw', k, x, BB_SW_Y + 40, 'upd-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = pinX(UPDUINO_J3, pinsOf(board, 'btn')[k]);
    part(putAt(mkButton(k, 'emu-btn upd-btn'), x, BB_SW_Y - 12), `btn${k}`);
    silk(`BTN${k}`, x, BB_SW_Y + 28, 'upd-dark');
    port('btn', k, x, BB_SW_Y + 40, 'upd-vport');
  }
  return wrap;
}

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's UPduino too: web/js/circuit-draw-board.js), its
 *  headers' pins where the circuit's part has them. */
export function upduinoArt(board) {
  const [fx, fy] = [X(117.78), Y(88.5)], [ux, uy] = [X(143.3), Y(87.6)];
  return `
    <defs><linearGradient id="updpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1c1e"/><stop offset="1" stop-color="#121214"/></linearGradient></defs>
    <rect x="1" y="1" width="${W - 2}" height="${BH - 2}" rx="10" fill="url(#updpcb) #1c1c1e" stroke="#000" stroke-width="2"/>
    ${[[106.5, 94], [106.5, 83.8], [153.5, 94], [153.5, 83.8]].map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="19" fill="#050505" stroke="#2a2a2a"/>`).join('')}
    ${headerRow(J2_Y)}${headerRow(J3_Y)}${pinNames(UPDUINO_J2, J2_Y - 18)}${pinNames(UPDUINO_J3, J3_Y + 28)}
    ${text(X(158.6), Y(81.9), 'J2', { size: 12 })}${text(X(158.6), Y(96.2), 'J3', { size: 12 })}
    <rect x="${X(155.3)}" y="${Y(85.2)}" width="${W - X(155.3)}" height="${Y(92.6) - Y(85.2)}" rx="4" fill="#c3c7cd" stroke="#6b7079"/>
    <rect x="${X(157.6)}" y="${Y(86.2)}" width="${W - X(157.6) - 4}" height="${Y(91.6) - Y(86.2)}" rx="3" fill="#8d939b"/>
    <g transform="rotate(-90 ${fx} ${fy})">${ic(fx - 52, fy - 52, 105, 105, ['iCE40UP5', 'SG48I'], 11)}</g>
    ${text(X(113.2), Y(94.2), 'U2', { size: 12 })}
    ${chipLegs(X(122.6), Y(87.3), 78, 58, 4, 'top')}${chipLegs(X(122.6), Y(87.3), 78, 58, 4, 'bottom')}${ic(X(122.6), Y(87.3), 78, 58, ['winbond', '25Q32JV'], 9)}
    ${text(X(122.1), Y(94.6), 'U5', { size: 12 })}
    ${ic(ux - 60, uy - 60, 120, 120, ['FTDI', 'FT232HQ'], 11)}${text(X(146.6), Y(82.9), 'U3', { size: 12 })}
    <rect x="${X(131.7) - 19}" y="${Y(83.1) - 15}" width="38" height="30" rx="3" fill="#d4d7dc" stroke="#7b8088"/>
    <rect x="${D3[0] - 16}" y="${D3[1] - 16}" width="32" height="32" rx="3" fill="#f2f2f2" stroke="#9a9a9a"/>${text(D3[0], D3[1] + 34, 'D3', { size: 13 })}
    <rect x="${X(122.8) - 12}" y="${Y(95.68) - 6}" width="24" height="12" rx="1" fill="#e7ece6" stroke="#8a8a8a"/>${text(X(122.8) - 30, Y(95.68) + 5, 'D1', { size: 12 })}
    ${text(X(118.54), Y(83.6), 'UPduino 3.0', { size: 22 })}
    ${text(X(111.6), Y(96.3), 'tinyvision.ai', { size: 22, weight: 'normal' })}
    ${text(X(104.3), Y(86.3), 'Bank VIO Sel', { size: 10, anchor: 'start' })}${text(X(102.8), Y(88.1), '0', { size: 10 })}${text(X(102.8), Y(89.6), '2', { size: 10 })}
    ${jumper(X(105.2), Y(87.85))}${jumper(X(107), Y(87.85), true)}${jumper(X(105.2), Y(89.35))}${jumper(X(107), Y(89.35), true)}
    ${text(X(104.7), Y(91.1), 'VIO', { size: 10 })}${text(X(107.9), Y(91.1), '3.3V', { size: 10 })}
    ${jumper(X(112.25), Y(84.04), true, true)}${text(X(112.25), Y(82.5), 'R28', { size: 10 })}
    ${jumper(X(129.4), Y(88.4), false, true)}${jumper(X(130.75), Y(88.4), false, true)}${text(X(129.3), Y(86.6), 'qSPI', { size: 10 })}
    ${jumper(X(133.45), Y(91.86))}${jumper(X(133.46), Y(93.47))}${text(X(135.9), Y(92.7), 'CRAM', { size: 10, rotate: true })}${text(X(133.35), Y(95.3), 'Flash', { size: 10 })}
    ${jumper(X(152), Y(88.2), true)}${jumper(X(152), Y(89.5), true)}${text(X(154.7), Y(88.9), 'USB BOOT', { size: 9, rotate: true })}
    ${jumper(X(150.62), Y(95.7))}${text(X(153.7), Y(96.5), 'OSC', { size: 11 })}
    <rect x="${X(102.7) - 12.5}" y="${Y(92.04) - 12.5}" width="25" height="25" fill="#d9b35a"/><circle cx="${X(102.7)}" cy="${Y(92.04)}" r="7" fill="#151515"/>
    <circle cx="${X(102.7)}" cy="${Y(94.58)}" r="12.5" fill="#d9b35a"/><circle cx="${X(102.7)}" cy="${Y(94.58)}" r="7" fill="#151515"/>
    ${text(X(100.9), Y(91.5), '5V', { size: 10, rotate: true })}${text(X(100.9), Y(95.6), 'GND', { size: 10, rotate: true })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, the RGB LED D3's red,
 *  green and blue (rgb_n, active low: numbered after LD0..LD7). */
export function upduinoPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'upd-power'] });
  const n = ledNumbers(board);
  ['red', 'green', 'blue'].forEach((colour, k) => at('led', D3[0] - 9 + k * 9, D3[1] - 4, { k, num: (n.rgb_n ?? 0) + k, colour, part: `rgb_n${k}`, cls: 'emu-led upd-rgb', w: 7, h: 8 }));
  return out;
}

const BREADBOARD = '#ebe6d6';
const holeRows = (x0, y, n) => Array.from({ length: 2 * n }, (_, i) => `<rect x="${x0 + (i % n) * 11}" y="${y + Math.floor(i / n) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
const wire = (x0, y0, x1, y1, colour) => `<path d="M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}" fill="none" stroke="${esc(colour)}" stroke-width="2.5"/>`;
const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];

/** J2's breadboard over the board: LD0..LD7, each over its pin, wired to it. */
function topBreadboard(board) {
  const pinY = T + J2_Y;
  const topWires = pinsOf(board, 'led').map((p, i) => wire(pinX(UPDUINO_J2, p), BB_LED_Y + 12, pinX(UPDUINO_J2, p), pinY, COLOURS[i % 8])).join('');
  return `<g data-module="leds"><rect x="${PIN_X(23) - 30}" y="6" width="${PIN_X(0) - PIN_X(23) + 60}" height="${T - 26}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(PIN_X(23) - 18, 14, 80)}${text(PIN_X(23) - 18, T - 30, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}
    ${topWires}</g>`;
}

/** J3's breadboard under the board: SW0..SW7 and BTN0..BTN3, each under its pin, wired to it. */
function bottomBreadboard(board) {
  const pinY = T + J3_Y, y0 = T + BH + 14;
  const parts = [['sw', BB_SW_Y - 26], ['btn', BB_SW_Y - 14]];
  const ioWires = parts.map(([res, y]) => pinsOf(board, res).map((p, i) => wire(pinX(UPDUINO_J3, p), y, pinX(UPDUINO_J3, p), pinY, COLOURS[i % 8])).join('')).join('');
  return `<g data-module="io"><rect x="${PIN_X(23) - 30}" y="${y0}" width="${PIN_X(0) - PIN_X(23) + 60}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(PIN_X(23) - 18, y0 + BB - 46, 80)}
    ${ioWires}</g>`;
}
// its parts' look: the RGB LED's three dies in its white package, the breadboard's LEDs, its buttons (the Tang Nano 9K's
// white tact buttons), the upright power switch (its LED right of it); the ports upright
upduinoLayout.css = `${POWER_V_CSS}
.upd-power .emu-power-led { left: 22px; top: 4px; }
.upd-rgb { width: 7px; height: 8px; border-radius: 1px; }
.upd-bbled { width: 14px; height: 18px; border-radius: 7px 7px 2px 2px; }
.upd-btn { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(#fafafa, #c9c9c9); border: 1px solid #888; cursor: pointer; user-select: none; }
.upd-btn.on { background: radial-gradient(#ff6a5a, #b31d12); }
.upd-vport .emu-port { writing-mode: vertical-rl; }
.upd-silk { font-size: 8px; }
.upd-dark { color: #3a3628; }
`;
