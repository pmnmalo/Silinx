// Silinx - Board Emulator: the Numato Elbert V2 drawn as the real board (#3745). Our own drawing, after the board's
// photo, its schematic and its dimensions' figure (Numato's documentation, #10721): each part where it is, in proportion
// (the board 122 x 86 mm, 900 x 634), with its silkscreen names.
import { BOARD_ART } from '/core/circuit-boards.js';
import { svgText as text, ic } from './emulator-pcb.js';

const { w: W, h: H, pitch: P } = BOARD_ART['elbert-v2'];
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const holes = [[23, 23], [877, 23], [23, 612], [877, 612]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="10" fill="#e3d9b0"/><circle cx="${x}" cy="${y}" r="6" fill="#0b0b0b"/>`).join('');
// a right-angle socket P1, P2, P4 or P6, its pin 1 at (x, 544), the upper right one, 2 under it, 11 and 12 at the left: its
// bent pins, its black body to the board's lower edge, its supplies named over them
const unit = (x, name) => {
  const x0 = x - 5 * P;
  return `<rect x="${x0 - 9}" y="575" width="${5 * P + 18}" height="${H - 575}" rx="2" fill="#151515" stroke="#333"/>`
    + Array.from({ length: 12 }, (_, i) => { const cx = x - (i >> 1) * P, cy = 544 + (i % 2) * P; return `<rect x="${cx - 2}" y="${cy}" width="4" height="${578 - cy}" fill="#d8c67e"/><rect x="${cx - 5}" y="${cy - 5}" width="10" height="10" ${i ? 'rx="5" ' : ''}fill="#d8c67e"/>`; }).join('')
    + text((x0 + x) / 2 + 8, 530, name, { size: 9 }) + text(x0 + 3, 522, '3V3', { size: 6, rotate: true, weight: 'normal' }) + text(x0 + P + 3, 522, 'GND', { size: 6, rotate: true, weight: 'normal' })
    + [[x0 - 16, 547, '11'], [x0 - 16, 566, '12'], [x + 14, 547, '1'], [x + 14, 566, '2']].map(([a, b, t]) => text(a, b, t, { size: 7, weight: 'normal' })).join('');
};
// a pin header's square pads: at x, from y on, n of them, 0.1 inch apart
const pads = (x, y, n) => Array.from({ length: n }, (_, i) => `<circle cx="${x}" cy="${y + i * P}" r="4" fill="#d8c67e"/>`).join('');

// where the parts are (their centres)
// (its right-angle sockets, by their pin 1's x; the names by P5's pins)
const SOCKETS = [[343, 'P4'], [496, 'P2'], [648, 'P6'], [801, 'P1']];
const P5_NAMES = [[93, 602, '1', 'end'], [93, 583, '2', 'end'], [198, 583, '3V3', 'start'], [198, 602, 'GND', 'start']];
const POWER = [92, 262];
// the 3 digits S3 (left), S2, S1 by their enables' pins (Numato's diagram: Enable 1..3 on P120, P121, P124)
const DIGIT_AT = { P120: ['S3', 169], P121: ['S2', 244], P124: ['S1', 319] }, DIG_X = [169, 244, 319], DIG_Y = 419;
const LED_X = (k) => 553 + k * 34, LED_Y = 455;            // D8 (left) .. D1: LED0 .. LED7, by its schematic (#10721)
const DIP_X = 851, DIP_Y = (k) => 394 + k * P;             // the DIP switch upright: DPSwitch0 (top, its 8) .. 7, ON to the left
// the push buttons SW1..SW6 (Switch0..5), their places on the board
const BTN_AT = [[735, 183], [834, 183], [787, 239], [834, 293], [787, 344], [735, 293]];

/** Its drawing (the circuit editor's Elbert V2 too, #6610: web/js/circuit-draw-board.js). */
export function elbertV2Art(board) {
  const segs = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((s, i) => `${s}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`dp(${pinsOf(board, 'dp')[0] ?? ''})`);
  return `
    <defs><linearGradient id="elbpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7a32"/><stop offset="1" stop-color="#256628"/></linearGradient></defs>
    <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="8" fill="url(#elbpcb) #2f7a32" stroke="#174a19" stroke-width="3"/>
    ${holes}
    <rect x="0" y="58" width="82" height="67" rx="3" fill="#111" stroke="#000"/><circle cx="24" cy="92" r="15" fill="#2b2b2b"/><circle cx="24" cy="92" r="5" fill="#888"/>
    ${text(46, 138, 'DC BARREL JACK', { size: 7 })}
    <rect x="37" y="152" width="20" height="59" fill="#111" stroke="#444"/>${pads(47, 163, 3)}
    ${text(70, 149, 'V-SELECT', { size: 6, weight: 'normal' })}${text(24, 180, '1-2 USB PWR  2-3 EXT PWR', { size: 5, rotate: true, weight: 'normal' })}
    <rect x="95" y="164" width="10" height="18" fill="#d18a1a"/>${text(106, 158, 'POWER', { size: 6, weight: 'normal' })}${text(100, 194, 'D10', { size: 7 })}
    <rect x="0" y="231" width="58" height="57" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="248" width="34" height="23" rx="2" fill="#55595f"/>${text(29, 300, 'USB', { size: 9 })}
    ${ic(138, 27, 67, 53, ['LM317'], 9)}${ic(246, 27, 67, 53, ['LM317'], 9)}${ic(185, 119, 68, 52, ['LM317'], 9)}
    ${ic(307, 162, 54, 40, ['M25P16'], 8)}
    ${ic(111, 223, 54, 68, ['PIC'], 9)}
    <rect x="186" y="218" width="20" height="114" fill="#111" stroke="#444"/>${pads(196, 228, 6)}${text(218, 254, 'ICSP', { size: 7, rotate: true })}
    <rect x="221" y="272" width="20" height="39" fill="#111" stroke="#444"/>${pads(231, 282, 2)}${text(253, 292, 'FWUP', { size: 7, rotate: true })}
    <rect x="84" y="302" width="84" height="38" rx="19" fill="#d8dbe0" stroke="#7b8088"/>${text(126, 324, '12MHz', { size: 7, weight: 'normal', fill: '#333' })}
    <rect x="29" y="307" width="20" height="77" fill="#111" stroke="#444"/>${pads(39, 317, 4)}${text(58, 350, 'P8', { size: 8, anchor: 'start' })}
    <rect x="23" y="394" width="58" height="187" rx="2" fill="#151515" stroke="#333"/>${pads(42, 432, 7)}${pads(61, 432, 7)}
    ${text(94, 412, 'JTAG', { size: 9, rotate: true })}${text(90, 576, 'P3', { size: 8 })}
    <rect x="334" y="0" width="230" height="119" rx="3" fill="#151515" stroke="#000"/><rect x="380" y="0" width="141" height="10" fill="#b9bec6" stroke="#6b7079"/>
    ${[360, 538].map((cx) => `<rect x="${cx - 14}" y="38" width="28" height="78" rx="2" fill="#c3c7cd" stroke="#6b7079"/><circle cx="${cx}" cy="85" r="8" fill="#6b7079"/>`).join('')}
    ${text(449, 134, 'VGA')}
    <rect x="595" y="0" width="98" height="81" rx="3" fill="#111" stroke="#000"/><rect x="626" y="0" width="36" height="10" fill="#2b2b2b"/><circle cx="644" cy="42" r="12" fill="#2b2b2b"/>
    ${text(644, 96, 'STEREO JACK', { size: 8 })}
    <rect x="732" y="7" width="104" height="118" rx="3" fill="#b9bec6" stroke="#6b7079"/><rect x="748" y="7" width="72" height="16" fill="#8d939b"/>
    ${text(784, 139, 'MICRO SD', { size: 8 })}
    ${ic(411, 200, 177, 177, [], 10)}${text(500, 276, 'SPARTAN-3A', { size: 12, fill: '#ddd' })}${text(500, 294, (board.device?.part || 'XC3S50A').toUpperCase(), { size: 9, weight: 'normal', fill: '#bbb' })}
    ${text(500, 310, 'TQG144', { size: 8, weight: 'normal', fill: '#bbb' })}
    ${BTN_AT.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="26" fill="#1d1d1d" stroke="#000"/>`).join('')}
    ${Array.from({ length: 8 }, (_, k) => `<rect x="815" y="${DIP_Y(k) - 4}" width="18" height="8" fill="#c3c7cd"/>`).join('')}
    <rect x="${DIP_X - 19}" y="375" width="38" height="169" rx="2" fill="#2f6fc9" stroke="#1a4a8f"/>
    ${text(880, 382, '8', { size: 7 })}${text(880, 547, '1', { size: 7 })}${text(DIP_X, 556, 'ON   OFF', { size: 6, weight: 'normal' })}${text(807, 512, 'DIP SWITCH', { size: 6, rotate: true })}
    ${DIG_X.map((x) => `<rect x="${x - 37}" y="${DIG_Y - 47}" width="74" height="93" rx="2" fill="#e4e4e4" stroke="#999"/><rect x="${x - 33}" y="${DIG_Y - 44}" width="66" height="87" fill="#202020"/>`).join('')}
    ${text(122, DIG_Y, '7 SEGMENT DISPLAYS', { size: 6, rotate: true, weight: 'normal' })}
    ${segs.map((t, i) => text(DIG_X[0] - 36 + i * 28, DIG_Y + 60, t, { size: 6, anchor: 'start', weight: 'normal' })).join('')}
    ${text(462, 462, 'ELBERT V2', { size: 11 })}
    ${SOCKETS.map(([x, name]) => unit(x, name)).join('')}
    <rect x="99" y="570" width="${4 * P + 20}" height="39" rx="2" fill="#151515" stroke="#333"/>${Array.from({ length: 5 }, (_, i) => pads(109 + i * P, 580, 2)).join('')}
    ${text(147, 563, 'P5', { size: 9 })}${P5_NAMES.map(([x, y, t, anchor]) => text(x, y, t, { size: 7, anchor, weight: 'normal' })).join('')}`;
}

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the 3 digits, D1..D8,
 *  the push buttons SW1..SW6, the DIP switch. */
export function elbertV2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright right of the USB, its LED under it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'elb-power'] });
  // the 3 digits, each where its enable's pin is
  for (let i = 0; i < 3; i++) {
    const k = 2 - i, [name, x] = DIGIT_AT[pinsOf(board, 'an')[k]] ?? [];
    if (!name) continue;
    at('silk', x, DIG_Y - 60, { text: name });
    at('digit', x, DIG_Y - 43, { k, wrap: 'elb-dig' });
  }
  // D8..D1: LED0..LED7, left to right, their names over them, their ports under them
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = LED_X(k);
    at('silk', x, LED_Y - 22, { text: `D${8 - k}` });
    at('led', x, LED_Y - 6, { k, cls: 'emu-led b2-led elb-led', w: 10, h: 12 });
    at('port', x, LED_Y + 6, { res: 'led', k, wrap: 'elb-vport' });
  }
  // the push buttons SW1..SW6 (Switch0..5), their names over them
  for (let i = 0; i < 6; i++) {
    const k = 5 - i, [x, y] = BTN_AT[k];
    at('silk', x, y - 34, { text: `SW${k + 1}` });
    at('btn', x, y - 16, { k, cls: 'emu-btn elb-btn', w: 32, h: 32, look: 'white' });
    at('port', x, y + 27, { res: 'btn', k });
  }
  // the DIP switch, upright: DPSwitch0 (top) .. 7, each toggle ON (closed: the input reads 0) to the left; its ports right of it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    at('sw', DIP_X, DIP_Y(k) - 7, { k, res: 'dip', cls: 'emu-sw elb-dip', w: 28, h: 14 });
    at('port', DIP_X + 32, DIP_Y(k) - 5, { res: 'dip', k });
  }
  return out;
}
