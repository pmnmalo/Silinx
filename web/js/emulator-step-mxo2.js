// Silinx - Board Emulator: STEP's STEP-MXO2 V1.1 drawn as the real board (#6184, #5636). Our own drawing, after the board's
// photos and schematic on its maker's wiki (wiki.stepfpga.com): the board 52 x 18 mm at 20 px a mm, in a DIP-40's size,
// each part where it is, as it is turned, with its silkscreen names; over and under it, the breadboard it is plugged into,
// on which the board's data puts the examples' LEDs, switches and buttons (its top row, P1) and their display or VGA
// (its bottom row, P2), each wired to its pin.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART, STEP_P1, STEP_P2 } from '/core/circuit-boards.js';
import { svgText as text, ic, rgbPlaces } from './emulator-pcb.js';

const W = 1040, BH = 360, T = 240, BB = 250, H = T + BH + BB;   // the board T down, the breadboard over it and under it
// the DIP-40's rows (2.54 mm apart, 15.24 mm between them): P1 left to right along the top, P2 right to left along the bottom
// (its pin 1 bottom right), each pin's silkscreen and ball
// (core/circuit-boards.js, #6617: the circuit's STEP-MXO2's pins, its P2 6 pitches under P1)
const P1 = STEP_P1, P2 = STEP_P2, A = BOARD_ART['step-mxo2'];
const PIN_X = (j) => A.pin1[0] + j * A.pitch, TOP_Y = A.pin1[1], BOT_Y = TOP_Y + 6 * A.pitch;
const row = (y, pins, rev) => pins.map(([name], j) => {
  const x = PIN_X(rev ? 19 - j : j);
  return `<circle cx="${x}" cy="${y}" r="16" fill="#e2c35a"/><circle cx="${x}" cy="${y}" r="7" fill="#1d1a0c"/>${text(x, y + (y < BH / 2 ? 34 : -24), name, { size: 10 })}`;
}).join('');

// where the parts are (their centres, on the board)
const POWER = [74, 250];
const RGB_AT = [['rgb1_n', 'LED1', 312, 112], ['rgb2_n', 'LED2', 312, 248]];
const BTN_AT = [['K1', 780, 112], ['K2', 780, 248]];          // btn_n[0..1]
const LD_AT = [['LD1', 884, 130], ['LD2', 884, 230]];          // led_n[0..1]
// on the breadboard: over the top row, each part over its pin; under the bottom row, the display (or VGA) and BTN1..BTN3
const DIG_Y = T + BH + 150;

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's STEP-MXO2 too, #6617: web/js/circuit-draw-board.js),
 *  its headers' pins where the circuit's part has them. */
export function stepMxo2Art(board) {
  return `
    <defs><linearGradient id="stppcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22733a"/><stop offset="1" stop-color="#1a5c2d"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="10" fill="url(#stppcb) #22733a" stroke="#0e3a18" stroke-width="3"/>
    ${row(TOP_Y, P1, false)}${row(BOT_Y, P2, true)}${text(PIN_X(0) - 22, TOP_Y + 5, 'P1', { size: 10, anchor: 'end' })}${text(PIN_X(19) + 22, BOT_Y + 5, 'P2', { size: 10, anchor: 'start' })}
    ${text(PIN_X(9), TOP_Y + 54, 'GPIO[1:29]', { size: 9, weight: 'normal' })}
    <rect x="0" y="146" width="66" height="70" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="160" width="30" height="42" rx="3" fill="#55595f"/>${text(84, 136, 'J1', { size: 10, anchor: 'start' })}
    <rect x="128" y="236" width="14" height="9" fill="#c0392b"/>${text(150, 245, 'LD3', { size: 8, anchor: 'start' })}${text(150, 278, 'STEP V1.1', { size: 13, anchor: 'start' })}${text(150, 296, 'E-Base', { size: 9, weight: 'normal', anchor: 'start' })}
    ${RGB_AT.map(([, name, x, y]) => `<rect x="${x - 20}" y="${y - 20}" width="40" height="40" rx="4" fill="#f4f4f0" stroke="#9a9a96"/>${text(x, y + 38, name, { size: 9 })}`).join('')}
    <g transform="rotate(45 520 180)">${ic(460, 120, 120, 120, [], 8)}</g>${text(520, 176, 'MachXO2', { size: 11, fill: '#ddd' })}${text(520, 192, (board.device?.part || 'lcmxo2-1200hc').toUpperCase(), { size: 8, weight: 'normal', fill: '#bbb' })}
    ${BTN_AT.map(([name, x, y]) => `<rect x="${x - 26}" y="${y - 26}" width="52" height="52" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/>${text(x + 40, y + 4, name, { size: 10, anchor: 'start' })}`).join('')}
    ${LD_AT.map(([name, x, y]) => text(x, y - 16, name, { size: 8 })).join('')}
    <rect x="${W - 64}" y="134" width="62" height="92" fill="#151515"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${W - 52 + (i % 2) * 26}" y="${144 + Math.floor(i / 2) * 26}" width="12" height="12" fill="#e2c35a"/>`).join('')}
    ${text(W - 74, 130, 'P3', { size: 9, anchor: 'end' })}${['GND TDI', 'TCK TDO', 'TMS 3.3V'].map((t, i) => text(W - 74, 156 + i * 26, t, { size: 7, anchor: 'end', weight: 'normal' })).join('')}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, K1 and K2, LD1 and LD2. */
export function stepMxo2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by J1
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'stp-power'] });
  // its K1, K2 (btn_n, active low) and LD1, LD2 (led_n, active low), then its RGB LEDs (#8363)
  for (let i = 0; i < 2; i++) {
    const k = 1 - i, [, x, y] = BTN_AT[k];
    at('btn', x - 13, y - 13, { k, res: 'btn_n', part: `btn_n${k}`, cls: 'emu-btn stp-btn', w: 26, h: 26, look: 'grey' });
    at('port', x + 40, y + 12, { res: 'btn_n', k });
  }
  const n = ledNumbers(board);
  LD_AT.forEach(([, x, y], k) => at('led', x, y - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'red', cls: 'emu-led b2-led stp-ld', w: 8, h: 14 }));
  // the RGB LEDs LED1 and LED2 (red, green, blue; #8363: places, the bench's too)
  for (const [res, name, x, y] of RGB_AT) out.push(...rgbPlaces(n, res, name.toLowerCase(), x - 12, y - 4, 9, 7, 'emu-led stp-rgb'));
  return out;
}

/** The breadboard the board is plugged into: over it, its parts on the top row's pins; under it, the 4-digit display (its
 *  segments and anodes on the bottom row's pins) or a VGA connector, and the buttons on the bottom row, each wired to its pin. */
