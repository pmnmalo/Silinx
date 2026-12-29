// Silinx - Board Emulator: the iCEBreaker drawn as the real board (#2481). Our own drawing, after the board's annotated
// top view in its repository: each part where it is, as it is turned, at its Pmods' pitch, 31 pixels to 0.1 inch (#10724, by
// its maker's PCB: the main board 50 x 37 mm, its snap-off Pmod part 21 x 37 mm, joined to it on its right, 2 mm from it),
// with its silkscreen names.
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { esc } from './dom.js';
import { holes4, svgText as text, ic } from './emulator-pcb.js';

const W = 891, BH = 452, MW = 610, SX = 634;             // the drawing: the main board (MW x BH), the snap-off part from SX on
const { pin1: [PX, PY], pitch: PITCH } = BOARD_ART.icebreaker;   // (PMOD1A's pin 1; PMOD1B's 9 pitches right of it)
// a 2 x 6 Pmod header seen from above: its 12 holes 0.1 inch apart, along the edge (`down`: upright, on the main board's
// right edge); PMOD1A's and PMOD1B's pins 1–6 on the inner row, where the circuit's iCEBreaker has them (#6617)
const header12 = (x, y, down = false) => `<rect x="${x}" y="${y}" width="${down ? 54 : 190}" height="${down ? 190 : 54}" rx="3" fill="#13254d" stroke="#d8c67e" stroke-width="1.5"/>`
  + Array.from({ length: 12 }, (_, i) => {
    const [a, b] = [i % 6, Math.floor(i / 6)];
    const [cx, cy] = down ? [x + 15 + b * 31, y + 18 + a * 31] : [x + 18 + a * 31, y + 15 + b * 31];
    return `<circle cx="${cx}" cy="${cy}" r="8" fill="#d8c67e"/><circle cx="${cx}" cy="${cy}" r="4" fill="#0c1733"/>`;
  }).join('');
const tact = (x, y, s = 48) => `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="3" fill="#c9ccd1" stroke="#7b8088"/>`;

// where the parts are (their centres)
const POWER = [22, 87];
// the snap-off part's LEDs in a cross, by their index in led, each its number on the board (#10723, the maker's PCB): LED2 left,
// LED3 right, LED5 bottom, LED4 top, LED1 the red one in the middle
const LX = 749, LY = 246, LED_AT = [[LX - 29, LY, 2], [LX + 29, LY, 3], [LX, LY + 32, 5], [LX, LY - 32, 4], [LX, LY, 1]];
const LED_NAMES = LED_AT.map(([x, y, n]) => (y === LY ? [x, y + 16, `LED${n}`, 'middle'] : [x + 10, y + 3, `LED${n}`, 'start']));   // (under it, or beside it)
const BTN_Y = (i) => 90 + i * 158, BTN_X = 844;           // Button 1 (top) .. Button 3
const UBUTTON = [28, 335];

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's iCEBreaker too, #6617: web/js/circuit-draw-board.js),
 *  its headers' pins where the circuit's part has them. */
export function icebreakerArt(board) {
  return `
    <defs><linearGradient id="icbpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d3a7a"/><stop offset="1" stop-color="#152d63"/></linearGradient></defs>
    <rect x="4" y="4" width="${MW - 8}" height="${BH - 8}" rx="18" fill="url(#icbpcb) #1d3a7a" stroke="#0b1a40" stroke-width="3"/>
    ${holes4(MW, BH)}
    ${header12(PX - 18, PY - 46)}${text(PX + 77, 80, 'PMOD1A', { size: 12 })}${text(61, PY - 27, '7', { size: 9 })}${text(61, PY + 4, '1', { size: 9 })}
    <rect x="292" y="13" width="28" height="48" rx="3" fill="#13254d" stroke="#d8c67e" stroke-width="1.5"/><circle cx="306" cy="25" r="7" fill="#d8c67e"/><circle cx="306" cy="49" r="7" fill="#d8c67e"/>${text(306, 80, '+5V', { size: 10 })}
    ${header12(PX + 9 * PITCH - 18, PY - 46)}${text(PX + 9 * PITCH + 77, 80, 'PMOD1B', { size: 12 })}
    ${header12(540, 121, true)}${text(526, 216, 'PMOD2', { size: 12, rotate: true })}
    <rect x="0" y="170" width="56" height="80" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="193" width="30" height="34" rx="3" fill="#55595f"/>${text(62, 214, 'USB', { size: 9, anchor: 'start' })}
    ${text(41, 143, 'PWR', { size: 8, anchor: 'start' })}${text(POWER[0], 62, 'ON', { size: 7 })}
    <rect x="79" y="98" width="22" height="16" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${text(90, 126, '12MHz', { size: 7, weight: 'normal' })}
    ${ic(116, 177, 110, 110, ['FT2232HQ'], 9)}
    ${tact(UBUTTON[0], UBUTTON[1], 44)}${text(68, 335, 'UBUTTON', { size: 8, rotate: true })}
    ${text(106, 323, 'G', { size: 8, anchor: 'start' })}${text(106, 345, 'R', { size: 8, anchor: 'start' })}
    <rect x="123" y="387" width="34" height="34" rx="3" fill="#f2f2f2" stroke="#9a9a9a"/>${text(140, 436, 'RGBLED', { size: 8 })}
    <g transform="rotate(45 363 203)"><rect x="320.5" y="160.5" width="85" height="85" rx="4" fill="#121212" stroke="#333"/></g>
    ${text(363, 200, 'iCE40UP5k', { size: 9, fill: '#ddd' })}${text(363, 213, (board.device?.package || 'SG48').toUpperCase(), { size: 7, weight: 'normal', fill: '#bbb' })}
    ${text(230, 124, 'iCEBreaker', { size: 24, weight: '900' })}
    ${ic(348, 357, 100, 44, ['W25Q128'], 8)}
    <rect x="309" y="361" width="10" height="7" fill="#d18a1a"/>${text(314, 381, 'CDONE', { size: 7, weight: 'normal' })}
    <rect x="461" y="330" width="24" height="24" rx="2" fill="#141414"/><circle cx="473" cy="342" r="5" fill="#c9a94a"/>${text(497, 342, 'CRESET', { size: 7, rotate: true })}
    <rect x="278" y="413" width="240" height="32" rx="3" fill="#13254d" stroke="#d8c67e" stroke-width="1.5"/>${Array.from({ length: 8 }, (_, i) => `<circle cx="${289.5 + i * PITCH}" cy="429" r="7" fill="#d8c67e"/>`).join('')}${text(268, 433, 'FLASH', { size: 8, weight: 'normal', anchor: 'end' })}
    ${[70, 216, 362].map((y) => `<rect x="${MW - 5}" y="${y}" width="${SX - MW + 10}" height="22" fill="#1a336d"/>`).join('')}
    <rect x="${SX}" y="4" width="${W - SX - 4}" height="${BH - 8}" rx="14" fill="url(#icbpcb) #1d3a7a" stroke="#0b1a40" stroke-width="3"/>
    ${[[654, 24], [654, BH - 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#d8c67e"/><circle cx="${x}" cy="${y}" r="3.5" fill="#1b1b1b"/>`).join('')}
    ${header12(643, 121, true)}${text(670, 113, 'PMOD', { size: 9 })}
    ${LED_NAMES.map(([x, y, t, anchor]) => text(x, y, t, { size: 7, anchor })).join('')}
    ${[0, 1, 2].map((i) => tact(BTN_X, BTN_Y(i))).join('')}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, BTN_N, LEDG_N and LEDR_N,
 *  the snap-off part's LEDs and buttons. */
export function icebreakerPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the power (the USB): a switch by the USB, ON up, its LED the board's PWR LED
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'icb-power'] });
  // the user button BTN_N
  at('btn', UBUTTON[0], UBUTTON[1] - 15, { k: 0, res: 'btn_n', cls: 'emu-btn icb-btn', w: 30, h: 30, look: 'grey' });
  at('port', UBUTTON[0], UBUTTON[1] + 24, { res: 'btn_n', k: 0 });
  // the green and red LEDs (LEDG_N, LEDR_N: numbered after LED1..LED5, #2511) beside it
  const n = ledNumbers(board);
  at('led', 91, 313, { k: 0, num: n.ledg_n, part: 'ledg_n', cls: 'emu-led icb-led', w: 12, h: 12 });
  at('led', 91, 335, { k: 0, num: n.ledr_n, part: 'ledr_n', colour: 'red', cls: 'emu-led icb-led', w: 12, h: 12 });
  // the snap-off part: LED1 (red) in the middle of LED2..LED5's cross, Button 1..3 in a column
  for (let i = 0; i < 5; i++) {
    const k = 4 - i, [x, y] = LED_AT[k];
    at('led', x, y - 6, { k, ...(LED_AT[k][2] === 1 ? { colour: 'red' } : {}), cls: 'emu-led icb-led', w: 12, h: 12 });
  }
  for (let i = 0; i < 3; i++) {
    const k = 2 - i, y = BTN_Y(k);
    at('silk', BTN_X, y - 38, { text: `Button ${k + 1}` });
    at('btn', BTN_X, y - 15, { k, cls: 'emu-btn icb-btn', w: 30, h: 30, look: 'grey' });
    at('port', BTN_X, y + 26, { res: 'btn', k });
  }
  return out;
}

/** The modules over PMOD1A / PMOD1B (#2297), each when the board has its resources: a breadboard with the 4-digit
 *  display (its segments on PMOD1A, its anodes on PMOD1B's lower row, by wires) and the 4 switches' module plugged into
 *  PMOD1B's upper row; or the PmodVGA plugged into both (#2517, #3745): its two headers, its VGA connector on its far
 *  edge, the colours' and syncs' pins. */
