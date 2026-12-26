// Silinx - Board Emulator: Lattice's CrossLink-NX Evaluation Board drawn as the real board (#9212, #5636). Our own drawing,
// after the board's photo and its silkscreen's drawing in Lattice's user guide FPGA-EB-02028 (1.7, Figs. 1.1 and 1.3): the
// board about 149 x 99 mm (the guide gives no size: measured on its photo by JP5's 0.1 inch, #10762), 7 pixels a millimetre,
// seen from above, landscape, its SMA row on its top edge, its FMC connector and its potentiometer, whose shaft hangs over the
// edge, on its bottom one; each part where it is, as it is turned, with its silkscreen's names. The examples' LEDs, switches and buttons on its Raspberry Pi header JP5 (left
// edge), their display (or VGA) and UART on its Pmods (right edge), as the board's data has them (core/boards-machxo.js).
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { svgText as text, ic } from './emulator-pcb.js';

const W = 1041, H = 696;   // (its PCB; the drawing goes on under it, the potentiometer's shaft)
// its colours: the black PCB, its white silkscreen, the gold pads, the black connectors, the metal parts
const C = { pcb: '#151515', pcb2: '#0c0c0c', edge: '#000', silk: '#f1f1f1', gold: '#d2b45a', hole: '#2a2410', black: '#1d1d1d', metal: '#c3c7cd', blue: '#2b7fd0', dark: '#55595f' };
const A = BOARD_ART['crosslink-nx-evn'], P = A.pitch;
const at = (dx, dy) => [A.pin1[0] + dx * P, A.pin1[1] + dy * P];

// a 0.1 inch pad (square for pin 1)
const pad = (x, y, first = false) => `<rect x="${x - 6}" y="${y - 6}" width="12" height="12" rx="${first ? 1 : 6}" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="2.6" fill="${C.hole}"/>`;
// the Raspberry Pi header JP5 (2 x 20, upright on the left edge): its odd pins in its outer column, pin 1 at the top, where
// the circuit's board part has them (core/circuit-boards.js NEXUS_JP5)
function header40() {
  const [x0, y0] = at(0, 0), [x1, y1] = at(1, 19);
  const pads = Array.from({ length: 40 }, (_, i) => { const [x, y] = at(i % 2, Math.floor(i / 2)); return pad(x, y, i === 0); }).join('');
  return `<rect x="${x0 - 10}" y="${y0 - 10}" width="${x1 - x0 + 20}" height="${y1 - y0 + 20}" rx="2" fill="${C.black}" stroke="#000"/>${pads}`
    + `${text(x1 + 10, y1 + 8, 'JP5', { size: 8, anchor: 'start' })}${text(x1 + 15, y1 - 80, 'RASPBERRY PI AND USER I/O', { size: 8, rotate: true })}`;
}
// a Pmod (2 x 6, right-angle, its opening at the right edge): pins 1–6 in its inner column top to bottom, 7–12 in its outer
// one (#10762), `dy` its pin 1's row (core/circuit-boards.js NEXUS_PMODS)
function pmod(name, label, dy) {
  const [xi, y0] = at(53, dy), [xo, y1] = at(54, dy + 5);
  const pads = [0, 1].flatMap((row) => [0, 1, 2, 3, 4, 5].map((i) => { const [x, y] = at(53 + row, dy + i); return pad(x, y, !row && !i); })).join('');
  return `<rect x="${xi - 9}" y="${y0 - 10}" width="${W - xi + 9}" height="${y1 - y0 + 20}" rx="2" fill="${C.black}" stroke="#000"/>${pads}`
    + `${text(xi - 16, (y0 + y1) / 2, label, { size: 9, rotate: true })}${text(xi - 8, y0 - 14, name, { size: 8, anchor: 'start' })}`
    + `${text(xi - 10, y0 + 3, '1', { size: 7, anchor: 'end' })}${text(xo + 10, y0 + 3, '7', { size: 7, anchor: 'start' })}`;
}
const holes = [[28, 23], [1016, 25], [26, 267], [26, 670], [1018, 672], [332, 158], [303, 620], [740, 620]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="19" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="11" fill="#050505"/>`).join('');
// a row of 0.1 inch pads (upright when `down`), a 2-row header
const pins01 = (x, y, n, down = false) => Array.from({ length: n }, (_, i) => pad(down ? x : x + i * P, down ? y + i * P : y)).join('');
const header = (x, y, n, down = true) => `<rect x="${x - 10}" y="${y - 10}" width="${down ? P + 20 : (n - 1) * P + 20}" height="${down ? (n - 1) * P + 20 : P + 20}" fill="${C.black}"/>`
  + pins01(x, y, n, down) + pins01(down ? x + P : x, down ? y : y + P, n, down);
// an SMA connector's landing on the top edge (its signal's pad between its ground's two), its silkscreen's name under it
const sma = (x, label) => `<rect x="${x - 30}" y="3" width="13" height="32" fill="${C.gold}"/><rect x="${x + 17}" y="3" width="13" height="32" fill="${C.gold}"/><rect x="${x - 6}" y="3" width="12" height="14" fill="${C.gold}"/>`
  + text(x, 46, label, { size: 9 });
// a small push button on its metal frame
const tact = (x, y) => `<rect x="${x - 17}" y="${y - 9}" width="34" height="18" rx="2" fill="${C.metal}" stroke="#777"/>`;
const smd = (x, y, w = 10, h = 6, fill = C.silk) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#777" stroke-width="0.5"/>`;

// where its own parts are (their centres): the emulator's power switch by the barrel jack, the LEDs' row (D16 left .. D3
// right: LED0 the rightmost), the DIP switch SW1's positions 1..8 (left to right, ON at the top), the buttons' row
const POWER = [128, 74];
const LED_X = (k) => 696 - k * 24.7, LED_Y = 439;          // D3 (k 0, led_n[0]) .. D16 (k 13)
const DIP_X = (k) => 72 + k * 17.45, DIP_Y = 371;          // positions 1 (k 0, sw_n[0]) .. 8
const BTN_X = { PROG: 397, GSRN: 479, PB0: 566, PB1: 656 }, BTN_Y = 464;
// the SMA connectors' names, the status LEDs', the buttons' (left to right)
const SMAS = [['J14', 'CLKN', 422], ['J10', 'CLKP', 518], ['J16', 'TXDN', 639], ['J12', 'TXDP', 731], ['J15', 'RXDN', 849], ['J11', 'RXDP', 946]];
const PROTO_ROWS = [[459, '1.8V'], [477, '3.3V']];          // (the prototype area's supply rows)
const STATUS = [['D1', 'ACT'], ['D17', 'INITN'], ['D18', 'DONE']];
const BUTTONS = [['SW5', 'PROG'], ['SW4', 'GSRN'], ['SW2', 'PB0'], ['SW3', 'PB1']];

// its top edge: the barrel jack, the camera's connector, the SMA row, the FTDI and the mini USB
function topEdge() {
  return `
    <rect x="150" y="0" width="69" height="101" rx="3" fill="${C.black}" stroke="#000"/><rect x="156" y="32" width="57" height="60" rx="8" fill="#333"/>${text(140, 40, 'J39', { size: 7, rotate: true })}${text(184, 114, '12V', { size: 8 })}
    <rect x="236" y="76" width="30" height="72" rx="2" fill="#e8e2c8" stroke="#8a826a"/>${text(251, 70, 'F1', { size: 7 })}${text(241, 34, 'POWER', { size: 8, rotate: true })}
    <rect x="303" y="6" width="64" height="26" rx="2" fill="#e8e2c8" stroke="#8a826a"/><rect x="309" y="13" width="52" height="11" fill="#2a2a2a"/>${text(292, 20, 'CN1', { size: 7 })}${text(365, 84, 'MIPI CSI-2', { size: 8, rotate: true })}
    <rect x="383" y="1" width="605" height="50" fill="none" stroke="${C.silk}"/>${text(624, 68, 'SERDES', { size: 13 })}${SMAS.map(([j, t, x]) => sma(x, t) + text(x + 41, 28, j, { size: 7, weight: 'normal' })).join('')}
    ${ic(836, 84, 77, 74, ['FTDI', 'FT2232H'], 8)}${text(874, 78, 'U1', { size: 8 })}
    <rect x="979" y="70" width="62" height="52" rx="3" fill="${C.metal}" stroke="#6b7079"/><rect x="1010" y="80" width="31" height="32" rx="2" fill="${C.dark}"/>${text(1006, 142, 'MINI', { size: 8 })}${text(1006, 153, 'USB', { size: 8 })}${text(972, 100, 'J2', { size: 8, anchor: 'end' })}
    <rect x="928" y="130" width="18" height="26" rx="3" fill="#d8dbe0" stroke="#7b8088"/>${text(937, 166, '12MHz', { size: 6, weight: 'normal' })}${text(937, 125, 'X1', { size: 7 })}`;
}

// its left edge: the power and status LEDs, the DIP switch SW1 (its frame; its positions the places'), JP5, the prototype area
function leftArt() {
  const power = ['12V', '5V', '3.3V', '2.8V', '1.8V', '1.8VL', '1.2V', '1.0V', '1.0VL'];
  return `
    ${text(92, 39, 'POWER LEDS', { size: 7 })}<rect x="38" y="42" width="34" height="206" fill="none" stroke="${C.silk}"/>${power.map((t, i) => smd(49, 49 + i * 23, 12, 7) + text(76, 56 + i * 23, t, { size: 6, weight: 'normal', anchor: 'start' })).join('')}
    ${text(243, 168, 'STATUS', { size: 7 })}${text(243, 177, 'LEDS', { size: 7 })}<rect x="220" y="182" width="32" height="74" fill="none" stroke="${C.silk}"/>${STATUS.map(([d, t], i) => smd(231, 190 + i * 25.5, 12, 7) + text(256, 197 + i * 25.5, t, { size: 6, weight: 'normal', anchor: 'start' }) + text(237, 206 + i * 25.5, d, { size: 5, weight: 'normal' })).join('')}
    <rect x="${DIP_X(0) - 13}" y="${DIP_Y - 6}" width="${DIP_X(7) - DIP_X(0) + 26}" height="48" rx="2" fill="${C.black}" stroke="#777"/>${text(DIP_X(0) - 12, DIP_Y - 10, 'ON', { size: 7, anchor: 'start' })}
    ${Array.from({ length: 8 }, (_, k) => text(DIP_X(k), DIP_Y + 40, `${k + 1}`, { size: 7, weight: 'normal' })).join('')}${text(DIP_X(3) + 9, DIP_Y - 10, 'SW1', { size: 8 })}${text(DIP_X(3) + 9, DIP_Y + 55, 'DEMO SW', { size: 8 })}
    ${header40()}
    ${Array.from({ length: 77 }, (_, i) => pad(90 + (i % 7) * P, 460 + Math.floor(i / 7) * P)).join('')}${text(144, 660, 'PROTOTYPE AREA', { size: 9 })}
    ${PROTO_ROWS.map(([y, t]) => text(66, y + 3, t, { size: 6, weight: 'normal' })).join('')}${text(212, 641, 'GND', { size: 7, anchor: 'start' })}`;
}

// its middle: the D-PHY1 header, the FPGA, the flash and its headers, the LEDs' row's names, the buttons, the FMC connector
function middle(board) {
  return `
    ${header(416, 148, 10)}${text(425, 134, 'J6', { size: 8 })}${text(398, 228, 'D-PHY 1', { size: 9, rotate: true })}
    <rect x="528" y="179" width="136" height="136" fill="none" stroke="${C.silk}" stroke-width="1.5"/>
    ${ic(533, 184, 126, 126, ['CrossLink-NX', (board.device?.part || 'lifcl-40').toUpperCase(), '9BG400C'], 9)}${text(596, 327, 'CROSSLINK NX', { size: 10 })}${text(518, 265, 'U3', { size: 8 })}
    ${ic(793, 267, 41, 71)}${text(813, 350, 'U6', { size: 7 })}${header(846, 232, 7)}${text(855, 218, 'J20', { size: 8 })}${text(882, 285, 'FLASH/FPGA', { size: 7, rotate: true })}
    ${pins01(900, 213, 8, true)}${text(900, 202, 'J1', { size: 8 })}${text(919, 275, 'JTAG', { size: 8, rotate: true })}
    ${text(556, 418, 'DEMO LEDS', { size: 10 })}<rect x="359" y="424" width="353" height="28" fill="none" stroke="${C.silk}"/>
    ${BUTTONS.map(([sw, t]) => tact(BTN_X[t], BTN_Y) + (t === 'PROG' ? `<circle cx="${BTN_X[t]}" cy="${BTN_Y}" r="5" fill="${C.blue}"/>` : '') + text(BTN_X[t], BTN_Y + 23, t, { size: 9 }) + text(BTN_X[t] + 27, BTN_Y + 3, sw, { size: 7, weight: 'normal' })).join('')}
    ${text(524, 521, 'CrossLink-NX Evaluation Board', { size: 13 })}${text(354, 535, 'LIFCL-40-EVN REV B', { size: 9, weight: 'normal', anchor: 'start' })}${text(354, 547, 'Copyright ©2019', { size: 9, weight: 'normal', anchor: 'start' })}${text(510, 547, 'MADE IN USA', { size: 9, weight: 'normal', anchor: 'start' })}
    <rect x="324" y="560" width="400" height="94" rx="3" fill="${C.black}" stroke="#444"/>${Array.from({ length: 160 }, (_, i) => `<rect x="${342.5 + (i % 40) * 9.25}" y="${578 + Math.floor(i / 40) * 17}" width="5" height="7" fill="${C.gold}"/>`).join('')}
    ${text(508, 672, 'FPGA MEZZANINE CARD', { size: 9 })}${text(710, 555, 'U9', { size: 7 })}`;
}

// its right part: the Pmods, the ADC's and the FMC configuration's headers, the potentiometer, the board's name
function rightArt() {
  return `
    ${pmod('J17', 'PMOD0', -7)}${pmod('J18', 'PMOD1', 2)}${pmod('J19', 'PMOD2', 11)}
    ${header(906, 368, 10)}${text(915, 354, 'J26', { size: 8 })}${text(778, 448, 'ADC', { size: 8, rotate: true })}
    ${header(848, 567, 7)}${text(857, 553, 'J27', { size: 8 })}${text(820, 592, 'FMC CONFIG', { size: 8, rotate: true })}
    ${text(953, 628, 'POT', { size: 9 })}<rect x="917" y="642" width="71" height="54" rx="3" fill="${C.blue}" stroke="#173a86"/><rect x="920" y="696" width="64" height="16" rx="3" fill="${C.metal}" stroke="#777"/><rect x="934" y="712" width="36" height="28" fill="${C.metal}" stroke="#777"/><rect x="932" y="740" width="40" height="58" rx="3" fill="${C.metal}" stroke="#777"/>`;
}

/** Its drawing (the Board Emulator's and the circuit editor's CrossLink-NX Evaluation Board, web/js/circuit-draw-board.js),
 *  its JP5's and Pmods' pins where the circuit's part has them. */
export function crosslinkNxEvnArt(board) {
  return `
    <defs><linearGradient id="nxpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.pcb}"/><stop offset="1" stop-color="${C.pcb2}"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="8" fill="url(#nxpcb) ${C.pcb}" stroke="${C.edge}" stroke-width="3"/>
    ${holes}${topEdge()}${leftArt()}${middle(board)}${rightArt()}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D3..D16 (led_n[0..13],
 *  active low; D15, D16 yellow), SW1's positions 1..8 (sw_n[0..7]: closed reads 0), PB0, PB1 and GSRN (btn_n[0..2], active
 *  low); PROG drawn, not a part (it reconfigures the FPGA). */
export function crosslinkNxEvnPlaces(board) {
  const out = [], put = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by the barrel jack J39
  put('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'nx-power'] });
  const n = ledNumbers(board);
  for (let k = 0; k < 14; k++) put('led', LED_X(k), LED_Y - 8, { k, num: n.led_n + k, part: `led_n${k}`, colour: k >= 12 ? 'yellow' : 'green', cls: 'emu-led b2-led nx-led', w: 9, h: 14 });
  for (let k = 0; k < 8; k++) put('sw', DIP_X(k), DIP_Y, { k, res: 'sw_n', part: `sw_n${k}`, cls: 'emu-sw nx-dip', w: 11, h: 28 });
  [['PB0', 0], ['PB1', 1], ['GSRN', 2]].forEach(([t, k]) => {
    put('btn', BTN_X[t], BTN_Y - 8, { k, res: 'btn_n', part: `btn_n${k}`, cls: 'emu-btn nx-btn', w: 18, h: 16, look: 'blue' });
    put('port', BTN_X[t], BTN_Y + 25, { res: 'btn_n', k });
  });
  return out;
}
