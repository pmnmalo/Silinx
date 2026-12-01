// Silinx - Board Emulator: the Terasic DE10-Lite drawn as the real board (#6755). Our own drawing, after its user manual
// (its photos, Figure 1-2; its GPIO header and Arduino header, Figures 3-18 and 3-19): the board 97.5 x 80 mm, 9 pixels a
// millimetre (878 x 720), seen from above with its GPIO header JP1 on its top edge; each part where it is, in proportion,
// with its silkscreen's names. Its LEDs, switches, keys and six HEX displays (each a port of its own,
// #6762) the emulator's; under the board, the design's ports on its LEDs, switches and keys.
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART, DE10_ARDUINO } from '/core/circuit-boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';
import { TC, hdr, rings, face7, usbB, mount, tsw, silk, TERASIC_CSS } from './emulator-terasic.js';

// (its size and its headers' pins where the circuit's DE10-Lite has them, #6755: core/circuit-boards.js)
const A = BOARD_ART['de10-lite'], { w: W, h: BH, pitch: P } = A, S = 36, H = BH + S;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// its blue PCB
const C = { pcb: '#1f4f9e', pcb2: '#183f82', edge: '#0d2856' };
// JP1's pin n (its odd pins on the inner row), the Arduino header's place i of row 0 (digital) or 1 (power, analog)
const jp1 = (n) => [A.pin1[0] + Math.floor((n - 1) / 2) * P, A.pin1[1] - (n % 2 ? 0 : P)];
const ard = (row, i) => [A.pin1[0] + (DE10_ARDUINO.dx + i) * P, A.pin1[1] + (DE10_ARDUINO.dy + row * DE10_ARDUINO.rows) * P];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// where its parts are (their centres): LEDR9 (left) .. LEDR0 over SW9 .. SW0 along the bottom edge, right of the six
// HEX displays (HEX5 left); KEY0 over KEY1 on the right; the emulator's power switch by the USB-Blaster port
const COL_X = (i) => 457 + i * 41, LED_Y = 589, SW_Y = 662;
const HEX_X = (i) => 6 + i * 72, HEX_Y = 572;
const KEYS = [[811, 447], [811, 515]];
const POWER = [104, 208];

/** Terasic DE10-Lite: blue PCB. Along its top edge the 2 x 20 GPIO header JP1 (pin 1 left, its odd pins on the inner
 *  row), the JTAG header J1 and the LOAD and CONF LEDs in the corner; under JP1 the Arduino Uno R3 header (its digital
 *  row, holes not fitted), its power and analog row above the LEDs; on the left edge the USB-Blaster port (its 5 V
 *  too), the USB-Blaster's MAX II, the SDRAM, the 5 V header; the MAX 10 in the middle, the accelerometer over it; on the
 *  right edge the VGA connector, KEY0 and KEY1 under it; along the bottom edge HEX5..HEX0 (left), LEDR9..LEDR0 over
 *  SW9..SW0. The board has no power switch (the USB powers it): the emulator's by the USB port, its LED right of it. */
export function de10LiteLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de10LiteArt(board), board, title, clockNote });
  putPlaces(de10LitePlaces(board), { h, put, mkDigit, silk: 'emu-silk tsc-silk', portCls: '', mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing alone (the circuit editor's DE10-Lite too, #6755: web/js/circuit-draw-board.js), its headers' pins where
 *  the circuit's part has them. */
export function de10LiteArt() {
  const top = DE10_ARDUINO.top.map((s, i) => (i === 10 ? null : ard(0, i))).filter(Boolean);
  const bottom = [...range(4, 11), ...range(13, 18)].map((i) => ard(1, i));
  const box = (xys) => { const xs = xys.map((q) => q[0]), y = xys[0][1]; return `<rect x="${Math.min(...xs) - 12}" y="${y - 12}" width="${Math.max(...xs) - Math.min(...xs) + 24}" height="24" fill="none" stroke="${TC.silk}" stroke-width="1.2"/>`; };
  return `
    <defs><linearGradient id="d10pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="8" fill="url(#d10pcb) ${C.pcb}" stroke="${C.edge}" stroke-width="3"/>
    ${mount(43, 28, 15)}${mount(834, 28, 15)}${mount(128, 538, 15)}${mount(730, 538, 15)}
    ${hdr(range(1, 40).map(jp1), P, { m: 0.75, ends: 0.1 })}${silk(A.pin1[0] - 12, A.pin1[1] + 4, '1', { anchor: 'end' })}${silk(662, 52, 'JP1', { anchor: 'start', size: 9 })}${silk(662, 30, 'GPIO', { anchor: 'start' })}
    ${rings([0, 1, 2, 3, 4].flatMap((c) => [[25 + c * P, 98], [25 + c * P, 121]]), 6)}${silk(30, 145, 'J1', { anchor: 'start' })}
    <rect x="60" y="34" width="10" height="6" fill="${TC.white}"/><rect x="96" y="34" width="10" height="6" fill="${TC.white}"/>${silk(65, 56, 'LOAD', { size: 7 })}${silk(101, 56, 'CONF', { size: 7 })}
    ${rings(top, 6.5)}${box(top.slice(0, 10))}${box(top.slice(10))}
    ${rings(bottom, 6.5)}${box(bottom.slice(0, 8))}${box(bottom.slice(8))}
    ${silk(ard(0, 0)[0], ard(0, 0)[1] + 22, 'SCL', { size: 6 })}${silk(ard(0, 1)[0], ard(0, 1)[1] + 22, 'SDA', { size: 6 })}
    ${silk(ard(0, 18)[0], ard(0, 18)[1] + 22, '0', { size: 7 })}${silk(ard(0, 4)[0], ard(0, 4)[1] + 22, '13', { size: 7 })}
    ${usbB(0, 160, 72, 110)}${silk(150, 236, 'USB-BLASTER', { size: 8, rotate: true })}
    ${ic(178, 162, 110, 110, ['MAX II'], 9)}
    ${ic(78, 300, 210, 62, ['SDRAM'], 9)}
    <rect x="8" y="474" width="28" height="50" rx="2" fill="${TC.white}" stroke="#8b8a85"/>${rings([[22, 488], [22, 510]], 5)}${silk(44, 528, 'DC 5V', { size: 7, anchor: 'start' })}
    ${text(318, 300, 'DE10-Lite', { size: 30, weight: '900', fill: TC.silk, rotate: true, family: 'Arial Black, Arial' })}
    ${ic(358, 238, 207, 207, ['MAX 10', '10M50DAF484C7G'], 11)}
    ${ic(386, 166, 28, 44)}${silk(400, 224, 'U7', { size: 7 })}
    ${ic(586, 380, 40, 36)}${ic(660, 238, 30, 24)}
    ${hdr([[613, 306], [636, 306], [613, 329], [636, 329], [613, 352], [636, 352]], P, { m: 0.55 })}
    <rect x="790" y="40" width="88" height="290" rx="3" fill="${TC.metal}" stroke="${TC.metalEdge}"/><rect x="752" y="88" width="56" height="194" rx="4" fill="${TC.black}"/>
    <circle cx="836" cy="64" r="9" fill="#8d939b"/><circle cx="836" cy="306" r="9" fill="#8d939b"/>${silk(742, 185, 'VGA', { size: 10, rotate: true })}
    ${KEYS.map(([x, y]) => tsw(x, y, 50)).join('')}${silk(776, 485, 'KEY0', { size: 8, anchor: 'end' })}${silk(776, 497, 'KEY1', { size: 8, anchor: 'end' })}
    ${Array.from({ length: 6 }, (_, i) => face7(HEX_X(i), HEX_Y, 70, 125)).join('')}
    ${Array.from({ length: 6 }, (_, i) => silk(HEX_X(i) + 35, HEX_Y - 6, `HEX${5 - i}`, { size: 8 })).join('')}
    ${Array.from({ length: 10 }, (_, i) => silk(COL_X(i), LED_Y - 9, `LEDR${9 - i}`, { size: 7 })).join('')}
    ${Array.from({ length: 10 }, (_, i) => silk(COL_X(i), BH - 4, `SW${9 - i}`, { size: 7 })).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, LEDR9
 *  .. LEDR0 over SW9 .. SW0, KEY0 and KEY1, the design's ports under the board (the keys' under each). */
export function de10LitePlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // HEX5..HEX0, the emulator's digits on their faces (#6762)
  for (let i = 0; i < 6; i++) at('digit', HEX_X(i) + 35, HEX_Y + 16.7, { k: 5 - i, part: `hex${5 - i}`, w: 63, h: 91.6 });
  // the emulator's power switch (the board has none), upright, by the USB-Blaster port, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tsc-power'] });
  const n = ledNumbers(board);
  for (let i = 0; i < pinsOf(board, 'led').length; i++) {
    const k = 9 - i, x = COL_X(i);
    at('led', x, LED_Y - 4, { k, num: n.led + k, colour: 'red', cls: 'emu-led tsc-led', w: 12, h: 8 });
    at('sw', x, SW_Y - 31, { k, cls: 'emu-sw bs2-sw d10-sw', w: 26, h: 62 });
    at('port', x, BH + 3, { res: 'led', k, wrap: 'tsc-port' });
    at('port', x, BH + 18, { res: 'sw', k, wrap: 'tsc-port' });
  }
  KEYS.forEach(([x, y], k) => {
    at('btn', x, y - 15, { k, cls: 'emu-btn tsc-btn', w: 30, h: 30, look: 'dark' });
    at('port', x, y + (k ? 27 : -40), { res: 'btn', k, wrap: 'tsc-port' });
  });
  return out;
}
// its parts' look (emulator-terasic.js's, its narrow slide switches), the upright power switch's LED right of it
de10LiteLayout.css = `${POWER_V_CSS}${TERASIC_CSS}
.tsc-power .emu-power-led { left: 22px; top: 4px; }
.d10-sw { width: 26px; height: 62px; }
.d10-sw::after { left: 4px; right: 4px; height: 24px; bottom: 4px; }
.d10-sw.on::after { bottom: 32px; }
.tsc-silk { font-size: 8px; }
`;
