// Silinx - Board Emulator: Lattice's Certus-NX Versa Evaluation Board drawn as the real board (#9212, #5636). Our own
// drawing, after the board's photo in Lattice's user guide FPGA-EB-02032 (1.2, Fig. 2.1): a PCI Express card seen from above,
// landscape, its size measured on the photo by its Pmods' 0.1 inch pitch (about 168 x 99 mm, its bracket's tabs and its gold
// edge under it), 7 pixels a millimetre; each part where it is, as it is turned, with its silkscreen's names. The examples'
// display (or VGA), LEDs and switches SW4..SW7 on its Pmods (top edge), as the board's data has them (core/boards-machxo.js).
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { svgText as text, ic, gridXY } from './emulator-pcb.js';

// its colours: the black PCB, its white silkscreen, the gold pads, the black connectors, the metal parts
const C = { pcb: '#151515', pcb2: '#0c0c0c', edge: '#000', silk: '#f1f1f1', gold: '#d2b45a', hole: '#2a2410', black: '#1d1d1d', metal: '#c3c7cd', rim: '#6b7079', dark: '#55595f', face: '#8f9aa3', cap: '#b48a5a' };
const A = BOARD_ART['certus-nx-versa'], P = A.pitch;
// its outline: the card's left, right, top and bottom edges, its tabs' bottom and its gold edge's
const L = 18, R = 1197, T = 4, B = 696, TAB = 752, GOLD = 784;

const pad = (x, y, first = false) => `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="${first ? 1 : 6}" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="2.6" fill="${C.hole}"/>`;
const tag = (x, y, t, o = {}) => text(x, y, t, { size: 7, weight: 'normal', ...o });
const box = (x, y, w, h, fill, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${extra}/>`;
// a 2-pin jumper (upright when `down`), its silkscreen's name beside it
const jumper = (x, y, name, down = true) => box(x - 9, y - 9, down ? 18 : 36, down ? 36 : 18, C.black, 'stroke="#000"')
  + [0, 1].map((i) => box(x - 2 + (down ? 0 : i * P), y - 2 + (down ? i * P : 0), 4, 4, C.gold)).join('') + tag(x + (down ? 0 : 9), y - 13, name, { size: 6 });
// a small LED of the board's status, not the FPGA's
const smd = (x, y) => box(x - 4, y - 7, 8, 14, C.silk, 'stroke="#777" stroke-width="0.5"') + box(x - 3, y - 3, 6, 6, '#e8dfae');

// a Pmod (2 x 6, right-angle, its opening on the top edge): pins 1–6 left to right in its inner row, 7–12 over them, `dx`
// its pin 1's column (core/circuit-boards.js VERSA_PMODS)
function pmod(name, label, dx) {
  const [x0, y0] = gridXY(A, dx, 0), [x1, y1] = gridXY(A, dx + 5, -1);
  const pins = [0, 1].map((row) => [0, 1, 2, 3, 4, 5].map((i) => { const [x, y] = gridXY(A, dx + i, -row); return pad(x, y, !row && !i); }).join('')).join('');
  return `${box(x0 - 14, 1, x1 - x0 + 25, 58, C.black, 'rx="1" stroke="#000"')}${[0, 1, 2, 3, 4, 5].map((i) => box(x0 + i * P - 2, 59, 4, y1 - 59, C.gold)).join('')}${pins}`
    + `<path d="M${x0 - 6},${y0 + 18} h12 l-6,-9 z" fill="none" stroke="${C.silk}"/>${tag(x0 + 38, y0 + 18, name)}${text(x0 + 38, y0 + 28, label, { size: 8 })}`;
}

// where its own parts are: the LEDs' row (D18 left), the DIP switch's positions (1 at the top, ON at its right), the buttons
const LED_X = (k) => 703 + k * 12.65, LED_Y = 110;
const DIP = [727, 12, 46, 79], DIP_Y = (k) => 24 + k * 18;
const BTN_Y = 54, BUTTONS = [['SW6', 'CAM_RST', 836], ['SW2', 'PUSHBUTTON3', 899], ['SW3', 'PUSHBUTTON1', 962], ['SW5', 'PUSHBUTTON2', 1026], ['SW4', 'PROGRAM', 1089]];
const BTN_X = Object.fromEntries(BUTTONS.map(([, t, x]) => [t, x]));
const FACE = [126, 50, 50, 56];   // (the digit D36's)

const outline = `M${L + 6},${T} H${R - 6} Q${R},${T} ${R},${T + 6} V${B} H475 V${GOLD - 4} L471,${GOLD} H429 L425,${GOLD - 4} V734 Q418,722 411,734 V${GOLD - 4} L407,${GOLD} H337 L333,${GOLD - 4} V708 Q320,686 308,708 V${TAB} H251 V${B} H125 V${TAB} H${L + 2} V${B} H${L} V${T + 6} Q${L},${T} ${L + 6},${T} Z`;
const holes = [[70, 119], [1154, 43], [72, 718], [1154, 570]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="22" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="11" fill="#050505"/>`).join('');
const pads = [[336, 11], [428, 7]].map(([x, n]) => Array.from({ length: n }, (_, i) => box(x + i * 6.6, 743, 5, GOLD - 746, C.gold)).join('')).join('');

// a button's two pairs of legs and its names; an inductor of the three supplies' (each its converter over it)
const tactBase = ([sw, t, bx]) => [-16, 16].map((o) => box(bx + o - 5, BTN_Y - 32, 10, 64, C.metal)).join('') + tag(bx - 4, BTN_Y + 46, sw) + tag(bx + 32, BTN_Y + 24, t, { size: 6, anchor: 'start', rotate: true });
const SUPPLIES = [187, 329, 471];
const coil = (x, y) => box(x - 21, y - 21, 42, 42, C.dark, 'rx="7" stroke="#222"') + `<circle cx="${x}" cy="${y}" r="16" fill="#111"/>` + tag(x, y + 3, '4R7', { fill: '#aaa' });

// its top edge: the ground pads, the digit's package (its face; its digit the places'), the Pmods, the DIP switch, the LEDs'
// names, the buttons' bodies
function topEdge() {
  const [x, y, w, h] = FACE, [dx, dy, dw, dh] = DIP;
  return `${text(70, 26, 'GND', { size: 9 })}<circle cx="67" cy="42" r="6" fill="${C.gold}"/><circle cx="105" cy="70" r="10" fill="${C.gold}" stroke="${C.silk}"/>${text(104, 94, 'GND', { size: 9 })}
    ${[0, 1, 2, 3, 4].map((i) => box(x + 2 + i * 10, y - 17, 6, 90, C.metal)).join('')}${box(x, y, w, h, C.face, 'stroke="#5f6266"')}<circle cx="173" cy="26" r="3" fill="${C.silk}"/>${tag(190, 82, 'D36', { rotate: true })}
    ${pmod('J8', 'PMOD2', 0)}${pmod('J5', 'PMOD0', 9)}${pmod('J6', 'PMOD1', 18)}
    ${[0, 1, 2, 3].map((k) => box(dx - 12, DIP_Y(k) - 3, dw + 26, 7, C.metal)).join('')}${box(dx, dy, dw, dh, C.black, 'stroke="#000"')}
    ${[0, 1, 2, 3].map((k) => tag(dx + 6, DIP_Y(k) + 3, `${k + 1}`)).join('')}${text(dx + dw - 3, dy + 18, 'ON', { size: 7, rotate: true })}${tag(dx - 16, 62, 'SW10', { rotate: true })}${text(dx + dw + 13, 11, 'ON', { size: 6 })}
    ${Array.from({ length: 8 }, (_, k) => tag(LED_X(k) + 2, LED_Y + 28, `D${18 + k}`, { size: 6, rotate: true })).join('')}
    ${BUTTONS.map((b) => tactBase(b)).join('')}
    ${box(BTN_X.PROGRAM - 21, BTN_Y - 21, 42, 42, C.black, 'rx="2" stroke="#000"')}<circle cx="${BTN_X.PROGRAM}" cy="${BTN_Y}" r="13" fill="#2f6fd6"/>`;
}

// its left edge: the Ethernet jacks and their PHYs, the mini USB, the FTDI, the JTAG and the configuration's headers
function leftArt() {
  const jack = (y, name) => box(2, y, 155, 112, C.metal, `rx="2" stroke="${C.rim}"`) + text(52, y + 60, 'WE', { size: 12, fill: C.dark, rotate: true }) + tag(72, y + 60, '7498111001', { fill: C.dark, rotate: true })
    + Array.from({ length: 10 }, (_, i) => box(157, y + 12 + i * 9.5, 22, 4, C.metal)).join('') + tag(128, y - 6, name);
  const row = (x, y, n, one = true) => Array.from({ length: n }, (_, i) => pad(x + i * P, y, one && !i)).join('');
  return `${jack(166, 'J50')}${jack(332, 'J51')}${ic(240, 181, 70, 69, ['DP83867IR'], 8)}${tag(320, 178, 'U9')}${ic(249, 350, 53, 53, ['DP83867E'], 7)}${tag(240, 386, 'U8')}
    ${jumper(208, 130, 'JP24', false)}${jumper(279, 316, 'JP216', false)}${box(220, 292, 38, 24, C.dark, `rx="2" stroke="${C.rim}"`)}${box(228, 435, 38, 23, C.dark, `rx="2" stroke="${C.rim}"`)}
    ${box(8, 546, 72, 74, C.metal, `rx="3" stroke="${C.rim}"`)}${box(8, 562, 22, 42, C.dark)}${tag(70, 634, 'J2')}
    ${box(95, 517, 23, 19, C.metal, 'stroke="#b0893f"')}${tag(123, 514, 'X1', { size: 6 })}${text(149, 531, 'FTDI', { size: 13 })}${ic(129, 549, 68, 68, ['FTDI', 'FT2232HL'], 8)}${tag(187, 542, 'U1')}
    ${jumper(56, 477, 'JP7')}${jumper(126, 477, 'JP5')}${jumper(160, 477, 'JP6')}${jumper(224, 477, 'JP8')}${jumper(255, 477, 'JP9')}${jumper(326, 477, 'JP10')}${jumper(57, 527, 'JP4', false)}
    ${jumper(224, 531, 'JP3')}${jumper(255, 531, 'JP12')}${jumper(326, 531, 'JP11')}${jumper(236, 578, '', false)}${jumper(236, 602, '', false)}${tag(276, 584, 'TXD_UART', { size: 6, anchor: 'start' })}${tag(276, 600, 'RXD_UART', { size: 6, anchor: 'start' })}${jumper(216, 630, 'JP2')}${jumper(52, 676, 'JP1', false)}${jumper(386, 658, 'JP23')}
    ${['X2', 'X5', 'X12', 'X4'].map((t, i) => box(i < 2 ? 275 : 345, 486 + (i % 2) * 54, 18, 20, C.dark, `stroke="${C.rim}"`) + tag(i < 2 ? 286 : 356, 482 + (i % 2) * 54, t, { size: 6 })).join('')}
    ${row(100, 675, 8)}${['3V3', 'TDO', 'TDI', '', '', 'TMS', 'GND', 'TCK'].map((t, i) => t && tag(100 + i * P, 692, t, { size: 6 })).join('')}${tag(88, 660, 'J1')}
    ${row(253, 676, 7)}${row(253, 676 - P, 7, false)}${tag(367, 694, 'J3')}${tag(320, 694, 'DQ0 DQ1 DQ3 DQ2', { size: 6 })}`;
}

// its middle: the DDR3 memory, the FPGA, the flash, the board's name, the cameras' connectors, the jumpers of its supplies
function middle(board) {
  return `${ic(412, 403, 98, 57, ['Micron', 'DDR3'], 8)}${tag(402, 436, 'U6')}
    ${box(406, 523, 112, 112, 'none', `stroke="${C.silk}"`)}${ic(412, 529, 100, 100, ['LATTICE', (board.device?.part || 'lfd2nx-40').toUpperCase(), '8BG256C'], 11)}${tag(462, 518, 'U3')}
    ${ic(302, 600, 37, 37)}${tag(320, 648, 'U26')}
    ${text(545, 630, 'LATTICE', { size: 27, anchor: 'start', weight: '900' })}${text(552, 646, 'SEMICONDUCTOR.', { size: 11, anchor: 'start' })}
    ${text(532, 668, 'Certus-NX Versa Evaluation Board REV B', { size: 8, anchor: 'start', weight: 'normal' })}${tag(610, 678, 'P/N:LFD2NX-VERSA-EVN')}${tag(608, 689, 'Copyright ©2020 Made in TW')}
    ${box(630, 325, 65, 90, 'none', `stroke="${C.silk}"`)}${box(641, 335, 46, 72, C.cap)}${box(632, 448, 62, 17, C.black, `stroke="${C.metal}"`)}${tag(662, 487, 'CN1')}${box(726, 446, 46, 20, C.black, `stroke="${C.metal}"`)}${tag(746, 490, 'CN3')}
    ${[411, 501, 592, 681].flatMap((x) => [183, 260].map((y) => ic(x - 14, y - 9, 28, 18) + box(x - 16, y - 50, 13, 20, C.cap))).join('')}
    ${[['J24', 824, 145], ['J21', 887, 145], ['J25', 950, 145], ['J47', 980, 127], ['J37', 1000, 191], ['J43', 777, 211], ['J40', 882, 211], ['J28', 759, 322], ['J30', 808, 322], ['J22', 871, 322], ['J29', 921, 322], ['J23', 971, 322], ['J44', 1000, 330],
    ['J19', 855, 392], ['J46', 926, 411], ['J31', 972, 411], ['J20', 797, 469], ['J18', 869, 469], ['J32', 942, 469], ['J41', 1000, 479]].map(([n, x, y]) => jumper(x, y, n)).join('')}${jumper(753, 286, 'J16', false)}${jumper(907, 286, 'J48', false)}
    ${box(800, 523, 107, 36, '#ededed')}`;
}

// its right part: the supplies' inductors, the power LEDs (the board's), the fuse, the 12 V jack
function rightArt() {
  const smdLed = (y, x0, names, d0) => names.map((t, i) => smd(x0 + i * 21.5, y) + tag(x0 + i * 21.5, y - 24, t, { size: 6 }) + tag(x0 + i * 21.5, y - 14, `D${d0 + i}`, { size: 6 })).join('');
  return `${SUPPLIES.map((y) => coil(1036, y) + coil(1141, y) + ic(1068, y - 48, 36, 34)).join('')}
    ${text(804, 570, 'MAIN DC POWER', { size: 7 })}${text(914, 570, 'MAIN CHIP POWER', { size: 7 })}${box(741, 573, 190, 51, 'none', `stroke="${C.silk}"`)}${smdLed(605, 751, ['12V', '3V3', '3V3', '2V5', '1V8', '1V5', '1V8', '1V0', '1V0'], 1)}
    ${box(741, 627, 177, 47, 'none', `stroke="${C.silk}"`)}${smdLed(656, 751, ['2V5', '1V8', '1V1', '1V0', '2V8', '1V8', '1V2', '1V05'], 10)}${text(782, 684, 'GBE PHY POWER', { size: 7 })}${text(866, 684, 'CAMERA POWER', { size: 7 })}
    ${box(937, 592, 75, 33, '#e3d3ad', 'stroke="#8f8260"')}${box(953, 600, 42, 17, '#d8c49a')}${tag(948, 588, 'F1')}${ic(981, 556, 48, 33, ['V1210'], 7)}${ic(940, 634, 46, 34, ['V1210'], 7)}${ic(996, 634, 48, 34, ['V1210'], 7)}
    ${box(1057, 611, 108, 66, C.black, 'rx="2" stroke="#000"')}${box(1050, 624, 8, 34, C.gold)}${box(1136, 606, 28, 74, '#111')}${text(1118, 604, '12V_IN', { size: 8 })}${tag(1046, 616, 'J35')}
    <circle cx="1107" cy="542" r="12" fill="${C.gold}" stroke="${C.silk}"/>${text(1090, 552, 'GND', { size: 9, rotate: true })}`;
}

/** Its drawing (the Board Emulator's and the circuit editor's Certus-NX Versa Evaluation Board,
 *  web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part has them. */
export function certusNxVersaArt(board) {
  return `
    <defs><linearGradient id="cvpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <path d="${outline}" fill="url(#cvpcb) ${C.pcb}" stroke="${C.edge}" stroke-width="2"/>
    ${holes}${pads}${leftArt()}${middle(board)}${rightArt()}${topEdge()}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D18..D25 (led_n[0..7],
 *  active low), the digit D36 (hex0, its digit the board's fifth, after the display's four), SW10's positions 1..4 (sw[0..3]:
 *  closed reads 0), PUSHBUTTON1..3 and CAM_RST (btn[0..3], active low); PROGRAM drawn, not a part (it reconfigures the FPGA). */
export function certusNxVersaPlaces(board) {
  const out = [], put = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by the 12 V jack J35
  put('power', 1180, 626, { cls: ['emu-power-v'] });
  const n = ledNumbers(board);
  for (let k = 0; k < 8; k++) put('led', LED_X(k), LED_Y - 9, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'green', cls: 'emu-led b2-led', w: 8, h: 18 });
  put('digit', FACE[0] + FACE[2] / 2 + 1, FACE[1] + 7.5, { k: 4, part: 'hex0', w: 28, h: 41 });
  for (let k = 0; k < 4; k++) put('sw', DIP[0] + DIP[2] / 2 - 2, DIP_Y(k) - 7, { k, res: 'sw', cls: 'emu-sw', w: 20, h: 14 });
  ['PUSHBUTTON1', 'PUSHBUTTON2', 'PUSHBUTTON3', 'CAM_RST'].forEach((t, k) => put('btn', BTN_X[t], BTN_Y - 21, { k, cls: 'emu-btn', w: 42, h: 42, look: 'blue' }));
  return out;
}
