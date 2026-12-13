// Silinx - Board Emulator: the Terasic DE0-CV drawn as the real board (#6755). Our own drawing, after its user manual
// (its photos, Figures 1-2 and 1-3; its GPIO headers, Figure 3-12): the board about 121 x 94 mm (its photo's, scaled by
// its headers' 0.1 inch), 7.5 pixels a millimetre (908 x 705), seen from above with its connectors on its top edge;
// each part where it is, in proportion, with its silkscreen's names. Its LEDs, switches, keys, six HEX displays (#6762) and
// power button the emulator's; its FPGA_RESET key (KEY4, RESET_N: the design's, #8364) and RUN/PROG switch drawn; under the board, the design's
// ports on its LEDs, switches and keys.
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { boardFrame, svgText as text, ic, putPlaces } from './emulator-pcb.js';
import { TC, hdr, rings, face7, usbB, mount, tsw, silk } from './emulator-terasic.js';

// (its size and its GPIO headers' pins where the circuit's DE0-CV has them, #6755: core/circuit-boards.js)
const A = BOARD_ART['de0-cv'], { w: W, h: BH, pitch: P } = A, S = 36, H = BH + S;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// its dark blue PCB
const C = { pcb: '#1d3f74', pcb2: '#16325d', edge: '#0b1d3a' };
// GPIO 0's (JP1, j 0) and GPIO 1's (JP2, j 1) pin n: pin 1 at the top, its odd pins in the left column
const gpio = (j, n) => [A.pin1[0] + (j * 8 + (n % 2 ? 0 : 1)) * P, A.pin1[1] + Math.floor((n - 1) / 2) * P];
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

// where its parts are (their centres): LEDR9 (left) .. LEDR0 over SW9 .. SW0 along the bottom edge, under HEX5..HEX0;
// KEY3 (left) .. KEY0 right of them, KEY4 (FPGA_RESET) after; the power button on the left edge
const COL_X = (i) => 63 + i * 38.7, LED_Y = 611, SW_Y = 664;
const HEX_X = (i) => 62 + i * 60, HEX_Y = 474;
const KEY_X = (i) => 500 + i * 58, KEY_Y = 668;
const POWER = [27, 146];

/** Terasic DE0-CV: dark blue PCB. Along its top edge the 5 V jack J14, the CPLD's ISP header J5, the USB-Blaster port
 *  J13, the VGA connector, the PS/2 connector, the micro SD card slot; on the left edge the red power button, the
 *  USB-Blaster's chips under it, the RUN/PROG switch SW10; the Cyclone V in the middle; the GPIO headers GPIO 0 (JP1)
 *  and GPIO 1 (JP2) upright on the right (pin 1 at the top, their odd pins in the left column); HEX5..HEX0 over
 *  LEDR9..LEDR0 and SW9..SW0 along the bottom edge, the SDRAM, KEY3..KEY0 and KEY4 (FPGA_RESET) right of them. */
export function de0CvLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: de0CvArt(board), board, title, clockNote });
  // (the power button: the emulator's power switch, round and red as the board's; its LED right of it)
  const p = put(mkPower(), POWER[0], POWER[1] - 20);
  p.dataset.part = 'power';
  p.firstChild.classList.add('dcv-power');
  putPlaces(de0CvPlaces(board), { h, put, mkDigit, silk: 'emu-silk tsc-silk', mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing alone (the circuit editor's DE0-CV too, #6755: web/js/circuit-draw-board.js), its GPIO headers' pins where
 *  the circuit's part has them; its power button drawn (the emulator's control over it). */
export function de0CvArt() {
  const diode = (r) => `<rect x="790" y="${198 + r * 27}" width="9" height="15" fill="${TC.black}"/><rect x="808" y="${198 + r * 27}" width="9" height="15" fill="${TC.black}"/>`;
  return `
    <defs><linearGradient id="dcvpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="8" fill="url(#dcvpcb) ${C.pcb}" stroke="${C.edge}" stroke-width="3"/>
    ${mount(22, 18, 13)}${mount(886, 18, 13)}${mount(22, 684, 13)}${mount(886, 684, 13)}${mount(24, 600, 13)}${mount(640, 598, 13)}
    <rect x="45" y="0" width="58" height="112" rx="3" fill="${TC.black}"/><circle cx="74" cy="34" r="16" fill="#2b2b2b" stroke="#555"/><circle cx="74" cy="34" r="5" fill="${TC.metal}"/>
    ${silk(116, 60, 'DC 5V', { size: 7, rotate: true })}${silk(74, 126, 'J14', { size: 7 })}
    <rect x="3" y="122" width="48" height="48" rx="3" fill="${TC.white}" stroke="#8b8a85"/><circle cx="${POWER[0]}" cy="${POWER[1]}" r="18" fill="#d8261c" stroke="#8a120b"/>
    ${hdr(range(0, 9).map((i) => [158 + (i % 2) * P, 33 + Math.floor(i / 2) * P]), P, { m: 0.5 })}${silk(146, 70, 'J5 CPLD ISP', { size: 7, rotate: true })}
    ${usbB(217, 0, 78, 80, 'top')}${silk(256, 96, 'J13', { size: 7 })}${silk(256, 107, 'USB BLASTER', { size: 7 })}
    <rect x="345" y="0" width="218" height="118" rx="4" fill="${TC.black}"/><path d="M382,6 h144 l-14,40 h-116 z" fill="#2a2a2a" stroke="${TC.metal}" stroke-width="3"/>
    <circle cx="368" cy="60" r="11" fill="#8d939b"/><circle cx="540" cy="60" r="11" fill="#8d939b"/>${silk(454, 134, 'VGA', { size: 9 })}${silk(560, 134, 'J9', { size: 7 })}
    <rect x="604" y="0" width="101" height="95" rx="4" fill="${TC.metal}" stroke="${TC.metalEdge}"/><rect x="622" y="10" width="65" height="60" rx="3" fill="#9aa0a7"/>${silk(654, 110, 'J12', { size: 7 })}
    <rect x="733" y="34" width="96" height="106" rx="2" fill="${TC.metal}" stroke="${TC.metalEdge}"/><rect x="745" y="40" width="72" height="20" fill="#2a2a2a"/>${silk(781, 158, 'MICRO SDCARD', { size: 7 })}${silk(820, 152, 'J11', { size: 6, anchor: 'start' })}
    ${ic(222, 222, 52, 52)}${silk(248, 288, 'U5', { size: 7 })}${ic(150, 330, 44, 36)}${ic(78, 380, 44, 56)}
    <rect x="337" y="160" width="30" height="22" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${silk(352, 196, '50 MHz', { size: 7 })}
    ${text(492, 206, 'DE0-CV', { size: 22, weight: '900', fill: TC.silk, family: 'Arial Black, Arial' })}
    ${ic(410, 228, 174, 174, ['CYCLONE V', '5CEBA4F23C7N'], 11)}
    ${ic(345, 240, 40, 40)}${ic(300, 420, 50, 30)}
    ${hdr(range(1, 40).map((n) => gpio(0, n)), P, { m: 0.85, ends: 0.8, long: 'y' })}${hdr(range(1, 40).map((n) => gpio(1, n)), P, { m: 0.85, ends: 0.8, long: 'y' })}
    ${Array.from({ length: 14 }, (_, r) => diode(r)).join('')}${silk(gpio(0, 1)[0] - 14, gpio(0, 1)[1] + 3, '1', { anchor: 'end' })}${silk(gpio(1, 1)[0] - 14, gpio(1, 1)[1] + 3, '1', { anchor: 'end' })}
    ${silk(727, 618, 'GPIO 0', { size: 7 })}${silk(879, 618, 'GPIO 1', { size: 7 })}
    <rect x="14" y="500" width="22" height="56" rx="2" fill="${TC.black}"/><rect x="17" y="504" width="16" height="22" rx="1" fill="#cfd2d6"/>${silk(25, 480, 'SW10', { size: 7 })}${silk(25, 494, 'RUN', { size: 7 })}${silk(25, 568, 'PROG', { size: 7 })}
    ${Array.from({ length: 6 }, (_, i) => face7(HEX_X(i), HEX_Y, 58, 100)).join('')}
    ${Array.from({ length: 6 }, (_, i) => silk(HEX_X(i) + 29, HEX_Y + 112, `HEX${5 - i}`, { size: 7 })).join('')}
    ${Array.from({ length: 10 }, (_, i) => silk(COL_X(i) - 9, LED_Y + 6, `LEDR${9 - i}`, { size: 6, rotate: true })).join('')}
    ${Array.from({ length: 10 }, (_, i) => silk(COL_X(i), BH - 3, `SW${9 - i}`, { size: 6 })).join('')}
    ${silk(539, 498, 'SDRAM')}${ic(469, 505, 141, 72)}
    ${Array.from({ length: 4 }, (_, i) => tsw(KEY_X(i), KEY_Y, 48)).join('')}${Array.from({ length: 4 }, (_, i) => silk(KEY_X(i), BH - 3, `KEY${3 - i}`, { size: 6 })).join('')}
    ${tsw(767, 676, 28)}${silk(767, 655, 'KEY4', { size: 6 })}${silk(767, BH - 3, 'FPGA_RESET', { size: 6 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): LEDR9 .. LEDR0 over
 *  SW9 .. SW0, KEY3 .. KEY0, KEY4 (RESET_N, #8364), the design's ports under the board. */
export function de0CvPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // HEX5..HEX0, the emulator's digits on their faces (#6762)
  for (let i = 0; i < 6; i++) at('digit', HEX_X(i) + 29, HEX_Y + 12.2, { k: 5 - i, part: `hex${5 - i}`, w: 52, h: 75.6 });
  const n = ledNumbers(board);
  for (let i = 0; i < pinsOf(board, 'led').length; i++) {
    const k = 9 - i, x = COL_X(i);
    at('led', x, LED_Y - 4, { k, num: n.led + k, colour: 'red', cls: 'emu-led tsc-led', w: 12, h: 8 });
    at('sw', x, SW_Y - 28, { k, cls: 'emu-sw bs2-sw dcv-sw', w: 24, h: 56 });
    at('port', x, BH + 3, { res: 'led', k, wrap: 'tsc-port' });
    at('port', x, BH + 18, { res: 'sw', k, wrap: 'tsc-port' });
  }
  for (let i = 0; i < pinsOf(board, 'btn').length; i++) {
    const k = 3 - i;
    at('btn', KEY_X(i), KEY_Y - 15, { k, cls: 'emu-btn tsc-btn', w: 30, h: 30, look: 'dark' });
    at('port', KEY_X(i), BH + 3, { res: 'btn', k, wrap: 'tsc-port' });
  }
  // KEY4 (FPGA_RESET: RESET_N, active low), a smaller key, right of them (#8364)
  if (pinsOf(board, 'reset_n').length) {
    at('btn', 767, 676 - 9, { k: 0, res: 'reset_n', part: 'reset_n', cls: 'emu-btn tsc-btn dcv-key4', w: 18, h: 18, look: 'dark' });
    at('port', 767, BH + 3, { res: 'reset_n', k: 0, wrap: 'tsc-port' });
  }
  return out;
}
// its slide switches, narrower than the DE10-Lite's; its power button round and red, its LED right of it
de0CvLayout.css = `
.dcv-sw { width: 24px; height: 56px; }
.dcv-sw::after { left: 4px; right: 4px; height: 22px; bottom: 4px; }
.dcv-sw.on::after { bottom: 28px; }
.dcv-power .emu-power-sw { width: 34px; height: 34px; border-radius: 50%; background: radial-gradient(#ff6a5a, #b0170c); border: 1px solid #6a0c06; }
.dcv-power .emu-power-sw::after { display: none; }
.dcv-power.on .emu-power-sw { background: radial-gradient(#e04a3a, #8a120b); }
.tsc-btn.dcv-key4 { width: 18px; height: 18px; }
`;
