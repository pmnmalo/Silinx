// Silinx - Board Emulator: RealDigital's Urbana drawn as the real board (#6643). Our own drawing, after the board's photo and
// its reference manual: each part where it is, in proportion (1100 x 1120), with its silkscreen names (black on white boxes,
// as on the board; the parts' FPGA pins beside them). The HDMI and audio outputs, the SD card, the USB host port, the DDR3,
// the Bluetooth module, the microphone, the potentiometer, the joystick and servo headers and PROG are drawn, not wired.
import { boardFrame, svgText as text, ic, putPlaces } from './emulator-pcb.js';
import { RD_CSS, rdBoard, rdTag as tag, rdTact, rdUsb, rdPins, rdFpga, rdDisplaysArt, rdSwitchesArt, rdRowPlaces, rdDigitPlaces, rdButtonPlaces, rdRgbArt, rdRgbPlaces } from './emulator-realdigital.js';

const W = 1100, H = 1120;
// where the parts are (their centres)
const POWER = [1028, 120];                                     // SW16, lying (ON left)
const LX = (i) => 127 + i * 54.6, LY = 952;                    // LD15 (left) .. LD0
const SX = LX, SY = 1036, SW = { w: 50, h: 96, cls: 'ub-sw' };               // SW15 (left) .. SW0, under their LEDs
const DIG = [330, 394, 457, 521, 589, 652, 716, 780], DIG_Y = 795, DW = 48, DH = 72;   // DISP1's AN3..AN0, DISP2's
const BTNS = [[3, 262, 889], [2, 390, 889], [1, 684, 889], [0, 811, 889]], BS = 40;    // BTN3 BTN2 .. BTN1 BTN0
const RGB = [['rgb1', 'RGB1', 487, 889], ['rgb0', 'RGB0', 585, 889]];

/** RealDigital Urbana: black PCB. The top edge: the audio jack, the SD card, the HDMI output, the PROG UART micro-USB, the
 *  power select jumpers and the EXTPWR USB-C, the power switch SW16 (lying) under it in the right corner; the FTDI, the
 *  PROM CONFIG jumper J14, PROG, DONE and INIT, the regulators' coils on the right; the Bluetooth module, its reset and
 *  the microphone on the left; the Spartan-7 and the DDR3 in the middle, the USB host port on the right edge; the Pmod+
 *  header (PMODB over PMODA, JAB between them) on the left edge; Urbana, then DISP1 and DISP2; BTN3, BTN2, RGB1,
 *  RGB0, BTN1, BTN0 in a row; the servo headers, the potentiometer and the joystick header on the right; LD15..LD0 over
 *  the slide switches SW15..SW0 along the bottom edge. */
export function urbanaLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const { put, wrap } = boardFrame({ h, W, H, art: urbanaArt(board), board, title, clockNote });
  putPlaces(urbanaPlaces(board), { h, put, silk: 'emu-silk rd-silk', portCls: 'rd-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  return wrap;
}

/** Its drawing (the Circuit editor's part's too, #6883). */
export function urbanaArt(board) {
  const coil = (x, y, t) => `<rect x="${x - 24}" y="${y - 24}" width="48" height="48" rx="3" fill="#8f8f8f"/>${text(x, y + 4, t, { size: 11, fill: '#333' })}`;
  return `
    ${rdBoard(W, H)}
    <rect x="80" y="0" width="56" height="110" rx="3" fill="#1c1c1c" stroke="#444"/><circle cx="108" cy="30" r="12" fill="#444"/>${tag(50, 34, 'AUDIO', 8)}${tag(50, 47, 'OUT', 8)}
    <rect x="222" y="0" width="112" height="140" rx="2" fill="#a9abae" stroke="#6b7079"/><rect x="240" y="40" width="76" height="80" fill="#c9cbcf"/>${tag(270, 154, 'SD CARD', 8)}
    <rect x="412" y="0" width="120" height="74" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="428" y="6" width="88" height="28" rx="2" fill="#1a1a1a"/>${tag(382, 70, 'HDMI', 8)}${tag(382, 83, 'OUT', 8)}
    ${ic(418, 96, 86, 56, [], 8)}
    ${rdUsb(679)}${tag(602, 70, 'PROG UART', 8)}${tag(602, 83, 'USB PWR', 8)}
    ${rdPins(800, 30, 2, 14, 3)}${tag(820, 16, 'EXT CTRL', 7)}${tag(752, 34, 'POR B', 7)}${tag(882, 34, 'PROG B', 7)}${tag(750, 62, 'USB', 7)}${tag(890, 62, 'EXTPWR', 7)}${tag(820, 92, 'PWR SEL', 6)}
    ${rdUsb(968, 64)}${tag(1050, 48, 'EXTPWR', 8)}
    <rect x="${POWER[0] - 44}" y="${POWER[1] - 26}" width="88" height="52" rx="2" fill="#1c1c1c"/>${tag(1004, 162, 'ON', 8)}${tag(1050, 162, 'OFF', 8)}${text(1082, 88, 'SW16', { size: 7, weight: 'normal' })}
    ${ic(640, 112, 76, 76, [], 8)}${tag(758, 172, 'TX', 6)}${tag(758, 184, 'RX', 6)}
    <rect x="556" y="122" width="38" height="22" fill="#1c1c1c"/>${tag(575, 160, 'PROM', 6)}${tag(575, 170, 'CONFIG', 6)}
    ${rdTact(536, 274, 36)}${tag(536, 250, 'PROG', 7)}
    <rect x="636" y="282" width="10" height="7" fill="#e8e3c8"/>${tag(640, 262, 'DONE', 6)}<rect x="700" y="282" width="10" height="7" fill="#e8e3c8"/>${tag(705, 262, 'INIT', 6)}
    ${coil(830, 213, '1R0')}${coil(1005, 213, '2R2')}${coil(1005, 312, '2R2')}${coil(1015, 438, '1R0')}
    ${rdTact(30, 292, 34)}${tag(32, 266, 'BLE RST', 6)}
    ${rdPins(48, 330, 1, 18, 6)}${tag(124, 300, 'GND', 6)}${tag(150, 300, '3V3', 6)}${text(166, 334, 'J8', { size: 7, weight: 'normal' })}
    ${rdPins(197, 370, 2, 14, 1)}${tag(200, 414, 'NFC', 6)}
    <rect x="22" y="366" width="128" height="94" rx="3" fill="#d8d8d4" stroke="#888"/>${text(86, 418, 'BLE', { size: 12, fill: '#333' })}${tag(190, 484, 'BLE', 9)}
    ${tag(48, 488, 'PAIR', 6)}${tag(48, 500, 'DATA', 6)}<rect x="176" y="438" width="20" height="14" fill="#cfd1d4"/>${tag(255, 458, 'MIC', 8)}
    ${tag(260, 548, 'POWER', 6)}${tag(260, 558, 'SUPPLY', 6)}${tag(260, 568, 'STATUS', 6)}
    ${['PWR IN', 'MAIN', 'DDR', '2V5'].map((t, i) => `<rect x="228" y="${582 + i * 16}" width="10" height="7" fill="#8acb4a"/>${tag(270, 590 + i * 16, t, 6)}`).join('')}
    ${rdFpga(board, 536, 502, 112)}
    <rect x="690" y="440" width="82" height="120" rx="2" fill="#2a2a2a" stroke="#4a4a4a"/>${text(731, 504, 'DDR3', { size: 9, fill: '#bbb' })}
    <rect x="975" y="490" width="122" height="120" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="995" y="516" width="100" height="68" fill="#8d939b"/>${tag(922, 494, 'USB', 8)}${tag(922, 507, 'HOST', 8)}${tag(930, 636, 'USB FAULT', 6)}
    <rect x="0" y="552" width="56" height="326" rx="2" fill="#1c1c1c"/>${rdPins(68, 570, 15, 21)}${tag(30, 544, 'PMODB', 9)}${tag(30, 893, 'PMODA', 9)}
    ${tag(118, 573, '3V3', 6)}${tag(118, 594, 'GND', 6)}${tag(118, 762, '3V3', 6)}${tag(118, 783, 'GND', 6)}
    ${text(560, 684, 'Urbana', { size: 42, weight: 'normal' })}
    ${rdPins(926, 728, 3, 20, 1)}${rdPins(972, 728, 3, 20, 4)}${tag(876, 716, 'GND', 6)}${tag(876, 736, 'VS', 6)}${tag(876, 756, '5V0', 6)}${tag(1046, 676, 'SERVOS', 8)}
    <circle cx="1046" cy="848" r="24" fill="#c8b98a"/><circle cx="1046" cy="848" r="10" fill="#555"/>${tag(1044, 892, 'POT', 8)}
    ${rdPins(1069, 948, 5, 21, 1)}${['1V0', 'VERT', 'HORZ', 'SEL', 'GND'].map((t, i) => tag(1036, 951 + i * 21, t, 6)).join('')}${tag(1054, 1060, 'JSTICK', 8)}
    ${rdDisplaysArt(DIG, DIG_Y, DW, DH)}
    ${BTNS.map(([, x, y]) => rdTact(x, y, BS)).join('')}
    ${rdRgbArt(RGB)}
    ${rdSwitchesArt(SX, SY, SW.w, SW.h)}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, LD15..LD0
 *  over SW15..SW0, the 8 digits, the buttons, each named with its FPGA pin, RGB1 and RGB0 (#8363). */
export function urbanaPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0] - 22, POWER[1] - 8, { cls: ['ub-power'], flat: true, dx: 22, onLeft: true });   // (lying on the bench too, ON left, #8452)
  rdRowPlaces(board, at, { lx: LX, ly: LY, sx: SX, sy: SY, sw: SW });
  rdDigitPlaces(board, at, DIG, DIG_Y, DW, DH);
  rdButtonPlaces(board, at, BTNS, BS);
  out.push(...rdRgbPlaces(board, RGB));
  return out;
}
// its parts' look: the lying power switch (its LED by it), the tall switches in their housings
urbanaLayout.css = `${RD_CSS}
.ub-power .emu-power-led { margin-left: 4px; }
.emu-sw.ub-sw { width: 42px; height: 88px; }
.emu-sw.ub-sw::after { height: 36px; }
.emu-sw.ub-sw.on::after { bottom: 48px; }
`;
