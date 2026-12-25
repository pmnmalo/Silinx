// Silinx - Board Emulator: Lattice's MachXO3LF Starter Kit drawn as the real board (#6184, #5636). Our own drawing, after the
// board's photo and its parts' callouts in Lattice's user guide FPGA-EB-02036 (Figures 2.1 and 7.1 to 7.3, #10763): the board
// 76.2 x 76.2 mm at 10 px a mm, each part where it is, as it is turned, with its silkscreen names.
import { ledNumbers } from '/core/emulate.js';
import { svgText as text, ic } from './emulator-pcb.js';
import { BOARD_ART } from '/core/circuit-boards.js';

const W = 762, BH = 762;
// a 2 x 20 header strip: its pin n's centre (pin 1 at its right end, the odd pins on its upper row)
// (#6617: J6's pin 1 the circuit's MachXO3LF Starter Kit's pin 1, J8 four rows under it, #10763)
const A = BOARD_ART['machxo3-sk'], STRIP_X0 = A.pin1[0], PITCH = A.pitch;
// (J8 four rows under J6 on the circuit's grid, 3.7 on the board; J4 as far under J3)
const STRIPS = { J3: 24, J4: 117, J6: A.pin1[1], J8: A.pin1[1] + 4 * PITCH };
const pinAt = (strip, n) => [STRIP_X0 - Math.floor((n - 1) / 2) * PITCH, STRIPS[strip] + ((n - 1) % 2) * PITCH];
const strip = (name) => Array.from({ length: 40 }, (_, i) => {
  const [x, y] = pinAt(name, i + 1);
  return `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="${i ? 8 : 1}" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="4.5" fill="#1a1508"/>`;
}).join('');
const holes = [[40, 40], [720, 40], [40, 731], [720, 731]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="10" fill="#0b0b0b"/>`).join('');
// the names printed by each strip's pins, 1 to 40 (tables 7.2 to 7.5; IO: the bank's supply): the odd pins' line over the even
// pins', under J3 and J4, over J6 and J8
const PRINTED = {
  J3: 'IO0 IO0 A13 C13 F8 B12 C12 E11 E10 D10 GND GND F9 C10 E8 E9 E7 D8 D7 C7 GND GND C5 D6 E6 C4 A10 F7 D9 B9 GND GND B6 B7 B5 A5 B4 A4 GND A3',
  J4: 'IO1 IO1 K12 K13 M14 N14 L14 N16 M15 M16 GND GND L15 L16 K14 K16 K15 J14 H14 J15 GND GND J16 H15 H16 G15 G16 F15 F16 E15 GND GND E16 E14 D16 C15 D14 F14 G14 B16',
  J6: 'IO2 IO2 T12 T14 R11 R13 T11 M11 P11 N10 GND GND T10 P10 R9 R10 T9 N9 P9 M8 GND GND T8 L8 P8 M6 R7 R8 P7 T7 GND GND L7 R6 N6 T5 R4 P4 T3 T4',
  J8: 'IO5 IO3 H6 N3 M2 M1 L2 L1 L3 L5 GND GND K4 J1 K1 J2 J3 H3 H2 H1 GND GND G2 G1 F2 F1 E2 E1 D2 D1 GND C2 C1 G3 B1 D3 E3 F3 F5 IO4',
};
const NAMES = Object.entries(PRINTED).flatMap(([J, names]) => names.split(' ').map((name, i) => {
  const [x] = pinAt(J, i + 1), y = STRIPS[J] + (J === 'J3' || J === 'J4' ? PITCH + 20 : -25);
  return text(x, y + (i % 2) * 10, name, { size: 8, weight: 'normal' });
})).join('');

// where the parts are (their centres, on the board)
const POWER = [92, 500];
const LED_X = 726, LED_Y = (i) => 82 + i * 15.1;          // D9 (top: led_n[0]) .. D2
const DIP_X = 737, DIP_Y = (i) => 571 - i * 26.4;         // SW2's positions 1 (bottom: sw_n[0]) .. 4, their levers at the board's edge
const SW1 = [716, 640];

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's MachXO3LF Starter Kit too, #6617:
 *  web/js/circuit-draw-board.js), its J6's and J8's pins where the circuit's part has them. */
export function machxo3SkArt(board) {
  const proto = Array.from({ length: 40 }, (_, i) => `<circle cx="${665.5 + (i % 4) * PITCH}" cy="${214.6 + Math.floor(i / 4) * PITCH}" r="8" fill="#d9b85a"/>`).join('');
  return `
    <defs><linearGradient id="mx3pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#181818"/><stop offset="1" stop-color="#0e0e0e"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="6" fill="url(#mx3pcb) #181818" stroke="#000" stroke-width="3"/>
    ${holes}${strip('J3')}${strip('J4')}${strip('J6')}${strip('J8')}
    ${NAMES}${['J3', 'J4', 'J6', 'J8'].map((s) => text(STRIP_X0 + 14, STRIPS[s] + 17, s, { size: 9, anchor: 'start' })).join('')}
    ${Array.from({ length: 6 }, (_, i) => `<circle cx="51" cy="${89 + i * PITCH}" r="8" fill="#d9b85a"/>`).join('')}${text(74, 180, 'J7', { size: 9 })}
    ${Array.from({ length: 8 }, (_, i) => `<circle cx="101" cy="${38.5 + i * PITCH}" r="8" fill="#d9b85a"/>`).join('')}${text(122, 180, 'J1', { size: 9 })}
    <rect x="0" y="373" width="82" height="84" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="393" width="42" height="44" rx="3" fill="#55595f"/>${text(60, 364, 'J2', { size: 9 })}
    <rect x="12" y="539" width="12" height="20" fill="#2a5ad8"/>${text(18, 572, 'D1', { size: 8 })}
    ${ic(145, 357, 120, 120, ['FTDI', 'FT2232H'], 9)}${text(205, 500, 'FTDI Chip', { size: 10 })}
    <rect x="98" y="354" width="30" height="34" rx="3" fill="#d8dbe0" stroke="#7b8088"/>${text(113, 374, '12MHz', { size: 7, weight: 'normal', fill: '#333' })}${text(113, 348, 'X1', { size: 8 })}
    ${text(118, 206, /^lcmxo3l-/.test(board.device?.part || '') ? 'MachXO3L Starter Kit' : 'MachXO3LF Starter Kit', { size: 11, weight: 'normal', anchor: 'start' })}
    ${ic(377, 311, 143, 146, ['MachXO3', (board.device?.part || 'lcmxo3lf-6900c').toUpperCase()], 9)}${text(538, 390, 'U5', { size: 9 })}
    ${proto}${text(638, 330, 'PROTOTYPE AREA', { size: 10, rotate: true, weight: 'normal' })}
    <rect x="648" y="468" width="101" height="127" rx="2" fill="#1d1a22" stroke="#000"/>${text(702, 610, 'SW2', { size: 9 })}
    ${[1, 2, 3, 4].map((i) => text(700, DIP_Y(i - 1) + 4, `${i}`, { size: 8, weight: 'normal' })).join('')}
    <rect x="${SW1[0] - 24}" y="${SW1[1] - 16}" width="48" height="32" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>${text(752, SW1[1] + 4, 'SW1', { size: 7 })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D9..D2, SW2's
 *  positions, SW1. */
export function machxo3SkPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by J2
  at('power', POWER[0], POWER[1], { cls: ['emu-power-v', 'mx3-power'] });
  // D9..D2 (led_n[0..7], active low), SW2's positions 1..4, bottom to top (sw_n[0..3]: closed reads 0) and SW1 (btn_n, active low)
  const n = ledNumbers(board);
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    at('led', LED_X, LED_Y(k) - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'red', cls: 'emu-led b2-led mx3-led', w: 14, h: 8 });
    at('silk', LED_X + 20, LED_Y(k) - 7, { text: `D${9 - k}` });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    at('sw', DIP_X, DIP_Y(k) - 8, { k, res: 'sw_n', part: `sw_n${k}`, cls: 'emu-sw mx3-dip', w: 50, h: 16 });
  }
  at('btn', SW1[0], SW1[1] - 11, { k: 0, res: 'btn_n', part: 'btn_n0', cls: 'emu-btn mx3-btn', w: 22, h: 22, look: 'grey' });
  at('port', SW1[0], SW1[1] + 22, { res: 'btn_n', k: 0 });
  return out;
}
