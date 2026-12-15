// Silinx - Board Emulator: Lattice's MachXO3LF Starter Kit drawn as the real board (#6184, #5636). Our own drawing, after the
// board's photo and its parts' callouts in Lattice's user guide EB95 (Figs. 1 and 7): the board 76.2 x 76.2 mm at 10 px a mm,
// each part where it is, as it is turned, with its silkscreen names; under it, the breadboard on its headers J6 and J8
// that the board's data puts the examples' LEDs, switches, buttons and display (or VGA) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { svgText as text, ic } from './emulator-pcb.js';
import { BOARD_ART, MACHXO3_J6, MACHXO3_J8 } from '/core/circuit-boards.js';

const W = 762, BH = 762, BB = 300, H = BH + BB;          // the board, the breadboard under it
// a 2 x 20 header strip: its pin n's centre (pin 1 at its right end, the odd pins on its upper row)
// (#6617: J6's pin 1 the circuit's MachXO3LF Starter Kit's pin 1, J8 two rows under J6's)
const A = BOARD_ART['machxo3-sk'], STRIP_X0 = A.pin1[0], PITCH = A.pitch;
const STRIPS = { J3: 22, J4: 80, J6: A.pin1[1], J8: A.pin1[1] + 2 * PITCH };
const pinAt = (strip, n) => [STRIP_X0 - Math.floor((n - 1) / 2) * PITCH, STRIPS[strip] + ((n - 1) % 2) * PITCH];
// the examples' pins: which strip and pin each ball is on (EB95 Tables 6 and 7)
const J6 = MACHXO3_J6, J8 = MACHXO3_J8;
const strip = (name) => Array.from({ length: 40 }, (_, i) => {
  const [x, y] = pinAt(name, i + 1);
  return `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="${i ? 8 : 1}" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="4.5" fill="#1a1508"/>`;
}).join('');
const holes = [[40, 40], [722, 40], [40, 722], [722, 722]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="10" fill="#0b0b0b"/>`).join('');

// where the parts are (their centres, on the board)
const POWER = [92, 488];
const LED_X = 712, LED_Y = (i) => 172 + i * 27;            // D9 (top: led_n[0]) .. D2
const DIP_X = 708, DIP_Y = (i) => 548 + i * 20;            // SW2's positions 1 (top: sw_n[0]) .. 4, actuators across
const SW1 = [712, 632];
// on the breadboard: LD0..LD7, SW0..SW7, BTN0..BTN3 in rows, the display (or VGA) on the right
const BB_LED_Y = BH + 70, BB_SW_Y = BH + 150, BB_BTN_Y = BH + 230;
const DIG_Y = BH + 130;

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's MachXO3LF Starter Kit too, #6617:
 *  web/js/circuit-draw-board.js), its J6's and J8's pins where the circuit's part has them. */
export function machxo3SkArt(board) {
  const proto = Array.from({ length: 40 }, (_, i) => `<circle cx="${650 + (i % 4) * 25.4}" cy="${425 + Math.floor(i / 4) * 10.5}" r="3" fill="#d9b85a"/>`).join('');
  return `
    <defs><linearGradient id="mx3pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#181818"/><stop offset="1" stop-color="#0e0e0e"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="6" fill="url(#mx3pcb) #181818" stroke="#000" stroke-width="3"/>
    ${holes}${strip('J3')}${strip('J4')}${strip('J6')}${strip('J8')}
    ${['J3', 'J4', 'J6', 'J8'].map((s) => text(STRIP_X0 + 26, STRIPS[s] + 17, s, { size: 11, anchor: 'start' })).join('')}
    ${[1, 2].map((i) => text(STRIP_X0 + 16, STRIPS.J3 + 5 + (i - 1) * PITCH, `${i}`, { size: 7, weight: 'normal', anchor: 'start' })).join('')}
    ${Array.from({ length: 6 }, (_, i) => `<rect x="20" y="${150 + i * 25.4}" width="14" height="14" fill="#d9b85a"/>`).join('')}${text(27, 140, 'J7', { size: 9 })}
    ${Array.from({ length: 8 }, (_, i) => `<rect x="50" y="${150 + i * 25.4}" width="14" height="14" fill="#d9b85a"/>`).join('')}${text(57, 140, 'J1', { size: 9 })}
    <rect x="0" y="372" width="64" height="76" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="390" width="34" height="40" rx="3" fill="#55595f"/>${text(84, 414, 'J2', { size: 9, anchor: 'start' })}
    <rect x="22" y="462" width="14" height="9" fill="#2a5ad8"/>${text(46, 470, 'D1', { size: 8, anchor: 'start' })}
    ${ic(150, 300, 120, 120, ['FTDI', 'FT2232H'], 9)}${text(210, 444, 'FTDI Chip', { size: 10 })}
    <rect x="290" y="440" width="44" height="22" rx="4" fill="#d8dbe0" stroke="#7b8088"/>${text(312, 455, '12MHz', { size: 7, weight: 'normal', fill: '#333' })}${text(312, 478, 'X1', { size: 8 })}
    ${text(470, 214, 'LATTICE', { size: 14 })}${text(470, 238, /^lcmxo3l-/.test(board.device?.part || '') ? 'MachXO3L Starter Kit' : 'MachXO3LF Starter Kit', { size: 11, weight: 'normal' })}
    ${ic(392, 262, 156, 156, ['MachXO3', (board.device?.part || 'lcmxo3lf-6900c').toUpperCase()], 9)}${text(470, 438, 'U5', { size: 9 })}
    ${proto}${text(626, 470, 'PROTOTYPE AREA', { size: 8, rotate: true, weight: 'normal' })}
    <rect x="${DIP_X - 26}" y="${DIP_Y(0) - 12}" width="52" height="84" rx="2" fill="#2b5fd0" stroke="#173a86"/>${text(DIP_X - 34, DIP_Y(0) + 4, 'SW2', { size: 9, anchor: 'end' })}
    ${[1, 2, 3, 4].map((i) => text(DIP_X + 34, DIP_Y(i - 1) + 4, `${i}`, { size: 8, weight: 'normal', anchor: 'start' })).join('')}
    <rect x="${SW1[0] - 18}" y="${SW1[1] - 14}" width="36" height="28" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>${text(SW1[0] - 26, SW1[1] + 4, 'SW1', { size: 9, anchor: 'end' })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D9..D2, SW2's
 *  positions, SW1. */
export function machxo3SkPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by J2
  at('power', POWER[0], POWER[1], { cls: ['emu-power-v', 'mx3-power'] });
  // D9..D2 (led_n[0..7], active low), SW2's positions 1..4 (sw_n[0..3]: closed reads 0) and SW1 (btn_n, active low)
  const n = ledNumbers(board);
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    at('led', LED_X, LED_Y(k) - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'red', cls: 'emu-led b2-led mx3-led', w: 14, h: 8 });
    at('silk', LED_X - 30, LED_Y(k) - 6, { text: `D${9 - k}` });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    at('sw', DIP_X - 17, DIP_Y(k) - 7, { k, res: 'sw_n', part: `sw_n${k}`, cls: 'emu-sw mx3-dip', w: 34, h: 14 });
  }
  at('btn', SW1[0] - 11, SW1[1] - 11, { k: 0, res: 'btn_n', part: 'btn_n0', cls: 'emu-btn mx3-btn', w: 22, h: 22, look: 'grey' });
  at('port', SW1[0], SW1[1] + 22, { res: 'btn_n', k: 0 });
  return out;
}

/** The breadboard under the board, wired to J6 (LD0..LD7, SW0..SW7, BTN0..BTN3, the UART) and J8 (the 4-digit display: its
 *  segments, its anodes; or a VGA connector), as the board's data has them. */
