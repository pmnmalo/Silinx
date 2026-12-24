// Silinx - Board Emulator: the Tang Nano 1K drawn as the real board (#6984). Our own drawing, after the board's rendering and
// pinout diagram in its maker's wiki, turned as the Tang Nano 4K's is (the USB-C on the left, the LCD connector's end on the right;
// the board 58.4 x 21.3 mm, 871 x 318): each part where it is, with its silkscreen's names (its maker's name not drawn); over and
// under it, the breadboards on its headers P5 and P4 that the board's data puts the examples' LEDs and switches (P5) and display,
// BTN2 and BTN3 or VGA (P4) on.
import { BOARD_ART } from '/core/circuit-boards.js';
import { ledNumbers } from '/core/emulate.js';
import { TANG1K_P4, TANG1K_P5 } from '/core/boards-tangnano9k.js';
import { svgText as text, ic } from './emulator-pcb.js';
import { BREADBOARD, holeRows, wire, COLOURS } from './emulator-tangnano9k.js';

const A = BOARD_ART.tangnano1k, W = A.w, BH = A.h, T = 190, BB = 210, H = T + BH + BB;   // the board T down, P5's breadboard over it, P4's under it
// the headers: P5 along the top edge, P4 along the bottom edge, 20 pins each, pin 1 at the LCD connector's end (core/circuit-boards.js:
// the circuit's Tang Nano 1K's pins, its P4 7 pitches under P5)
const PIN_X = (j) => A.pin1[0] - j * A.pitch, P5_Y = A.pin1[1], P4_Y = P5_Y + 7 * A.pitch;
const headerRow = (y) => Array.from({ length: 20 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="10" fill="#e8d84a"/><circle cx="${PIN_X(j)}" cy="${y}" r="5" fill="#2a2410"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, p.replace(/^BL_/, ''), { size: p.length > 4 ? 6 : 8, weight: 'normal' })).join('');

// where the parts are (their centres, on the board)
const POWER = [124, 160];
const BTN_AT = [[37, 272], [37, 46]];                      // KEY_A (P4's side), KEY_B (P5's): btn[0..1]
const RGB_AT = [433, 243];                                 // the RGB LED (rgb_n), on AN0..AN2's lines
// over P5: LD7..LD0, SW3..SW0, each over its pin; under P4: the display AN3..AN0 or the VGA connector, BTN2, BTN3 under their pins
const TOP_Y = T - 92, BOT_Y = T + BH + 52;
const DIG_Y = T + BH + 118;

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's Tang Nano 1K too: web/js/circuit-draw-board.js), its
 *  headers' pins where the circuit's part has them, named as its silkscreen (the FPGA's pins, the supplies, the BL702's IO23..IO27). */
export function tangnano1kArt() {
  const [lx, ly] = RGB_AT;
  return `
    <defs><linearGradient id="tn1pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232325"/><stop offset="1" stop-color="#161618"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="16" fill="url(#tn1pcb) #232325" stroke="#000" stroke-width="3"/>
    ${headerRow(P5_Y)}${headerRow(P4_Y)}
    ${pinNames(TANG1K_P5, P5_Y + 26)}${pinNames(TANG1K_P4, P4_Y - 18)}
    <rect x="0" y="102" width="102" height="108" rx="10" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="124" width="46" height="64" rx="8" fill="#55595f"/>${text(52, 226, 'USB-C', { size: 9 })}
    ${BTN_AT.map(([x, y]) => `<rect x="${x - 22}" y="${y - 22}" width="44" height="44" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/><circle cx="${x}" cy="${y}" r="12" fill="#d0d0d0" stroke="#9a9a9a"/>`).join('')}
    ${text(BTN_AT[0][0] + 34, BTN_AT[0][1] + 4, 'A', { size: 11 })}${text(BTN_AT[1][0] + 34, BTN_AT[1][1] + 4, 'B', { size: 11 })}
    ${ic(160, 130, 56, 56, ['BL702'], 8)}
    <rect x="304" y="226" width="44" height="30" rx="4" fill="#d8dbe0" stroke="#7b8088"/>${text(326, 274, '27M', { size: 7, weight: 'normal' })}
    ${ic(380, 64, 94, 94, ['GW1NZ-LV1', 'QN48C6/I5'], 9)}
    <rect x="${lx - 9}" y="${ly - 9}" width="18" height="18" rx="2" fill="#f4f4f0" stroke="#999"/><circle cx="${lx}" cy="${ly}" r="5" fill="#e9e3c9"/>${text(lx + 16, ly + 4, 'RGB', { size: 7, anchor: 'start' })}
    <rect x="511" y="42" width="340" height="104" rx="3" fill="#f2f2f2" stroke="#999"/><rect x="524" y="56" width="314" height="44" fill="#151515"/>${text(681, 128, 'LCD', { size: 9, fill: '#55503f' })}
    ${text(640, 196, 'Tang Nano', { size: 16 })}${text(PIN_X(0), P5_Y + 44, 'P5', { size: 9 })}${text(PIN_X(0), P4_Y - 32, 'P4', { size: 9 })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, the keys A and B, the
 *  RGB LED's red, green and blue. */
export function tangnano1kPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tn9-power'] });
  // KEY_A, KEY_B (btn[0..1], active low) on the board, their ports right of them
  for (let k = 0; k < 2; k++) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 12, { k, part: `btn${k}`, cls: 'emu-btn tn9-btn', w: 24, h: 24, look: 'grey' });
    at('port', x + 68, y + (k ? 34 : -34), { res: 'btn', k });
  }
  // its RGB LED (rgb_n[0..2], active low): each colour lit by what its pin carries, a display's anode its port or not (#10299)
  const n = ledNumbers(board);
  ['red', 'green', 'blue'].forEach((colour, k) => at('led', RGB_AT[0] - 6 + k * 6, RGB_AT[1] - 3, { k, num: n.rgb_n + k, colour, part: `rgb_n${k}`, cls: 'emu-led tn1-rgb', w: 5, h: 6 }));
  return out;
}

/** P5's breadboard over the board: LD0..LD7 and SW0..SW3 (or BTN2, BTN3), each over its pin, wired to it. */

/** P4's breadboard under the board: BTN2 and BTN3 under their pins; the 4-digit display (its segments and DP on P4, AN3 on
 *  P4's pin 3, AN0..AN2 on the RGB LED's lines, not wired here), or a VGA connector, as the board's data has them. */
