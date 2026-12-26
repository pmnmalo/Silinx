// Silinx - Board Emulator: the Papilio One drawn as the real board (#3745). Our own drawing, after the board's photo
// in its datasheet: each part where it is, in proportion (the board 800 x 782), with its silkscreen names. The board has
// no LEDs, switches or buttons of its own: its wings' pins carry the design's ports, named beside them.
import { svgText as text, ic } from './emulator-pcb.js';
import { BOARD_ART, PAPILIO_WINGS, wingPlace } from '/core/circuit-boards.js';

// (its size and its wings' pins where the circuit's Papilio One has them, #6610: core/circuit-boards.js)
const A = BOARD_ART['papilio-one'], { w: W, h: H } = A;
// a wing's pin `r` (0..15, or a supply by its pin `k`) on the board, where the circuit's Papilio One has it (#10720)
const { wing_a: WA, wing_b: WB, wing_c: WC } = PAPILIO_WINGS, POWER_PINS = [0, 1, 2, 3, 8, 9, 10, 11];
const at = (w, r, k) => { const [dx, dy] = wingPlace(w, r, k); return [A.pin1[0] + dx * A.pitch, A.pin1[1] + dy * A.pitch]; };
// a wing header: its column of 16 signals, its supplies beside it
const wing = (w) => [...Array(16).keys()].map((k) => at(w, k)).concat(POWER_PINS.map((k) => at(w, '', k))).map(([cx, cy]) =>
  `<rect x="${cx - 9}" y="${cy - 9}" width="18" height="18" rx="2" fill="#e8d0a0"/><circle cx="${cx}" cy="${cy}" r="5" fill="#2a1a10"/>`).join('');
const holes = [[8, 390], [8, 560], [792, 300], [792, 510]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#f2f2f2"/>`).join('');

// where the parts are (their centres)
const POWER = [196, 74];
// the signal columns: C (Wing2, left edge), B and A (Wing1, right edge)
const [X_C, X_B, X_A] = [WC, WB, WA].map((w) => at(w, 0)[0]);

/** Its drawing (the circuit editor's Papilio One too, #6610: web/js/circuit-draw-board.js). */
export function papilioOneArt(board) {
  return `
    <defs><linearGradient id="papcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d42a1e"/><stop offset="1" stop-color="#b51f15"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="4" fill="url(#papcb) #d42a1e" stroke="#6a0f0a" stroke-width="3"/>
    ${holes}
    <rect x="22" y="0" width="126" height="117" rx="4" fill="#151515" stroke="#000"/><circle cx="85" cy="40" r="22" fill="#2b2b2b"/><circle cx="85" cy="40" r="7" fill="#888"/>
    ${text(230, 46, 'PWR', { size: 10, anchor: 'start' })}
    <rect x="333" y="0" width="94" height="63" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="350" y="6" width="60" height="24" rx="3" fill="#55595f"/>${text(450, 40, 'USB', { size: 14, rotate: true })}
    ${ic(517, 90, 90, 90, [], 8)}<rect x="660" y="108" width="62" height="36" rx="14" fill="#c3c7cd" stroke="#6b7079"/>${text(690, 98, 'X1', { size: 9 })}
    <rect x="694" y="214" width="12" height="8" fill="#e9e9e9"/><rect x="694" y="232" width="12" height="8" fill="#e9e9e9"/>${text(716, 222, 'RX', { size: 10, anchor: 'start' })}${text(716, 242, 'TX', { size: 10, anchor: 'start' })}
    ${Array.from({ length: 6 }, (_, i) => `<rect x="${466 + i * 32}" y="${216}" width="18" height="18" rx="2" fill="#e8d0a0"/>`).join('')}
    ${['TMS', 'TDI', 'TDO', 'TCK', 'GND', 'REF'].map((t, i) => text(475 + i * 32, 252, t, { size: 8, weight: 'normal' })).join('')}
    <rect x="417" y="150" width="22" height="44" rx="2" fill="#151515"/>${text(400, 172, 'PWRSELECT', { size: 7, rotate: true, weight: 'normal' })}
    ${ic(80, 130, 80, 50, [], 7)}${ic(170, 140, 60, 40, [], 7)}${ic(250, 140, 60, 40, [], 7)}${ic(210, 200, 70, 40, [], 7)}
    <rect x="207" y="300" width="64" height="48" rx="3" fill="#c3c7cd" stroke="#6b7079"/>${text(239, 330, '32MHz', { size: 8, weight: 'normal', fill: '#333' })}${text(239, 366, 'OSC', { size: 9 })}
    ${[0, 1, 2].map((i) => `<rect x="${330 + i * 24}" y="${290}" width="18" height="34" rx="2" fill="#151515"/>`).join('')}${text(370, 344, 'VCCO', { size: 10 })}
    ${ic(310, 405, 180, 198, [], 9)}${text(400, 495, 'SPARTAN-3E', { size: 12, fill: '#ddd' })}${text(400, 513, (board.device?.part || 'XC3S500E').toUpperCase(), { size: 10, weight: 'normal', fill: '#bbb' })}
    ${text(330, 396, 'S3E', { size: 12, anchor: 'start' })}
    ${ic(226, 690, 60, 64, [], 7)}${text(256, 680, 'U7', { size: 9 })}
    ${text(400, 660, 'Papilio One', { size: 18 })}${text(400, 680, 'BPC3003', { size: 10, weight: 'normal' })}
    ${wing(WC)}${wing(WB)}${wing(WA)}
    ${text(X_C, 268, 'C', { size: 14 })}${text(X_B, 268, 'B', { size: 14 })}${text(X_A, 268, 'A', { size: 14 })}
    ${text(X_C, 762, 'WING2', { size: 11 })}${text((X_A + X_B) / 2, 762, 'WING1', { size: 11 })}
    ${POWER_PINS.map((k) => text(at(WC, '', k)[0] - 13, at(WC, '', k)[1] + 4, ['GND', '2V5', '3V3', '5V'][k % 4], { size: 8, anchor: 'end', weight: 'normal' })).join('')}`;
}

// (#10936) the VGA connector's signals on wing B's pins 0..9, on the + VGA board, whose other pins there are wing_b10_15's
const VGA_ON_B = [['vga_vsync', 0], ['vga_hsync', 0], ['vga_blue', 0], ['vga_blue', 1], ...[0, 1, 2].map((k) => ['vga_green', k]), ...[0, 1, 2].map((k) => ['vga_red', k])];

/** Its parts' places, in the order the layout puts them (emulator-basys2.js basys2Places's form): the power switch, the wings' pins
 *  numbered, the design's ports beside them. */
export function papilioOnePlaces(board) {
  const vga = board.resources.some((r) => r.name === 'vga_red'), onB = (k) => VGA_ON_B[k] ?? ['wing_b10_15', k - VGA_ON_B.length];
  const out = [], put = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the jack, its LED the PWR LED
  put('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'pap-power'] });
  // the wings' pins 0..15, each numbered, the design's port on it beside it, inside the board (A's left of B's)
  for (let k = 15; k >= 0; k--) for (const [res, w, silk, port] of [['wing_c', WC, 108, 146], ['wing_b', WB, 632, 602], ['wing_a', WA, 768, 540]]) {
    const y = at(w, k)[1] - 7;
    put('silk', silk, y, { text: `${k}` });
    const [on, i] = vga && res === 'wing_b' ? onB(k) : [res, k];
    put('port', port, y, { res: on, k: i });
  }
  return out;
}
