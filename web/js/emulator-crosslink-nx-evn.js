// Silinx - Board Emulator: Lattice's CrossLink-NX Evaluation Board drawn as the real board (#9212, #5636). Our own drawing,
// after the board's photo and its silkscreen's drawing in Lattice's user guide FPGA-EB-02028 (1.7, Figs. 1.1 and 1.3): the
// board about 150 x 108 mm (the guide gives no size: its drawing's proportions, 1.39 to 1), 7 pixels a millimetre, seen from
// above, landscape, its SMA row on its top edge and its FMC connector on its bottom edge; each part where it is, as it is
// turned, with its silkscreen's names. The examples' LEDs, switches and buttons on its Raspberry Pi header JP5 (left
// edge), their display (or VGA) and UART on its Pmods (right edge), as the board's data has them (core/boards-machxo.js).
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { svgText as text, ic } from './emulator-pcb.js';

const W = 1050, H = 756;
// its colours: the black PCB, its white silkscreen, the gold pads, the black connectors, the metal parts
const C = { pcb: '#151515', pcb2: '#0c0c0c', edge: '#000', silk: '#f1f1f1', gold: '#d2b45a', hole: '#2a2410', black: '#1d1d1d', metal: '#c3c7cd', dark: '#55595f' };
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
    + `${text(x0 - 2, y0 - 16, 'JP5', { size: 9, anchor: 'start' })}${text(x1 + 22, (y0 + y1) / 2, 'RASPBERRY PI AND USER I/O', { size: 9, rotate: true })}`;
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
const holes = [[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="${C.gold}"/><circle cx="${x}" cy="${y}" r="7" fill="#050505"/>`).join('');
// a row of 0.1 inch pads (upright when `down`), a 2-row header
const pins01 = (x, y, n, down = false) => Array.from({ length: n }, (_, i) => pad(down ? x : x + i * P, down ? y + i * P : y)).join('');
const header = (x, y, n, down = true) => `<rect x="${x - 10}" y="${y - 10}" width="${down ? P + 20 : (n - 1) * P + 20}" height="${down ? (n - 1) * P + 20 : P + 20}" fill="${C.black}"/>`
  + pins01(x, y, n, down) + pins01(down ? x + P : x, down ? y : y + P, n, down);
// an SMA connector on the top edge, its silkscreen's name under it
const sma = (x, label) => `<rect x="${x - 15}" y="0" width="30" height="22" fill="${C.gold}"/><rect x="${x - 11}" y="22" width="22" height="22" rx="2" fill="${C.metal}" stroke="#6b7079"/>`
  + `<circle cx="${x}" cy="33" r="6" fill="#e4c36a"/>${text(x, 58, label, { size: 7 })}`;
const tact = (x, y) => `<rect x="${x - 16}" y="${y - 16}" width="32" height="32" rx="2" fill="${C.metal}" stroke="#777"/>`;
const smd = (x, y, w = 10, h = 6, fill = C.silk) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="#777" stroke-width="0.5"/>`;

// where its own parts are (their centres): the emulator's power switch by the barrel jack, the LEDs' row (D16 left .. D3
// right: LED0 the rightmost), the DIP switch SW1's positions 1..8 (left to right, ON at the top), the buttons' row
const POWER = [128, 30];
const LED_X = (k) => 680 - k * 26, LED_Y = 392;            // D3 (k 0, led_n[0]) .. D16 (k 13)
const DIP_X = (k) => 92 + k * 17, DIP_Y = 232;             // positions 1 (k 0, sw_n[0]) .. 8
const BTN_X = { PROG: 376, GSRN: 446, PB0: 516, PB1: 586 }, BTN_Y = 470;
// the SMA connectors' names, the status LEDs', the buttons' (left to right)
const SMAS = [['J14', 'CLKN'], ['J10', 'CLKP'], ['J16', 'TXDN'], ['J12', 'TXDP'], ['J15', 'RXDN'], ['J11', 'RXDP']];
const STATUS = [['D1', 'ACT'], ['D17', 'INITN'], ['D18', 'DONE']];
const BUTTONS = [['SW5', 'PROG'], ['SW4', 'GSRN'], ['SW2', 'PB0'], ['SW3', 'PB1']];

// its top edge: the barrel jack, the camera's connector, the SMA row, the FTDI and the mini USB
function topEdge() {
  return `
    <rect x="40" y="0" width="60" height="62" rx="3" fill="${C.black}" stroke="#000"/><circle cx="70" cy="30" r="12" fill="#333"/><circle cx="70" cy="30" r="4" fill="${C.metal}"/>${text(70, 78, 'J39', { size: 8 })}${text(70, 90, '12V', { size: 8 })}
    <rect x="176" y="4" width="128" height="34" rx="2" fill="#e8e2c8" stroke="#8a826a"/><rect x="184" y="12" width="112" height="12" fill="#2a2a2a"/>${text(240, 52, 'CN1', { size: 8 })}${text(318, 120, 'MIPI CSI-2', { size: 8, rotate: true })}
    ${text(530, 76, 'SERDES', { size: 9 })}${SMAS.map(([j, t], i) => sma(380 + i * 60, t) + text(380 + i * 60, 68, j, { size: 7, weight: 'normal' })).join('')}
    ${ic(860, 40, 70, 70, ['FTDI', 'FT2232H'], 8)}${text(895, 124, 'U1', { size: 8 })}
    <rect x="${W - 46}" y="44" width="46" height="40" rx="3" fill="${C.metal}" stroke="#6b7079"/><rect x="${W - 22}" y="52" width="22" height="24" rx="2" fill="${C.dark}"/>${text(W - 50, 104, 'MINI USB', { size: 8, anchor: 'end' })}${text(W - 50, 116, 'J2', { size: 8, anchor: 'end' })}
    <rect x="800" y="56" width="34" height="18" rx="3" fill="#d8dbe0" stroke="#7b8088"/>${text(817, 68, '12MHz', { size: 6, weight: 'normal', fill: '#333' })}${text(817, 88, 'X1', { size: 7 })}`;
}

// its left edge: the power and status LEDs, the DIP switch SW1 (its frame; its positions the places'), JP5, the prototype area
function leftArt() {
  const power = ['12V', '5V', '3.3V', '2.8V', '1.2V', '1.8V', '1.0V', '1.8V', '1.0V'];
  return `
    ${text(40, 112, 'POWER LEDS', { size: 7, anchor: 'start' })}${power.map((t, i) => smd(40 + i * 15, 118, 9, 6) + text(44 + i * 15, 134, t, { size: 5, weight: 'normal' })).join('')}
    ${text(40, 156, 'STATUS LEDS', { size: 7, anchor: 'start' })}${STATUS.map(([d, t], i) => smd(44 + i * 34, 162, 9, 6) + text(48 + i * 34, 178, t, { size: 6, weight: 'normal' }) + text(48 + i * 34, 188, d, { size: 6, weight: 'normal' })).join('')}
    <rect x="${DIP_X(0) - 12}" y="${DIP_Y - 8}" width="${DIP_X(7) - DIP_X(0) + 24}" height="44" rx="2" fill="#2b5fd0" stroke="#173a86"/>${text(DIP_X(0) - 2, DIP_Y - 13, 'ON', { size: 7, anchor: 'start' })}
    ${Array.from({ length: 8 }, (_, k) => text(DIP_X(k), DIP_Y + 50, `${k + 1}`, { size: 7, weight: 'normal' })).join('')}${text(DIP_X(7) + 18, DIP_Y + 18, 'SW1', { size: 8, anchor: 'start' })}${text(DIP_X(0) + 50, DIP_Y + 64, 'DEMO SW', { size: 8 })}
    ${header40()}
    ${Array.from({ length: 36 }, (_, i) => `<circle cx="${100 + (i % 6) * 17.78}" cy="${652 + Math.floor(i / 6) * 13}" r="3" fill="${C.gold}"/>`).join('')}${text(150, 740, 'PROTOTYPE AREA', { size: 8 })}`;
}

// its middle: the D-PHY1 header, the FPGA, the flash and its headers, the LEDs' row's names, the buttons, the FMC connector
function middle(board) {
  return `
    ${header(300, 150, 10)}${text(309, 136, 'J6', { size: 8 })}${text(354, 230, 'D-PHY 1', { size: 8, rotate: true })}
    <rect x="432" y="136" width="136" height="136" fill="none" stroke="${C.silk}" stroke-width="1.5"/>
    ${ic(440, 144, 120, 120, ['CrossLink-NX', (board.device?.part || 'lifcl-40').toUpperCase(), '9BG400C'], 9)}${text(500, 290, 'CROSSLINK NX', { size: 10 })}${text(500, 304, 'U3', { size: 8 })}
    ${ic(612, 168, 34, 26)}${text(629, 208, 'U6', { size: 7 })}${header(668, 150, 7)}${text(677, 136, 'J20', { size: 8 })}${text(722, 210, 'FLASH/FPGA', { size: 8, rotate: true })}
    ${pins01(770, 150, 8, true)}${text(770, 136, 'J1', { size: 8 })}${text(792, 212, 'JTAG', { size: 8, rotate: true })}
    ${text(LED_X(6) - 13, LED_Y - 14, 'DEMO LEDS', { size: 9 })}${Array.from({ length: 14 }, (_, k) => text(LED_X(k), LED_Y + 26, `D${k + 3}`, { size: 6, weight: 'normal' })).join('')}
    ${BUTTONS.map(([sw, t]) => tact(BTN_X[t], BTN_Y) + text(BTN_X[t], BTN_Y + 30, t, { size: 8 }) + text(BTN_X[t], BTN_Y - 22, sw, { size: 7, weight: 'normal' })).join('')}
    <rect x="300" y="${H - 64}" width="460" height="46" rx="3" fill="${C.black}" stroke="#000"/>${Array.from({ length: 40 }, (_, i) => `<rect x="${312 + i * 11}" y="${H - 50}" width="5" height="5" fill="${C.gold}"/><rect x="${312 + i * 11}" y="${H - 36}" width="5" height="5" fill="${C.gold}"/>`).join('')}
    ${text(530, H - 72, 'FPGA MEZZANINE CARD', { size: 9 })}${text(290, H - 36, 'U9', { size: 8, anchor: 'end' })}`;
}

// its right part: the Pmods, the ADC's and the FMC configuration's headers, the potentiometer, the board's name
function rightArt() {
  return `
    ${pmod('J17', 'PMOD0', -7)}${pmod('J18', 'PMOD1', 2)}${pmod('J19', 'PMOD2', 11)}
    ${pins01(870, 580, 4, true)}${text(870, 566, 'J26', { size: 8 })}${text(892, 610, 'ADC', { size: 7, rotate: true })}
    ${header(930, 580, 7, true)}${text(939, 566, 'J27', { size: 8 })}${text(984, 640, 'FMC CONFIG', { size: 7, rotate: true })}
    <rect x="${W - 62}" y="${H - 68}" width="40" height="40" rx="3" fill="#2b5fd0" stroke="#173a86"/><circle cx="${W - 42}" cy="${H - 48}" r="11" fill="#e9e9e9"/>${text(W - 42, H - 74, 'POT', { size: 7 })}
    ${text(860, 300, 'CrossLink-NX Evaluation Board', { size: 12 })}${text(860, 318, 'LIFCL-40-EVN REV B', { size: 10 })}
    ${text(860, 336, 'Copyright ©2019', { size: 8, weight: 'normal' })}${text(860, 350, 'MADE IN USA', { size: 8, weight: 'normal' })}
    ${text(860, 410, 'LATTICE', { size: 18, weight: '900' })}${text(860, 428, 'SEMICONDUCTOR', { size: 8 })}`;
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
  for (let k = 0; k < 14; k++) put('led', LED_X(k), LED_Y - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: k >= 12 ? 'yellow' : 'green', cls: 'emu-led b2-led nx-led', w: 9, h: 14 });
  for (let k = 0; k < 8; k++) put('sw', DIP_X(k), DIP_Y - 2, { k, res: 'sw_n', part: `sw_n${k}`, cls: 'emu-sw nx-dip', w: 12, h: 32 });
  [['PB0', 0], ['PB1', 1], ['GSRN', 2]].forEach(([t, k]) => {
    put('btn', BTN_X[t], BTN_Y - 11, { k, res: 'btn_n', part: `btn_n${k}`, cls: 'emu-btn nx-btn', w: 22, h: 22, look: 'dark' });
    put('port', BTN_X[t], BTN_Y + 42, { res: 'btn_n', k });
  });
  return out;
}
