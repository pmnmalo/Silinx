// Silinx - Board Emulator: the Tang Nano 1K drawn as the real board (#6984). Our own drawing, after the board's rendering and
// pinout diagram in its maker's wiki, turned as the Tang Nano 4K's is (the USB-C on the left, the LCD connector's end on the right;
// the board 58.4 x 21.3 mm, 871 x 318): each part where it is, with its silkscreen's names (its maker's name not drawn); over and
// under it, the breadboards on its headers P5 and P4 that the board's data puts the examples' LEDs and switches (P5) and display,
// BTN2 and BTN3 or VGA (P4) on.
import { BOARD_ART } from '/core/circuit-boards.js';
import { TANG1K_P4, TANG1K_P5 } from '/core/boards-tangnano9k.js';
import { boardFrame, svgText as text, ic, putPlaces } from './emulator-pcb.js';
import { tangnano9kLayout, BREADBOARD, holeRows, wire, COLOURS } from './emulator-tangnano9k.js';

const A = BOARD_ART.tangnano1k, W = A.w, BH = A.h, T = 190, BB = 210, H = T + BH + BB;   // the board T down, P5's breadboard over it, P4's under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers: P5 along the top edge, P4 along the bottom edge, 20 pins each, pin 1 at the LCD connector's end (core/circuit-boards.js:
// the circuit's Tang Nano 1K's pins, its P4 7 pitches under P5)
const PIN_X = (j) => A.pin1[0] - j * A.pitch, P5_Y = A.pin1[1], P4_Y = P5_Y + 7 * A.pitch;
const rowOf = (pin) => (TANG1K_P5.includes(pin) ? TANG1K_P5 : TANG1K_P4);
const pinX = (pin) => PIN_X(Math.max(0, rowOf(pin).indexOf(pin)));
const onP4 = (pin) => TANG1K_P4.includes(pin);
const headerRow = (y) => Array.from({ length: 20 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="10" fill="#e8d84a"/><circle cx="${PIN_X(j)}" cy="${y}" r="5" fill="#2a2410"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, p.replace(/^BL_/, ''), { size: p.length > 4 ? 6 : 8, weight: 'normal' })).join('');

// where the parts are (their centres, on the board)
const POWER = [124, 160];
const BTN_AT = [[37, 272], [37, 46]];                      // KEY_A (P4's side), KEY_B (P5's): btn[0..1]
const RGB_AT = [433, 243];                                 // the RGB LED, on AN0..AN2's lines
// over P5: LD7..LD0, SW3..SW0, each over its pin; under P4: the display AN3..AN0 or the VGA connector, BTN2, BTN3 under their pins
const TOP_Y = T - 92, BOT_Y = T + BH + 52;
const DIG_X = (i) => 490 + i * 54, DIG_Y = T + BH + 118;

/** Sipeed Tang Nano 1K: black PCB. The USB-C on the left end, the keys B (top) and A (bottom) beside it, the BL702, the 27 MHz
 *  crystal, the GW1NZ-LV1 in the middle with the RGB LED under it, the LCD's 40-pin FPC connector at the right end, the board's
 *  name under it; the headers P5 (top) and P4 (bottom) along the long edges. The board has no power switch (the USB powers it):
 *  the emulator's is by the USB-C. Over it, the breadboard on P5 (LD0..LD7, SW0..SW3, or BTN2 and BTN3 on the + VGA board); under
 *  it, the breadboard on P4 (BTN2, BTN3, the 4-digit display, its AN0..AN2 the RGB LED's lines; or VGA). */
export function tangnano1kLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (n) => board.resources.some((r) => r.name === n), hasDisp = has('an'), hasVga = has('vga_hsync');
  const art = `${topBreadboard(board)}${bottomBreadboard(board, hasDisp, hasVga)}<g transform="translate(0 ${T})">` + tangnano1kArt(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under P5's breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => putAt(h('span', { class: `emu-silk tn1-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(tangnano1kPlaces(board), { h, put, silk: 'emu-silk tn1-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // P5's breadboard: LD0..LD7 and SW0..SW3 over their pins, their ports over them
  if (has('led')) for (let i = 0; i < 8; i++) {
    const k = 7 - i, p = pinsOf(board, 'led')[k];
    part(putAt(mkLed(k, 'emu-led b2-led tn9-bbled'), pinX(p), TOP_Y), `led${k}`);
    silk(`LD${k}`, pinX(p), TOP_Y - 18, 'tn1-dark');
    port('led', k, pinX(p), TOP_Y - 62, 'tn9-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, p = pinsOf(board, 'sw')[k];
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), pinX(p), TOP_Y - 14), `sw${k}`);
    silk(`SW${k}`, pinX(p), TOP_Y - 30, 'tn1-dark');
    port('sw', k, pinX(p), TOP_Y - 74, 'tn9-vport');
  }
  // BTN2, BTN3 by their pins (BTN0 and BTN1 the board's keys): under P4, or over P5 on the + VGA board
  for (let i = 0; i < 2; i++) {
    const k = 3 - i, p = pinsOf(board, 'btn')[k], under = onP4(p), y = under ? BOT_Y : TOP_Y - 6;
    part(putAt(mkButton(k, 'emu-btn tn9-btn'), pinX(p), y), `btn${k}`);
    silk(`BTN${k}`, pinX(p), under ? y + 36 : y - 22, 'tn1-dark');
    port('btn', k, pinX(p), under ? y + 48 : y - 66, 'tn9-vport');
  }
  // P4's breadboard: the 4-digit display (AN3..AN0), its ports under it
  if (!hasDisp) return wrap;
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 36, 'tn1-dark');
    port('an', k, x, DIG_Y + 48);
  }
  return wrap;
}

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

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, the keys A and B. */
export function tangnano1kPlaces() {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tn9-power'] });
  // KEY_A, KEY_B (btn[0..1], active low) on the board, their ports right of them
  for (let k = 0; k < 2; k++) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 12, { k, part: `btn${k}`, cls: 'emu-btn tn9-btn', w: 24, h: 24, look: 'grey' });
    at('port', x + 68, y + (k ? 34 : -34), { res: 'btn', k });
  }
  return out;
}

/** P5's breadboard over the board: LD0..LD7 and SW0..SW3 (or BTN2, BTN3), each over its pin, wired to it. */
function topBreadboard(board) {
  const pinY = T + P5_Y;
  const ins = [...pinsOf(board, 'sw'), ...pinsOf(board, 'btn').slice(2).filter((p) => !onP4(p))];
  const ioWires = [['led', TOP_Y + 10, pinsOf(board, 'led')], ['sw', TOP_Y + 4, ins]].map(([, y, pins]) => pins.map((p, i) => wire(pinX(p), y, pinX(p), pinY, COLOURS[i % 8])).join('')).join('');
  return `<g data-module="io"><rect x="20" y="8" width="${W - 40}" height="${T - 30}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, 18, 74)}${holeRows(32, T - 46, 74)}${text(32, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}
    ${ioWires}</g>`;
}

/** P4's breadboard under the board: BTN2 and BTN3 under their pins; the 4-digit display (its segments and DP on P4, AN3 on
 *  P4's pin 3, AN0..AN2 on the RGB LED's lines, not wired here), or a VGA connector, as the board's data has them. */
function bottomBreadboard(board, hasDisp, hasVga) {
  const pinY = T + P4_Y, y0 = T + BH + 14;
  const btnWires = pinsOf(board, 'btn').slice(2).filter(onP4).map((p, i) => wire(pinX(p), BOT_Y - 12, pinX(p), pinY, COLOURS[(i + 4) % 8])).join('');
  const base = `<rect x="20" y="${y0}" width="${W - 40}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, y0 + 8, 74)}${holeRows(32, y0 + BB - 46, 74)}`;
  if (hasDisp) {
    const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
    const an = pinsOf(board, 'an'), anText = `AN0..AN2(${an.slice(0, 3).join(' ')}: RGB) AN3(${an[3] ?? ''})`;
    const segPins = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')];
    return `<g data-module="display">${base}
    <rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
    ${segs.map((t, i) => text(60 + (i % 4) * 66, T + BH + 118 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
    ${text(60, T + BH + 146, anText, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })}
    ${segPins.map((p, i) => wire(DIG_X(3) + 32 - i * 5, DIG_Y - 36, pinX(p), pinY, COLOURS[i])).join('')}
    ${wire(DIG_X(0), DIG_Y - 36, pinX(an[3]), pinY, '#7a4a2a')}${btnWires}</g>`;
  }
  if (!hasVga) return `<g data-module="io">${base}${btnWires}</g>`;
  const vgaPins = [['R', 'vga_red'], ['G', 'vga_green'], ['B', 'vga_blue']].map(([c, res]) => `${c}(${pinsOf(board, res).join(' ')})`)
    .concat(`HS(${pinsOf(board, 'vga_hsync')[0] ?? ''}) VS(${pinsOf(board, 'vga_vsync')[0] ?? ''})`);
  const all = ['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].flatMap((r) => pinsOf(board, r));
  const cy = T + BH + 120;
  return `<g data-module="vga">${base}
    <rect x="560" y="${cy}" width="156" height="54" rx="3" fill="#151515"/><rect x="538" y="${cy + 54}" width="200" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/>
    ${text(530, cy + 30, 'VGA', { size: 12, anchor: 'end', fill: '#55503f' })}
    ${vgaPins.map((t, i) => text(60, cy + 4 + i * 15, t, { size: 8, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
    ${all.map((p, i) => wire(570 + i * 14, cy, pinX(p), pinY, COLOURS[i % 8])).join('')}${btnWires}</g>`;
}
// its parts' look: the 9K's (its buttons, breadboard LEDs, upright power switch, upright ports: emulator-tangnano9k.js)
tangnano1kLayout.css = `${tangnano9kLayout.css}
.tn1-silk { font-size: 8px; }
.tn1-dark { color: #3a3628; }
`;
