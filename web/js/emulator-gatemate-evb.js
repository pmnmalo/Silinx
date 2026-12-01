// Silinx - Board Emulator: Cologne Chip's GateMate FPGA Evaluation Board drawn as the real board (#6748). Our own
// drawing, after its data sheet (DS1003, its photo of version 3.2A) and its board dimensions and position of connectors
// (the schematics' Figure 1.1): the board 160 x 100 mm, 7 pixels a millimetre (1120 x 700), seen from above with its
// Pmods on its top edge; each part where it is, as it is turned, in proportion, with its silkscreen's names. Over it the
// breadboard on its Pmods and its GPIO bank NA's header (the examples' display and LEDs), under it the one on bank
// SA's header (their switches and buttons), as the board's data has them (core/boards-gatemate.js).
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const W = 1120, BH = 700, T = 200, BB = 230, H = T + BH + BB;   // the board T down, a breadboard over it, one under it
const MM = 7;                                                   // (pixels a millimetre)
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// its colours: the blue PCB, its white silkscreen, the gold pads, the black connectors; the breadboards'
const C = { pcb: '#1f56a8', pcb2: '#1a4b95', edge: '#0f2f63', silk: '#f3f5f8', gold: '#d2b45a', hole: '#3a3010', black: '#161616', grey: '#c3c7cd', dark: '#55595f',
  red: '#e0306a', blue: '#1e4fd0', jumper: '#202020', pin: '#888888', board: '#ebe6d6', bbEdge: '#b7ae94', bbHole: '#a59c82', bbText: '#55503f' };
const A = BOARD_ART['gatemate-evb'];

// the Pmods J17A and J17B on the top edge (right-angle sockets, their openings at the edge): pins 1–6 on the inner row,
// 7–12 on the row over it, where the circuit's GateMate board has them (#6748: core/circuit-boards.js, J17B 9 pitches
// right of J17A)
const PMOD_X = (j, i) => A.pin1[0] + (j * 9 + i) * A.pitch, PMOD_Y = (row) => A.pin1[1] - row * A.pitch;
const pmod = (j, name, label) => {
  const x0 = PMOD_X(j, 0) - 10, x1 = PMOD_X(j, 5) + 10, y0 = PMOD_Y(0);
  const pads = [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => `<line x1="${PMOD_X(j, i)}" y1="56" x2="${PMOD_X(j, i)}" y2="${PMOD_Y(row)}" stroke="${C.gold}" stroke-width="3"/>`
    + `<circle cx="${PMOD_X(j, i)}" cy="${PMOD_Y(row)}" r="5" fill="${C.gold}"/><circle cx="${PMOD_X(j, i)}" cy="${PMOD_Y(row)}" r="2" fill="${C.hole}"/>`)).join('');
  return `${pads}<rect x="${x0}" y="0" width="${x1 - x0}" height="60" rx="2" fill="${C.black}" stroke="#000"/>`
    + `${text(x0 - 6, 30, label, { size: 9, rotate: true })}${text(x0 - 6, PMOD_Y(1) + 3, '7', { size: 8, anchor: 'end' })}${text(x0 - 6, y0 + 3, '1', { size: 8, anchor: 'end' })}`
    + `${text(x0 - 4, y0 + 18, name, { size: 9, anchor: 'start' })}${text(x1 + 4, PMOD_Y(1) + 3, '12', { size: 8, anchor: 'start' })}${text(x1 + 4, y0 + 3, '6', { size: 8, anchor: 'start' })}`
    + [[4, 'GND'], [5, 'VDD']].map(([i, t]) => `<rect x="${PMOD_X(j, i) - 7}" y="${y0 + 9}" width="14" height="24" fill="${C.silk}"/>${text(PMOD_X(j, i) + 3, y0 + 21, t, { size: 7, rotate: true, fill: C.pcb })}`).join('');
};

// the GPIO bank connectors J-C (2 x 23, 1.27 mm apart: off the circuit's grid, drawn, not pins of its part), each its pin
// n's place: WC's and NA's pins A[0..8] 13, 15, 17, 21… (B[i] the even pin after), SA's, SB's, EA's and EB's the other
// way round (DS1003, Figure 3.16)
const P = 1.27 * MM, col = (n) => Math.floor((n - 1) / 2), odd = (n) => n % 2;
const J_C = {
  J19: (n) => [417.2 + col(n) * P, odd(n) ? 188.3 : 179.2],   // NA, along the top: pin 1 left, the odd pins on the lower row
  J18: (n) => [odd(n) ? 319.9 : 310.8, 366.8 - col(n) * P],   // WC, upright on the left: pin 1 at the bottom
  J2: (n) => [odd(n) ? 941.5 : 950.6, 170.8 + col(n) * P],    // EB, upright on the right: pin 1 at the top
  J1: (n) => [odd(n) ? 941.5 : 950.6, 402.5 + col(n) * P],    // EA, under it
  J9: (n) => [612.5 - col(n) * P, odd(n) ? 580.3 : 589.4],    // SA, along the bottom: pin 1 right
  J10: (n) => [844.2 - col(n) * P, odd(n) ? 580.3 : 589.4],   // SB
};
const A_PINS = [13, 15, 17, 21, 23, 25, 29, 31, 33];
/** A GPIO's bank connector and pin there (IO_NA_A3: J19's 21; IO_SA_A0: J9's 33), null for one on none (the Pmods'
 *  bank NB, the HyperRAM's WB…). */
function gpioPin(gpio) {
  const m = /^IO_(WC|NA|SA|SB|EA|EB)_([AB])(\d)$/.exec(gpio ?? '');
  if (!m) return null;
  const i = /^[WN]/.test(m[1]) ? +m[3] : 8 - m[3];
  return { J: { WC: 'J18', NA: 'J19', SA: 'J9', SB: 'J10', EA: 'J1', EB: 'J2' }[m[1]], n: A_PINS[i] + (m[2] === 'B' ? 1 : 0) };
}
const gpioXY = (gpio) => { const p = gpioPin(gpio); return p ? J_C[p.J](p.n) : [0, 0]; };
const jc = (J) => {
  const xy = Array.from({ length: 46 }, (_, i) => J_C[J](i + 1)), xs = xy.map((p) => p[0]), ys = xy.map((p) => p[1]);
  const [x0, y0] = [Math.min(...xs) - 6, Math.min(...ys) - 6];
  return `<rect x="${x0}" y="${y0}" width="${Math.max(...xs) + 6 - x0}" height="${Math.max(...ys) + 6 - y0}" rx="1" fill="${C.black}" stroke="#000"/>`
    + xy.map(([x, y]) => `<rect x="${x - 2}" y="${y - 2}" width="4" height="4" fill="${C.gold}"/>`).join('');
};
const holes = [[49, 49], [1071, 49], [49, 651], [1071, 651]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="14" fill="${C.pcb2}" stroke="${C.edge}" stroke-width="2"/><circle cx="${x}" cy="${y}" r="10" fill="#0b0b0b"/>`).join('');
// a 0.1 inch header of n pins (upright when `down`), a jumper (red, blue, black) on two of them
const pins01 = (x, y, n, down = false) => Array.from({ length: n }, (_, i) => {
  const [cx, cy] = down ? [x, y + i * 17.78] : [x + i * 17.78, y];
  return `<rect x="${cx - 6}" y="${cy - 6}" width="12" height="12" fill="${C.gold}"/><circle cx="${cx}" cy="${cy}" r="2.5" fill="${C.hole}"/>`;
}).join('');
const jumper = (x, y, fill, down = true) => `<rect x="${x - (down ? 8 : 4)}" y="${y - (down ? 4 : 8)}" width="${down ? 16 : 34}" height="${down ? 34 : 16}" rx="2" fill="${fill}" stroke="#000"/>`;
const silkBox = (x, y, w, hgt) => `<rect x="${x}" y="${y}" width="${w}" height="${hgt}" fill="${C.silk}"/>`;
const usb = (y, label) => `<rect x="0" y="${y - 27}" width="62" height="54" rx="3" fill="${C.grey}" stroke="#6b7079"/><rect x="0" y="${y - 14}" width="30" height="28" rx="2" fill="${C.dark}"/>`
  + `${silkBox(66, y - 42, label.length * 6 + 8, 13)}${text(70, y - 32, label, { size: 8, anchor: 'start', fill: C.pcb })}`;
const lines = (x, y, list, { step = 11, size = 8, ...o } = {}) => list.map((t, i) => text(x, y + i * step, t, { size, anchor: 'start', weight: 'normal', fill: C.pcb, ...o })).join('');
const tact = (x, y) => `<rect x="${x - 21}" y="${y - 21}" width="42" height="42" rx="2" fill="${C.black}" stroke="#000"/>`
  + [[-18, -18], [18, -18], [-18, 18], [18, 18]].map(([a, b]) => `<circle cx="${x + a}" cy="${y + b}" r="3" fill="${C.pin}"/>`).join('');
// an SMA connector's footprint (not fitted on the board's photo): its middle and its four corners
const sma = (x, label, side = 1) => [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => `<circle cx="${x + a * 18}" cy="${668 + b * 18}" r="7" fill="${C.gold}"/><circle cx="${x + a * 18}" cy="${668 + b * 18}" r="3" fill="${C.hole}"/>`).join('')
  + text(x + side * 30, 672, label, { size: 8, rotate: true });

// where its own parts are (their centres): the emulator's power switch by the power USB, D8 (top) .. D1, SW3 under them
const POWER = [88, 196];
const LED_X = 1004, LED_Y = (k) => 306 - k * 11.7;        // D1 (k 0, led_n[0]) at the bottom .. D8
const SW3 = [1028, 363];
// the breadboards' parts: LD0..LD7 over bank NA's header, the display AN3..AN0 over the Pmods; SW0..SW7 and BTN0..BTN3
// under bank SA's header
const LD_X = (k) => 410 + k * 28, LD_Y = 120;
const DIG_X = (i) => 668 + i * 52, DIG_Y = 70;
const SW_X = (k) => 250 + k * 44, BTN_X = (k) => 640 + k * 52, IN_Y = T + BH + 110;

/** Cologne Chip GateMate FPGA Evaluation Board (V3.2A): blue PCB, 160 x 100 mm. On its left edge the power USB J5 and the
 *  PROG USB J7 (the FT2232H by it), the reset button SW2 between them, the CFG_MODE switch SW1 under J7 with its table;
 *  the status LEDs (PWR, PWR GOOD, VCORE, PWR FTDI; RESET, CFG DONE, CFG FAILED); along the top edge the supplies' chips
 *  (VCORE, 2V5, 3V3, 1V8, 1V2), the VPMOD jumper JP14 and the Pmods J17A and J17B (GPIO bank NB); the GPIO bank
 *  connectors J18 (WC), J19 (NA), J2 (EB), J1 (EA), J9 (SA), J10 (SB) round the FPGA U1, the HyperRAM U10, the flash U5,
 *  the SPI header J3 and the JTAG header J4; on the right, D1..D8 (bank EB's, enabled by JP4) and the user button SW3,
 *  the clock jumpers JP2 and JP1; the SerDes and clock connectors' footprints and the 10 MHz oscillator X1 on the bottom
 *  edge. The board has no power switch (the USB powers it): the emulator's is by J5, its LED right of it. */
export function gatemateEvbLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const art = `${topBreadboard(board)}${bottomBreadboard(board)}<g transform="translate(0 ${T})">` + gatemateEvbArt(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under the breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y) => putAt(h('span', { class: 'emu-silk gm-silk gm-dark' }, t), x, y);
  const port = (res, k, x, y) => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, 'gm-vport');
  putPlaces(gatemateEvbPlaces(board), { h, put, silk: 'emu-silk gm-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // the breadboard over the board: LD0..LD7 (wired to bank NA's header), the 4-digit display AN3..AN0 (to the Pmods)
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    part(putAt(mkLed(k, 'emu-led b2-led gm-bbled'), LD_X(k), LD_Y - 20), `led${k}`);
    silk(`LD${k}`, LD_X(k), LD_Y + 2);
    port('led', k, LD_X(k), 20);
  }
  // (the display on the Pmods; none where they hold a VGA board: the + VGA board's, #6760)
  const has = (n) => board.resources.some((r) => r.name === n);
  if (has('an')) for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 38);
  }
  // the breadboard under it: SW0..SW7, BTN0..BTN3 (wired to bank SA's header)
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), SW_X(k), IN_Y - 24), `sw${k}`);
    silk(`SW${k}`, SW_X(k), IN_Y + 28);
    port('sw', k, SW_X(k), IN_Y + 42);
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    part(putAt(mkButton(k, 'emu-btn gm-bbbtn'), BTN_X(k), IN_Y - 15), `btn${k}`);
    silk(`BTN${k}`, BTN_X(k), IN_Y + 28);
    port('btn', k, BTN_X(k), IN_Y + 42);
  }
  return wrap;
}

// its left part: the power USB and its jumpers, the status LEDs, SW2, the PROG USB and the programmer's chips, SW1 and
// its table, the SPI and JTAG headers
function leftArt() {
  return `
    ${pins01(146, 52, 2, true)}${jumper(146, 50, C.red)}${pins01(185, 52, 2, true)}${jumper(185, 50, C.red)}${pins01(98, 94, 2, true)}${jumper(98, 92, C.red)}
    ${text(98, 140, 'JP7', { size: 7 })}${text(146, 98, 'JP13', { size: 7 })}${text(185, 98, 'JP12', { size: 7 })}
    ${usb(116, 'Power')}${pins01(17, 171, 3)}${text(36, 192, 'J6', { size: 8 })}
    ${[0, 1].map((r) => pins01(136, 144 + r * 17.78, 3)).join('')}${jumper(136, 144, C.blue, false)}${silkBox(116, 186, 72, 26)}${lines(124, 197, ['VDDIO', 'WC/NA'], { step: 10, weight: 'bold' })}${text(160, 132, 'JP15', { size: 7 })}
    ${pins01(214, 156, 3, true)}${jumper(214, 154, C.blue)}${lines(226, 160, ['VIOin', 'JP16', 'VIOout'], { step: 17, fill: C.silk, weight: 'bold' })}
    ${silkBox(36, 222, 112, 50)}${[0, 1, 2, 3].map((i) => `<rect x="44" y="${226 + i * 11.5}" width="10" height="6" fill="${C.silk}" stroke="${C.pin}"/>`).join('')}${lines(62, 232, ['PWR', 'PWR GOOD', 'VCORE', 'PWR FTDI'], { step: 11.5 })}
    ${silkBox(156, 226, 120, 40)}${[0, 1, 2].map((i) => `<rect x="164" y="${230 + i * 11.5}" width="10" height="6" fill="${C.silk}" stroke="${C.pin}"/>`).join('')}${lines(182, 236, ['RESET', 'CFG DONE', 'CFG FAILED'], { step: 11.5 })}
    ${pins01(222, 300, 2, true)}${jumper(222, 298, C.jumper)}${pins01(248, 300, 2, true)}${jumper(248, 298, C.jumper)}${text(212, 326, 'JP11', { size: 7, anchor: 'end' })}${text(258, 326, 'JP10', { size: 7, anchor: 'start' })}
    ${tact(31, 340)}${text(31, 376, 'SW2', { size: 8 })}${silkBox(58, 346, 36, 13)}${text(76, 356, 'Reset', { size: 8, fill: C.pcb })}
    ${usb(461, 'PROG')}
    ${ic(116, 392, 20, 14)}${text(126, 386, 'X4', { size: 7 })}${ic(139, 431, 63, 65, ['FT2232H'], 7)}${ic(150, 400, 18, 14)}${text(172, 410, 'U8', { size: 7, anchor: 'start' })}
    ${ic(225, 441, 30, 43)}${text(240, 436, 'U13', { size: 7 })}${ic(125, 510, 50, 32)}${text(150, 552, 'U14', { size: 7 })}${ic(186, 522, 24, 20)}${text(198, 552, 'U15', { size: 7 })}
    ${ic(210, 343, 42, 28)}${text(262, 362, 'U2', { size: 7, anchor: 'start' })}
    <rect x="12" y="518" width="56" height="74" rx="2" fill="#2a2a2a" stroke="#000"/>${[0, 1, 2, 3].map((i) => `<rect x="20" y="${524 + i * 17}" width="40" height="11" fill="${C.dark}"/><rect x="${i ? 22 : 46}" y="${525 + i * 17}" width="12" height="9" fill="${C.silk}"/>`).join('')}
    ${text(80, 530, 'SW1', { size: 8, anchor: 'start' })}${lines(74, 548, ['3', '2', '1', '0'], { step: 13, fill: C.silk, weight: 'bold' })}
    ${silkBox(12, 596, 28, 12)}${text(26, 606, 'OFF', { size: 7, fill: C.pcb })}${silkBox(50, 596, 22, 12)}${text(61, 606, 'ON', { size: 7, fill: C.pcb })}${text(40, 622, 'CFG_MODE', { size: 8 })}
    ${silkBox(92, 600, 178, 88)}${text(181, 615, 'CFG MODE', { size: 12, fill: C.pcb })}
    ${lines(98, 630, ['3  2  1  0    Function', 'X  X 1/0 1/0 CPOL/CPHA', '0  0  X  X  SPI Master', '0  1  X  X  SPI Slave', '1  1  0  0  JTAG'], { step: 12, weight: 'bold' })}
    ${pins01(298, 400, 9, true)}${silkBox(308, 390, 40, 162)}${lines(314, 403, ['2V5', 'GND', 'IO3', 'IO2', 'CS', 'IO1', 'IO0', 'SCK', 'RST'], { step: 17.78, weight: 'bold' })}${text(282, 396, 'J3', { size: 8 })}${text(360, 470, 'SPI', { size: 8, rotate: true })}
    ${pins01(298, 574, 6)}${silkBox(286, 584, 112, 58)}${['GND', 'RST', 'TMS', 'TDO', 'TDI', 'TCK'].map((t, i) => text(301 + i * 17.78, 626, t, { size: 8, rotate: true, anchor: 'start', fill: C.pcb })).join('')}${text(342, 639, 'JTAG', { size: 8, fill: C.pcb })}${text(282, 566, 'J4', { size: 8 })}
    ${pins01(308, 650, 3, true)}${jumper(308, 648, C.jumper)}${text(320, 690, 'JP6', { size: 7, anchor: 'start' })}${text(294, 668, 'SER_CLK', { size: 7, rotate: true })}`;
}

// its right part and bottom edge: JP4, D1..D8's names, SW3, the clock jumpers, the board's name, the SerDes and clock
// connectors' footprints, the oscillators
function rightArt() {
  return `
    ${pins01(984, 196, 2)}${jumper(984, 196, C.jumper, false)}${text(992, 186, 'JP4', { size: 7 })}
    ${silkBox(1016, 216, 30, 96)}${lines(1020, 228, ['D8', 'D7', 'D6', 'D5', 'D4', 'D3', 'D2', 'D1'], { step: 11.7, size: 9 })}
    ${tact(SW3[0], SW3[1])}${text(1028, 334, 'SW3', { size: 8 })}
    ${pins01(1020, 472, 3, true)}${pins01(1038, 472, 3, true)}${text(1062, 490, 'CLK3', { size: 8, rotate: true })}${text(1029, 524, 'JP2', { size: 7 })}
    ${pins01(1020, 556, 3, true)}${pins01(1038, 556, 3, true)}${text(1062, 574, 'CLK2', { size: 8, rotate: true })}${text(1029, 608, 'JP1', { size: 7 })}
    ${[0, 1, 2].map((r) => pins01(978, 36 + r * 17.78, 2)).join('')}${text(1022, 54, 'JP3', { size: 7, anchor: 'start' })}
    ${pins01(976, 111, 3)}${jumper(985, 111, C.blue, false)}${lines(1022, 104, ['VIOin', 'JP5', 'VIOout'], { step: 10, size: 7, fill: C.silk, weight: 'bold' })}${silkBox(910, 124, 58, 24)}${lines(916, 134, ['VDDIO', 'EAST'], { step: 10, weight: 'bold' })}
    ${silkBox(1042, 428, 30, 26)}${text(1057, 448, 'A1', { size: 16, weight: 'normal', fill: C.black })}
    ${text(1098, 300, 'CCGM1A1/A2/A4 Evaluation Board V3.2A', { size: 9, rotate: true })}
    ${text(424, 668, 'SerDes', { size: 9, rotate: true })}${[453, 524, 596, 665, 735, 805].map((x, i) => sma(x, `J${11 + i}`)).join('')}
    ${[['CLK', 453, 524], ['RX', 596, 665], ['TX', 735, 805]].map(([t, a, b]) => `<path d="M${a + 8},${615} H${b - 8}" stroke="${C.silk}" stroke-width="1.2"/>${text(a, 619, 'N', { size: 8 })}${text((a + b) / 2, 611, t, { size: 8 })}${text(b, 619, 'P', { size: 8 })}`).join('')}
    ${[0, 1, 2, 3].map((i) => `<rect x="${848 + (i % 2) * 14}" y="${662 + Math.floor(i / 2) * 14}" width="10" height="10" fill="${C.gold}"/>`).join('')}${text(856, 652, 'X2', { size: 7 })}
    ${pins01(891, 650, 3, true)}${text(891, 638, 'CLK1', { size: 7 })}${text(900, 694, 'JP9', { size: 7, anchor: 'start' })}${sma(939, 'J8', -1)}
    <rect x="967" y="654" width="35" height="24" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${text(984, 670, '10MHz', { size: 7, weight: 'normal', fill: C.dark })}${text(984, 648, 'X1', { size: 7 })}${text(984, 636, 'CLK0', { size: 7 })}
    ${pins01(1022, 652, 2, true)}${jumper(1022, 650, C.jumper)}${text(1042, 668, 'CLK0_EN', { size: 7, rotate: true })}`;
}

/** Its drawing alone, its breadboards not drawn (the circuit editor's GateMate board too, #6748:
 *  web/js/circuit-draw-board.js), its Pmods' pins where the circuit's part has them. */
export function gatemateEvbArt() {
  const supplies = ['VCORE', '2V5', '3V3', '1V8', '1V2'].map((t, i) => {
    const x = 237 + i * 63.2;
    return `<line x1="${x - 31}" y1="8" x2="${x - 31}" y2="88" stroke="${C.silk}" stroke-width="1.5"/>${text(x, 24, t, { size: 9, weight: 'normal', family: 'Georgia' })}`
      + `<rect x="${x - 7}" y="44" width="14" height="8" fill="${C.gold}"/><rect x="${x - 7}" y="68" width="14" height="8" fill="${C.gold}"/><rect x="${x - 10}" y="50" width="20" height="20" rx="1" fill="${C.black}"/>`;
  }).join('');
  return `
    <defs><linearGradient id="gmpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="8" fill="url(#gmpcb) ${C.pcb}" stroke="${C.edge}" stroke-width="3"/>
    ${holes}<path d="M206,88 H522" stroke="${C.silk}" stroke-width="1.5"/>${supplies}
    ${leftArt()}
    ${jc('J18')}${text(315, 156, 'J18', { size: 8 })}${text(340, 268, 'GPIO Bank WC', { size: 9, rotate: true })}
    ${jc('J19')}${text(626, 188, 'J19', { size: 8, anchor: 'start' })}${text(408, 192, '1', { size: 7, anchor: 'end' })}${text(518, 214, 'GPIO Bank NA', { size: 9 })}
    ${jc('J2')}${text(941, 160, '1', { size: 7 })}${text(924, 270, 'GPIO Bank EB', { size: 9, rotate: true })}${text(932, 380, 'J2', { size: 8, anchor: 'end' })}
    ${jc('J1')}${text(924, 500, 'GPIO Bank EA', { size: 9, rotate: true })}${text(932, 412, 'J1', { size: 8, anchor: 'end' })}
    ${jc('J9')}${text(620, 584, '1', { size: 7, anchor: 'start' })}${text(420, 606, 'J9', { size: 8, anchor: 'start' })}${text(512, 564, 'GPIO Bank SA / 2.5V', { size: 9 })}
    ${jc('J10')}${text(852, 584, '1', { size: 7, anchor: 'start' })}${text(852, 600, 'J10', { size: 8, anchor: 'start' })}${text(746, 564, 'GPIO Bank SB / 2.5V', { size: 9 })}
    ${silkBox(814, 498, 54, 32)}${lines(818, 510, ['CLK3  CLK2', 'CLK1  CLK0'], { step: 13, size: 7, weight: 'bold' })}
    ${pins01(562, 36, 3, true)}${jumper(562, 32, C.red)}${lines(574, 40, ['2V5', 'VPMOD', '3V3'], { step: 17.78, size: 7, fill: C.silk, weight: 'bold' })}${text(562, 96, 'JP14', { size: 7 })}
    ${pmod(0, 'J17A', 'PMODA')}${pmod(1, 'J17B', 'PMODB')}
    ${ic(680, 125, 42, 46)}${text(676, 152, 'U12A', { size: 7, anchor: 'end' })}${ic(785, 125, 42, 46)}${text(832, 152, 'U12B', { size: 7, anchor: 'start' })}
    ${text(756, 196, 'GPIO Bank NB', { size: 9 })}${text(756, 208, 'Pmod Compatible', { size: 9 })}
    <circle cx="588" cy="226" r="5" fill="${C.gold}"/>${text(588, 244, 'TP1', { size: 7 })}
    <rect x="564" y="323" width="125" height="125" fill="none" stroke="${C.silk}" stroke-width="1.5"/>${[[564, 323], [689, 323], [564, 448], [689, 448]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${C.pcb2}" stroke="${C.gold}" stroke-width="2"/>`).join('')}
    ${ic(578, 333, 105, 105, ['GateMate', 'CCGM1A1', 'FBGA324'], 9)}${text(630, 316, 'U1', { size: 8 })}
    ${ic(367, 344, 42, 56)}${text(388, 340, 'U10', { size: 7 })}${text(398, 320, 'GPIO Bank WB / 1.8V', { size: 9 })}
    <rect x="429" y="344" width="42" height="56" fill="none" stroke="${C.silk}" stroke-width="1.2"/>${text(450, 340, 'U11', { size: 7 })}
    ${ic(402, 453, 42, 36)}${text(423, 500, 'U5', { size: 7 })}
    ${text(800, 360, 'GateMate', { size: 20, weight: '900' })}${text(800, 380, 'FPGA', { size: 14 })}
    ${rightArt()}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D1..D8 (led_n,
 *  active low, green), the user button SW3 (btn_n, active low). */
export function gatemateEvbPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright right of the power USB J5, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'gm-power'] });
  const n = ledNumbers(board);
  for (let i = 0; i < pinsOf(board, 'led_n').length; i++) {
    const k = 7 - i;
    at('led', LED_X, LED_Y(k) - 3.5, { k, num: n.led_n + k, part: `led_n${k}`, cls: 'emu-led b2-led gm-led', w: 11, h: 7 });
  }
  at('btn', SW3[0], SW3[1] - 13, { k: 0, res: 'btn_n', part: 'btn_n0', cls: 'emu-btn gm-btn', w: 26, h: 26, look: 'dark' });
  at('port', SW3[0] + 44, SW3[1] - 6, { res: 'btn_n', k: 0 });
  return out;
}

const holeRows = (x0, y, n) => Array.from({ length: 2 * n }, (_, i) => `<rect x="${x0 + (i % n) * 11}" y="${y + Math.floor(i / n) * 9}" width="3" height="3" fill="${C.bbHole}"/>`).join('');
// a wire from a breadboard's point to a pin of the board
const wire = (x0, y0, x1, y1, colour) => `<path d="M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}" fill="none" stroke="${esc(colour)}" stroke-width="2"/>`;
const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];

/** The breadboard over the board: LD0..LD7 wired to bank NA's header (IO_NA_A0..A7), the 4-digit display's segments to
 *  PMODA, its anodes to PMODB. */
function topBreadboard(board) {
  const pmodPin = (loc) => {
    const m = /^IO_NB_([AB])(\d)$/.exec(loc ?? '');
    return m ? [PMOD_X(+m[2] >= 4 ? 1 : 0, m[2] % 4), T + PMOD_Y(m[1] === 'B' ? 1 : 0)] : [0, 0];
  };
  const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
  const segWires = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')].map((p, i) => wire(646 + i * 6, DIG_Y + 36, ...pmodPin(p), COLOURS[i])).join('');
  const anWires = pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y + 50, ...pmodPin(p), '#7a4a2a')).join('');
  const ldWires = pinsOf(board, 'led').map((p, k) => { const [x, y] = gpioXY(p); return wire(LD_X(k), LD_Y + 14, x, T + y, COLOURS[k]); }).join('');
  return `<g data-module="io"><rect x="370" y="8" width="600" height="${T - 40}" rx="6" fill="${C.board}" stroke="${C.bbEdge}" stroke-width="2"/>${holeRows(382, 18, 53)}${holeRows(382, T - 52, 53)}
    ${text(382, 48, 'BREADBOARD', { size: 8, anchor: 'start', fill: C.bbText })}
    ${pinsOf(board, 'an').length ? `<rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
    ${segs.map((t, i) => text(870, 40 + i * 9, t, { size: 6, anchor: 'start', weight: 'normal', fill: C.bbText })).join('')}` : ''}
    ${ldWires}${segWires}${anWires}</g>`;
}

/** The breadboard under the board: SW0..SW7 and BTN0..BTN3, wired to bank SA's header (IO_SA_A0..A7, IO_SA_B0..B3). */
function bottomBreadboard(board) {
  const y0 = T + BH + 14, pinAt = (p) => { const [x, y] = gpioXY(p); return [x, T + y]; };
  const inWires = [...pinsOf(board, 'sw').map((p, k) => wire(SW_X(k), IN_Y - 26, ...pinAt(p), COLOURS[k])),
    ...pinsOf(board, 'btn').map((p, k) => wire(BTN_X(k), IN_Y - 15, ...pinAt(p), COLOURS[(k + 4) % 8]))].join('');
  return `<g data-module="inputs"><rect x="200" y="${y0}" width="680" height="${BB - 24}" rx="6" fill="${C.board}" stroke="${C.bbEdge}" stroke-width="2"/>
    ${holeRows(212, y0 + 8, 60)}${holeRows(212, y0 + BB - 46, 60)}
    ${inWires}</g>`;
}
// its parts' look: the green SMD LEDs D1..D8, the black tact button SW3, the breadboard's white buttons and LEDs, the
// upright power switch (its LED right of it); the ports upright
gatemateEvbLayout.css = `${POWER_V_CSS}
.gm-power .emu-power-led { left: 22px; top: 4px; }
.gm-led { width: 11px; height: 7px; border-radius: 1px; }
.gm-btn { width: 26px; height: 26px; border-radius: 50%; background: radial-gradient(#3a3a3a, #111); border: 1px solid #000; cursor: pointer; user-select: none; }
.gm-btn.on { background: radial-gradient(#d33, #700); }
.gm-bbbtn { width: 30px; height: 30px; border-radius: 50%; background: radial-gradient(#fafafa, #c9c9c9); border: 1px solid #888; cursor: pointer; user-select: none; }
.gm-bbbtn.on { background: radial-gradient(#ff6a5a, #b31d12); }
.gm-bbled { width: 14px; height: 18px; border-radius: 7px 7px 2px 2px; }
.gm-vport .emu-port { writing-mode: vertical-rl; }
.gm-silk { font-size: 8px; }
.gm-dark { color: #3a3628; }
`;
