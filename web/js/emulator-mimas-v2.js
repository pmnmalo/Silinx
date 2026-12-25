// Silinx - Board Emulator: the Numato Mimas V2 drawn as the real board (#3745). Our own drawing, after the board's
// photo and the figure of its dimensions (Numato's documentation): each part where it is, as it is turned, in proportion
// (120 x 73 mm, 7.5 units a mm, #10538), with its silkscreen names.
import { svgText as text, ic } from './emulator-pcb.js';

const W = 900, H = 548;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const holes = [[30, 30], [870, 30], [30, 518], [870, 518]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#d8c67e"/><circle cx="${x}" cy="${y}" r="6" fill="#0b0b0b"/>`).join('');
// a right-angle 2 x 6 female header (P6..P9), its pins' two rows behind its body, which reaches the bottom edge: pin 1 at the
// upper right, pin 2 under it; 3V3 and GND name its two left columns (pins 11, 12 and 9, 10)
const header12 = (x, name) => Array.from({ length: 12 }, (_, i) => `<rect class="mv2-hpin" x="${x + 7 + (i % 6) * 19.05}" y="${i < 6 ? 452 : 471}" width="7" height="${i < 6 ? 16 : 13}" fill="#c9a94a"/>`).join('')
  + `<rect x="${x}" y="483" width="115" height="62" rx="2" fill="#151515" stroke="#333"/>`
  + text(x + 58, 440, name, { size: 9 }) + ['3V3', 'GND'].map((t, i) => text(x + 13 + i * 19.05, 446, t, { size: 6, anchor: 'start', weight: 'normal', rotate: true })).join('')
  + [['11', -4, 458, 'end'], ['12', -4, 477, 'end'], ['1', 119, 458, 'start'], ['2', 119, 477, 'start']].map(([t, dx, y, anchor]) => text(x + dx, y, t, { size: 6, anchor, weight: 'normal' })).join('');

// where the parts are (their centres)
const POWER = [44, 434];
const DIG_X = (i) => 134 + i * 77, DIG_Y = 338;            // S1 (left) .. S3: AN2 .. AN0 (SevenSegmentEnable[2..0])
const LED_X = (i) => 452 + i * 30, LED_Y = 383;            // D1 (left) .. D8: LED0 .. LED7
const DIP_X = (i) => 729 + i * 19.05, DIP_Y = 450;            // positions 1 (left) .. 8: DPSwitch7 .. DPSwitch0, ON up
// the push buttons SW1..SW6 (Switch0..5), their places on the board
const BTN_AT = [[703, 299], [837, 299], [770, 366], [770, 232], [703, 185], [837, 185]];

/** Its drawing (the circuit editor's Mimas V2 too, #6612: web/js/circuit-draw-board.js). */
export function mimasV2Art(board) {
  const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((s, i) => `${s}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`h(${pinsOf(board, 'dp')[0] ?? ''})`);
  return `
    <defs><linearGradient id="mv2pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232326"/><stop offset="1" stop-color="#161618"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8" fill="url(#mv2pcb) #232326" stroke="#000" stroke-width="3"/>
    ${holes}
    <rect x="0" y="92" width="74" height="67" rx="3" fill="#111" stroke="#000"/><circle cx="22" cy="126" r="14" fill="#2b2b2b"/><circle cx="22" cy="126" r="5" fill="#888"/>
    ${text(37, 172, 'DC JACK', { size: 8 })}${text(78, 172, 'J1', { size: 7, weight: 'normal' })}
    <rect x="0" y="208" width="50" height="58" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="222" width="30" height="30" rx="2" fill="#55595f"/>${text(8, 280, 'USB MINI', { size: 8, anchor: 'start' })}
    <rect x="35" y="293" width="19" height="78" fill="#111" stroke="#444"/>${Array.from({ length: 4 }, (_, i) => `<circle cx="44.5" cy="${304 + i * 19}" r="4" fill="#d8c67e"/>`).join('')}
    ${['3V3', 'AN1', 'AN2', 'GND'].map((t, i) => text(31, 306 + i * 19, t, { size: 6, anchor: 'end', weight: 'normal' })).join('')}${text(57, 334, 'P4', { size: 8, anchor: 'start' })}
    <rect x="73" y="11" width="191" height="59" rx="3" fill="#111" stroke="#000"/><rect x="81" y="19" width="175" height="43" fill="#050505"/>
    ${Array.from({ length: 14 }, (_, i) => `<rect x="${108 + (i >> 1) * 19.05}" y="${i % 2 ? 48 : 29}" width="6" height="6" fill="#c9a94a"/>`).join('')}
    ${text(258, 83, 'JTAG', { size: 9 })}${text(68, 66, 'P1', { size: 8, anchor: 'end' })}
    ${['NC', 'NC', 'TDI', 'TDO', 'TCK', 'TMS', 'VREF'].map((t, i) => text(113 + i * 19.05, 76, t, { size: 6, weight: 'normal', rotate: true, anchor: 'end' })).join('')}
    <rect x="119" y="126" width="20" height="58" fill="#111"/>${[0, 1, 2].map((i) => `<rect x="125" y="${133 + i * 19}" width="8" height="8" fill="#c9a94a"/>`).join('')}<rect x="120" y="147" width="18" height="36" rx="2" fill="#2a6fd1"/>
    ${text(129, 120, 'K1', { size: 8 })}${text(152, 156, 'POWER SELECT', { size: 6, rotate: true, weight: 'normal' })}
    <rect x="203" y="111" width="36" height="14" rx="1" fill="#e9e9e9"/><rect x="206" y="114" width="12" height="8" fill="#222"/>${text(265, 140, 'SW7', { size: 8, anchor: 'start' })}
    ${ic(222, 152, 42, 57, ['PIC'], 7)}${text(262, 224, 'IC1', { size: 7, weight: 'normal' })}
    <rect x="304" y="149" width="36" height="86" rx="18" fill="#c3c7cd" stroke="#6b7079"/>${text(345, 192, 'Q1', { size: 7, anchor: 'start', weight: 'normal' })}
    <rect x="101" y="224" width="114" height="20" fill="#111" stroke="#444"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${107 + i * 19.05}" y="230" width="7" height="7" fill="#c9a94a"/>`).join('')}${text(158, 218, 'P2', { size: 7, weight: 'normal' })}${text(207, 255, 'ICSP', { size: 7, weight: 'normal' })}
    <rect x="102" y="253" width="37" height="20" fill="#111" stroke="#444"/>${[0, 1].map((i) => `<rect class="mv2-p3" x="${107 + i * 19.05}" y="259" width="7" height="7" fill="#c9a94a"/>`).join('')}${text(98, 266, 'P3', { size: 7, anchor: 'end', weight: 'normal' })}${text(143, 266, 'FW UP', { size: 7, anchor: 'start', weight: 'normal' })}
    <rect x="287" y="0" width="235" height="22" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="332" y="22" width="145" height="98" rx="3" fill="#151515"/>
    <path d="M347,34 h115 l-10,58 h-95 z" fill="#2a2a2a"/>${[314, 496].map((cx) => `<rect x="${cx - 12}" y="20" width="24" height="82" rx="2" fill="#c3c7cd" stroke="#6b7079"/><circle cx="${cx}" cy="85" r="6" fill="#6b7079"/>`).join('')}
    ${text(404, 134, 'VGA')}${text(524, 133, 'J2', { size: 7, weight: 'normal' })}
    <rect x="572" y="0" width="101" height="79" rx="3" fill="#111" stroke="#000"/><rect x="603" y="0" width="38" height="12" fill="#2b2b2b"/><circle cx="622" cy="42" r="12" fill="#2b2b2b"/>
    ${text(622, 94, 'AUDIO', { size: 9 })}${text(622, 105, 'CON1', { size: 7, weight: 'normal' })}
    <rect x="729" y="7" width="105" height="119" rx="3" fill="#b9bec6" stroke="#6b7079"/><rect x="744" y="7" width="75" height="16" fill="#8d939b"/>
    ${text(781, 141, 'MICRO SD', { size: 8 })}${text(836, 141, 'U2', { size: 7, weight: 'normal' })}
    ${ic(381, 194, 61, 70, ['LPDDR'], 8)}${text(437, 276, 'U9', { size: 7, anchor: 'start', weight: 'normal' })}
    ${ic(474, 165, 114, 113, [], 9)}${text(474, 160, 'U5', { size: 7, anchor: 'start', weight: 'normal' })}${text(531, 216, 'SPARTAN-6', { size: 10, fill: '#ddd' })}${text(531, 232, (board.device?.part || 'XC6SLX9').toUpperCase(), { size: 8, weight: 'normal', fill: '#bbb' })}
    <rect x="511" y="297" width="38" height="32" rx="2" fill="#d8dbe0" stroke="#7b8088"/>${text(507, 315, 'U10', { size: 7, anchor: 'end', weight: 'normal' })}${text(530, 341, '100MHz', { size: 7, weight: 'normal' })}
    <rect x="592" y="308" width="10" height="26" fill="#d18a1a"/>${text(606, 324, 'D9', { size: 7, anchor: 'start' })}
    ${[0, 1, 2].map((i) => `<rect x="${DIG_X(i) - 38}" y="${DIG_Y - 48}" width="76" height="96" rx="2" fill="#e4e4e4" stroke="#999"/><rect x="${DIG_X(i) - 33}" y="${DIG_Y - 44}" width="66" height="88" fill="#202020"/>`).join('')}
    ${text(DIG_X(0) - 50, DIG_Y, '7 SEGMENT DISPLAY', { size: 6, rotate: true, weight: 'normal' })}
    ${segs.map((s, i) => text(DIG_X(0) - 36 + i * 29, DIG_Y - 54, s, { size: 6, anchor: 'start', weight: 'normal' })).join('')}
    ${header12(91, 'P6')}${header12(247, 'P7')}${header12(402, 'P8')}${header12(557, 'P9')}
    ${BTN_AT.map(([x, y]) => `<rect x="${x - 29}" y="${y - 12}" width="58" height="24" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>`).join('')}
    <rect x="710" y="${DIP_Y - 17}" width="171" height="34" rx="2" fill="#2f6fc9" stroke="#1a4a8f"/>
    ${text(714, DIP_Y - 21, 'ON', { size: 6, anchor: 'start', weight: 'normal' })}${Array.from({ length: 8 }, (_, i) => text(DIP_X(i), DIP_Y + 27, `${i + 1}`, { size: 6, weight: 'normal' })).join('')}
    ${text(800, 429, 'DIP SWITCH', { size: 8 })}${text(705, 454, 'P5', { size: 8, anchor: 'end' })}
    ${text(783, 530, 'MIMAS V2', { size: 9 })}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the 3 digits, D1..D8,
 *  the push buttons SW1..SW6, the DIP switch, each named. */
export function mimasV2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright under P4 by the USB, its LED under it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'mv2-power'] });
  // the 3 digits S1..S3: SevenSegmentEnable[2..0]
  for (let i = 0; i < 3; i++) {
    const k = 2 - i, x = DIG_X(i);
    at('digit', x, DIG_Y - 43, { k, wrap: 'mv2-dig' });
    at('silk', x, DIG_Y + 50, { text: `S${i + 1}(${pinsOf(board, 'an')[k] ?? ''})` });
    at('port', x, DIG_Y + 61, { res: 'an', k });
  }
  // D1..D8: LED0..LED7, each named with its pin
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = LED_X(k);
    at('silk', x, LED_Y - 22, { text: `D${k + 1}` });
    at('led', x, LED_Y - 6, { k, cls: 'emu-led b2-led mv2-led', w: 10, h: 12 });
    at('port', x, LED_Y + 4, { res: 'led', k, wrap: 'mv2-vport' });
  }
  // the push buttons SW1..SW6 (Switch0..5), their names over them
  for (let i = 0; i < 6; i++) {
    const k = 5 - i, [x, y] = BTN_AT[k];
    at('silk', x, y - 26, { text: `SW${k + 1}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('btn', x, y - 9, { k, cls: 'emu-btn mv2-btn', w: 22, h: 18, look: 'grey' });
    at('port', x, y + 14, { res: 'btn', k });
  }
  // the DIP switch: positions 1..8 = DPSwitch7..0, ON (closed: the input reads 0) up; the ports under it, upright
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = DIP_X(i);
    at('sw', x, DIP_Y - 12, { k, cls: 'emu-sw mv2-dip', w: 12, h: 24 });
    at('port', x, DIP_Y + 32, { res: 'sw', k, wrap: 'mv2-vport' });
  }
  return out;
}
