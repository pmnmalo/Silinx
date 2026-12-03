// Silinx - Board Emulator: RealDigital's Boolean Board drawn as the real board (#6643). Our own drawing, after the board's
// photo and its reference manual: each part where it is, in proportion (5 x 3.5 inches, 1000 x 700 at 0.1 inch a 20), with
// its silkscreen names (black on white boxes, as on the board; the parts' FPGA pins beside them). The HDMI and audio
// outputs, the Bluetooth module, the potentiometer, the servo headers and PROG are drawn, not wired.
import { holes4, boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';
import { RD_CSS, rdBoard, rdTag as tag, rdTact, rdUsb, rdPins, rdFpga, rdDisplaysArt, rdSwitchesArt, rdRowPlaces, rdDigitPlaces, rdButtonPlaces, rdRgbArt, rdRgbPut } from './emulator-realdigital.js';

const W = 1000, H = 700;
// where the parts are (their centres)
const POWER = [104, 64];
const LX = (i) => 162 + i * 45.6, LY = 562;                 // LD15 (left) .. LD0
const SX = LX, SY = 630, SW = { w: 38, h: 64, cls: 'bl-sw' };             // SW15 (left) .. SW0, under their LEDs
const DIG = [172, 224, 277, 329, 412, 465, 517, 569], DIG_Y = 478, DW = 36, DH = 54;   // DISP1's AN3..AN0, DISP2's
const BTNS = [[0, 736, 432], [1, 804, 432], [2, 736, 494], [3, 804, 494]], BS = 34;    // BTN0 BTN1 / BTN2 BTN3
const RGB = [['rgb0', 'RGB0', 866, 424], ['rgb1', 'RGB1', 866, 490]];
// a Pmod+ header (2 x 15 through-holes, 0.1 inch apart) on the left or the right edge, its two Pmods' names
// its QR code (a pattern of its own: drawn, not the board's), its top-left corner (x, y)
const qr = (x, y) => `<rect x="${x}" y="${y}" width="138" height="138" fill="#f2f2f2"/>`
  + Array.from({ length: 36 }, (_, i) => ((i * 7) % 5 < 2 ? `<rect x="${x + 10 + (i % 6) * 20}" y="${y + 10 + Math.floor(i / 6) * 20}" width="18" height="18" fill="#111"/>` : '')).join('');
// (both on the 0.1 inch grid of the left one's pins, 45 columns apart, the Circuit editor's part's pins on them, #6883:
// core/circuit-boards.js RD_PMODS; their 3V3 and GND by their ends' rows)
const pmodPlus = (right, top, bottom) => {
  const x = right ? 14 + 45 * 20.6 : 14, row = (r) => 368 + r * 20.6 + 1.5;
  return `<rect x="${x}" y="356" width="44" height="320" rx="2" fill="#1c1c1c"/>${rdPins(x + 12, 368, 15, 20.6)}`
    + tag(right ? W - 50 : 50, 348, top, 8) + tag(right ? W - 50 : 50, 690, bottom, 8)
    + tag(right ? W - 90 : 90, row(0), '3V3', 6) + tag(right ? W - 90 : 90, row(1), 'GND', 6) + tag(right ? W - 90 : 90, row(14), '3V3', 6) + tag(right ? W - 90 : 90, row(13), 'GND', 6);
};

/** RealDigital Boolean Board: black PCB. The top edge: the power switch SW16 (its PWR LED LD22) in the left corner, the
 *  regulators' coils, the EXTP micro-USB, the power select jumper J15, the PROG UART micro-USB, the HDMI output and the
 *  audio jack; the potentiometer and the Bluetooth module on the left, the QR code, "Boolean" and the Spartan-7 in the
 *  middle, the servo headers, DONE, PROG and the mode jumper J13 on the right; the Pmod+ headers on the left (PMODB over
 *  PMODA) and right (PMODC over PMODD) edges; DISP1 and DISP2, the buttons BTN0..BTN3 in a square and RGB0, RGB1 in a
 *  row under them; LD15..LD0 over the slide switches SW15..SW0 along the bottom edge. */
export function booleanLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: booleanArt(board), board, title, clockNote });
  putPlaces(booleanPlaces(board), { h, put, silk: 'emu-silk rd-silk', portCls: 'rd-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  rdRgbPut(board, RGB, { mkLed, put });
  return wrap;
}

/** Its drawing (the Circuit editor's part's too, #6883). */
export function booleanArt(board) {
  return `
    ${rdBoard(W, H)}
    ${holes4(W, H)}
    <rect x="${POWER[0] - 22}" y="28" width="44" height="72" rx="2" fill="#1c1c1c"/>${tag(66, 34, 'ON', 8)}${tag(66, 102, 'OFF', 8)}${tag(56, 72, 'PWR', 6)}${text(130, 24, 'SW16', { size: 7, weight: 'normal' })}
    ${[[219, 56], [219, 134], [350, 134]].map(([x, y]) => `<rect x="${x - 20}" y="${y - 20}" width="40" height="40" rx="3" fill="#8f8f8f"/>`).join('')}
    ${text(219, 60, '2R2', { size: 10, fill: '#333' })}${text(219, 138, '2R2', { size: 10, fill: '#333' })}${text(350, 138, '1R0', { size: 10, fill: '#333' })}
    ${rdUsb(392)}${tag(354, 32, 'EXTP', 8)}
    <rect x="474" y="28" width="22" height="30" fill="#1c1c1c"/><rect x="476" y="40" width="18" height="16" rx="2" fill="#2a6fd1"/>${tag(463, 58, 'EXTP', 6)}${tag(503, 58, 'USB', 6)}${text(486, 76, 'J15', { size: 7, weight: 'normal' })}
    ${rdUsb(560)}${tag(615, 36, 'PROG', 7)}${tag(615, 48, 'UART', 7)}${tag(615, 60, 'PWR', 7)}
    <rect x="670" y="0" width="100" height="70" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="684" y="6" width="72" height="26" rx="2" fill="#1a1a1a"/>${tag(808, 34, 'HDMI', 8)}${tag(808, 47, 'OUT', 8)}
    <rect x="862" y="0" width="44" height="82" rx="3" fill="#1c1c1c" stroke="#444"/><circle cx="884" cy="24" r="10" fill="#444"/>${tag(940, 52, 'AUDIO', 7)}${tag(940, 64, 'OUT', 7)}
    ${ic(536, 106, 62, 62, [], 8)}${ic(670, 90, 66, 36, [], 8)}${text(567, 182, 'IC4', { size: 7, weight: 'normal' })}
    ${tag(624, 154, 'TX', 6)}${tag(624, 166, 'RX', 6)}
    <circle cx="56" cy="148" r="20" fill="#c8b98a"/><circle cx="56" cy="148" r="9" fill="#555"/>${tag(118, 168, 'POT', 8)}
    <rect x="24" y="222" width="96" height="66" rx="3" fill="#d8d8d4" stroke="#888"/>${text(72, 258, 'BLE', { size: 10, fill: '#333' })}${tag(162, 316, 'BLE', 9)}
    ${rdTact(232, 222)}${tag(232, 196, 'BLE RST', 6)}
    ${qr(240, 248)}
    ${text(504, 216, 'Boolean', { size: 30, weight: 'normal', family: 'Georgia, serif' })}
    ${rdFpga(board, 504, 300, 104)}${text(504, 366, 'IC7', { size: 7, weight: 'normal' })}
    ${rdPins(842, 248, 3, 18, 1)}${rdPins(892, 248, 3, 18, 4)}${tag(812, 252, 'GND', 6)}${tag(812, 270, 'VS', 6)}${tag(812, 288, '5V0', 6)}${tag(930, 234, 'SERVO', 8)}
    <rect x="770" y="276" width="10" height="7" fill="#e8e3c8"/>${tag(778, 268, 'DONE', 6)}
    ${rdTact(778, 354)}${tag(778, 330, 'PROG', 7)}
    <rect x="658" y="330" width="22" height="40" fill="#1c1c1c"/><rect x="660" y="332" width="18" height="18" rx="2" fill="#2a6fd1"/>${tag(706, 340, 'JTAG', 6)}${tag(706, 362, 'PROM', 6)}${text(669, 324, 'J13', { size: 7, weight: 'normal' })}
    ${pmodPlus(false, 'PMODB', 'PMODA')}${pmodPlus(true, 'PMODC', 'PMODD')}
    ${rdDisplaysArt(DIG, DIG_Y, DW, DH)}
    ${BTNS.map(([, x, y]) => rdTact(x, y, BS)).join('')}
    ${rdRgbArt(RGB)}
    ${rdSwitchesArt(SX, SY, SW.w, SW.h)}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, LD15..LD0
 *  over SW15..SW0, the 8 digits, the buttons, each named with its FPGA pin (its RGB LEDs the layout's). */
export function booleanPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'rd-power'] });
  rdRowPlaces(board, at, { lx: LX, ly: LY, sx: SX, sy: SY, sw: SW });
  rdDigitPlaces(board, at, DIG, DIG_Y, DW, DH);
  rdButtonPlaces(board, at, BTNS, BS);
  return out;
}
// its parts' look: the upright power switch (its PWR LED left of it), the switches in their housings
booleanLayout.css = `${POWER_V_CSS}${RD_CSS}
.rd-power .emu-power-led { left: -52px; top: 20px; width: 8px; height: 6px; border-radius: 0; }
.emu-sw.bl-sw { width: 30px; height: 56px; }
.emu-sw.bl-sw::after { height: 22px; }
.emu-sw.bl-sw.on::after { bottom: 30px; }
`;
