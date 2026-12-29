// Silinx - Board Emulator: the Tang Nano 4K drawn as the real board (#6961). Our own drawing, after the board's rendering and
// pinout diagram in its maker's wiki, turned as the Tang Nano 20K's is (the USB-C on the left, the HDMI on the right; the board
// 60 x 22.86 mm, 895 x 341): each part where it is, with its silkscreen's names (its maker's name not drawn); over and under it,
// the breadboards on its headers P7 and P6 that the board's data puts the examples' display or VGA (P7) and LEDs, switches,
// BTN2 and BTN3 (P6) on.
import { BOARD_ART } from '/core/circuit-boards.js';
import { ledNumbers } from '/core/emulate.js';
import { TANG4K_P6, TANG4K_P7 } from '/core/boards-tangnano9k.js';
import { svgText as text, ic } from './emulator-pcb.js';
import { BREADBOARD, holeRows, wire, COLOURS } from './emulator-tangnano9k.js';

const A = BOARD_ART.tangnano4k, W = A.w, BH = A.h, T = 190, BB = 200, H = T + BH + BB;   // the board T down, P7's breadboard over it, P6's under it
// the headers: P7 along the top edge, P6 along the bottom edge, 22 pins each, pin 1 at the HDMI's end (core/circuit-boards.js:
// the circuit's Tang Nano 4K's pins, its P6 8 pitches under P7)
const PIN_X = (j) => A.pin1[0] - j * A.pitch, P7_Y = A.pin1[1], P6_Y = P7_Y + 8 * A.pitch;
const headerRow = (y) => Array.from({ length: 22 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="10" fill="#e8d84a"/><circle cx="${PIN_X(j)}" cy="${y}" r="5" fill="#2a2410"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, p, { size: 8, weight: 'normal' })).join('');

// where the parts are (their centres, on the board)
const POWER = [118, 170];
const BTN_AT = [[30, 42], [30, 299]];                      // KEY1 (P7's side), KEY2 (P6's): btn[0..1]
const LED_AT = [640, 66];                                  // the LED (led_board, pin 10)
// under P6, each part under its pin: LD0..LD7, SW0..SW3, BTN2, BTN3; over P7, the display AN3..AN0 or the VGA connector
const BOT_Y = T + BH + 52;

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's Tang Nano 4K too: web/js/circuit-draw-board.js), its
 *  headers' pins where the circuit's part has them, named as its silkscreen (the FPGA's pins, the supplies). */
export function tangnano4kArt() {
  return `
    <defs><linearGradient id="tn4pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232325"/><stop offset="1" stop-color="#161618"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="18" fill="url(#tn4pcb) #232325" stroke="#000" stroke-width="3"/>
    ${headerRow(P7_Y)}${headerRow(P6_Y)}
    ${pinNames(TANG4K_P7, P7_Y + 26)}${pinNames(TANG4K_P6, P6_Y - 18)}
    <rect x="0" y="106" width="92" height="126" rx="10" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="130" width="42" height="78" rx="8" fill="#55595f"/>${text(46, 250, 'USB-C', { size: 9 })}
    ${BTN_AT.map(([x, y]) => `<rect x="${x - 22}" y="${y - 22}" width="44" height="44" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/><circle cx="${x}" cy="${y}" r="12" fill="#d0d0d0" stroke="#9a9a9a"/>`).join('')}
    ${text(BTN_AT[0][0] + 40, BTN_AT[0][1] + 24, 'KEY1', { size: 8, anchor: 'start' })}${text(BTN_AT[1][0] + 40, BTN_AT[1][1] - 18, 'KEY2', { size: 8, anchor: 'start' })}
    ${ic(170, 144, 56, 56, ['BL702'], 8)}${ic(270, 150, 44, 44, [], 8)}
    ${text(236, 84, 'TANG NANO', { size: 15 })}${text(236, 258, '[4K]', { size: 15 })}
    <rect x="360" y="50" width="54" height="242" rx="3" fill="#f2f2f2" stroke="#999"/><rect x="370" y="62" width="22" height="218" fill="#151515"/>${text(406, 172, 'DVP', { size: 9, rotate: true, fill: '#55503f' })}
    ${ic(500, 112, 110, 106, ['GW1NSR-LV4C', 'QN48P'], 9)}
    <rect x="512" y="52" width="42" height="26" rx="5" fill="#d8dbe0" stroke="#7b8088"/>${text(533, 96, '27M', { size: 7, weight: 'normal' })}
    ${ic(512, 246, 40, 30, [], 7)}
    <rect x="${LED_AT[0] - 7}" y="${LED_AT[1] - 5}" width="14" height="10" rx="1" fill="#f4f4f0" stroke="#999"/>${text(LED_AT[0], LED_AT[1] + 22, 'LED', { size: 7 })}
    <rect x="751" y="56" width="144" height="225" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="786" y="80" width="100" height="177" rx="4" fill="#9da2a9"/>${text(772, 168, 'HDMI', { size: 11, rotate: true })}
    ${text(PIN_X(0), P7_Y + 44, 'P7', { size: 9 })}${text(PIN_X(0), P6_Y - 32, 'P6', { size: 9 })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, KEY1 and KEY2, the LED. */
export function tangnano4kPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tn9-power'] });
  // KEY1, KEY2 (btn[0..1], active low) on the board, their ports right of them
  for (let k = 0; k < 2; k++) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 12, { k, part: `btn${k}`, cls: 'emu-btn tn9-btn', w: 24, h: 24, look: 'grey' });
    at('port', x + 62, y + (k ? -34 : 34), { res: 'btn', k });
  }
  // its LED (led_board, active high): lit by what its pin carries, a VGA's green or an older project's point its port or not (#10299)
  at('led', LED_AT[0], LED_AT[1] - 5, { k: 0, num: ledNumbers(board).led_board, part: 'led_board', cls: 'emu-led b2-led tn4-led', w: 14, h: 10 });
  return out;
}

/** P7's breadboard over the board: the 4-digit display (its segments on P7's pins, its anodes on 4..1, its DP on P6's pin 1), or a VGA
 *  connector (on P7's pins 1..10), as the board's data has them, each wired to its pin. */

/** P6's breadboard under the board: LD0..LD7, SW0..SW3, BTN2 and BTN3, each under its pin, wired to it. */
