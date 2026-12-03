// Silinx - Board Emulator: the Tang Nano 4K drawn as the real board (#6961). Our own drawing, after the board's rendering and
// pinout diagram in its maker's wiki, turned as the Tang Nano 20K's is (the USB-C on the left, the HDMI on the right; the board
// 60 x 22.86 mm, 895 x 341): each part where it is, with its silkscreen's names (its maker's name not drawn); over and under it,
// the breadboards on its headers P7 and P6 that the board's data puts the examples' display or VGA (P7) and LEDs, switches,
// BTN2 and BTN3 (P6) on.
import { BOARD_ART } from '/core/circuit-boards.js';
import { TANG4K_P6, TANG4K_P7 } from '/core/boards-tangnano9k.js';
import { boardFrame, svgText as text, ic, putPlaces } from './emulator-pcb.js';
import { tangnano9kLayout, BREADBOARD, holeRows, wire, COLOURS } from './emulator-tangnano9k.js';

const A = BOARD_ART.tangnano4k, W = A.w, BH = A.h, T = 190, BB = 200, H = T + BH + BB;   // the board T down, P7's breadboard over it, P6's under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers: P7 along the top edge, P6 along the bottom edge, 22 pins each, pin 1 at the HDMI's end (core/circuit-boards.js:
// the circuit's Tang Nano 4K's pins, its P6 8 pitches under P7)
const PIN_X = (j) => A.pin1[0] - j * A.pitch, P7_Y = A.pin1[1], P6_Y = P7_Y + 8 * A.pitch;
const rowOf = (pin) => (TANG4K_P7.includes(pin) ? TANG4K_P7 : TANG4K_P6);
const pinX = (pin) => PIN_X(Math.max(0, rowOf(pin).indexOf(pin)));
const headerRow = (y) => Array.from({ length: 22 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="10" fill="#e8d84a"/><circle cx="${PIN_X(j)}" cy="${y}" r="5" fill="#2a2410"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, p, { size: 8, weight: 'normal' })).join('');

// where the parts are (their centres, on the board)
const POWER = [118, 170];
const BTN_AT = [[30, 42], [30, 299]];                      // KEY1 (P7's side), KEY2 (P6's): btn[0..1]
const LED_AT = [640, 66];                                  // the LED, on DP's line (pin 10)
// under P6, each part under its pin: LD0..LD7, SW0..SW3, BTN2, BTN3; over P7, the display AN3..AN0 or the VGA connector
const BOT_Y = T + BH + 52;
const DIG_X = (i) => 330 + i * 54, DIG_Y = 92;

/** Sipeed Tang Nano 4K: black PCB. The USB-C on the left end, the keys KEY1 (top) and KEY2 (bottom) beside it, the BL702 and
 *  a small IC by the USB-C, the board's name, the camera's FPC connector (DVP) across the board, the GW1NSR-4C right of it with
 *  its crystal over it, the flash under it, the LED by the crystal, the HDMI connector on the right end; the headers P7 (top)
 *  and P6 (bottom) along the long edges. The board has no power switch (the USB powers it): the emulator's is by the USB-C.
 *  Over it, the breadboard on P7 (the 4-digit display, its DP on the LED's line, or VGA); under it, the breadboard on P6 (LD0..LD7,
 *  SW0..SW3, BTN2, BTN3; BTN0 and BTN1 the board's keys). */
export function tangnano4kLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (n) => board.resources.some((r) => r.name === n), hasDisp = has('an'), hasVga = has('vga_hsync');
  const art = `${topBreadboard(board, hasDisp, hasVga)}${bottomBreadboard(board)}<g transform="translate(0 ${T})">` + tangnano4kArt(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under P7's breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => putAt(h('span', { class: `emu-silk tn4-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(tangnano4kPlaces(board), { h, put, silk: 'emu-silk tn4-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // P6's breadboard: LD0..LD7, SW0..SW3, BTN2 and BTN3, each under its pin, named with it, its port under it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, p = pinsOf(board, 'led')[k];
    part(putAt(mkLed(k, 'emu-led b2-led tn9-bbled'), pinX(p), BOT_Y), `led${k}`);
    silk(`LD${k}`, pinX(p), BOT_Y + 26, 'tn4-dark');
    port('led', k, pinX(p), BOT_Y + 38, 'tn9-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, p = pinsOf(board, 'sw')[k];
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), pinX(p), BOT_Y - 6), `sw${k}`);
    silk(`SW${k}`, pinX(p), BOT_Y + 46, 'tn4-dark');
    port('sw', k, pinX(p), BOT_Y + 58, 'tn9-vport');
  }
  for (let i = 0; i < 2; i++) {
    const k = 3 - i, p = pinsOf(board, 'btn')[k];
    part(putAt(mkButton(k, 'emu-btn tn9-btn'), pinX(p), BOT_Y), `btn${k}`);
    silk(`BTN${k}`, pinX(p), BOT_Y + 36, 'tn4-dark');
    port('btn', k, pinX(p), BOT_Y + 48, 'tn9-vport');
  }
  // P7's breadboard: the 4-digit display (AN3..AN0), its ports over it
  if (!hasDisp) return wrap;
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y - 50, 'tn4-dark');
    port('an', k, x, DIG_Y - 66);
  }
  return wrap;
}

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

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, KEY1 and KEY2. */
export function tangnano4kPlaces() {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tn9-power'] });
  // KEY1, KEY2 (btn[0..1], active low) on the board, their ports right of them
  for (let k = 0; k < 2; k++) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 12, { k, part: `btn${k}`, cls: 'emu-btn tn9-btn', w: 24, h: 24, look: 'grey' });
    at('port', x + 62, y + (k ? -34 : 34), { res: 'btn', k });
  }
  return out;
}

/** P7's breadboard over the board: the 4-digit display (its segments and DP on P7's pins 15..5, its anodes on 4..1), or a VGA
 *  connector (on P7's pins 1..10), as the board's data has them, each wired to its pin. */
function topBreadboard(board, hasDisp, hasVga) {
  const pinY = T + P7_Y;
  const base = `<rect x="20" y="8" width="${W - 40}" height="${T - 30}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, 18, 76)}${holeRows(32, T - 46, 76)}${text(32, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}`;
  if (hasDisp) {
    const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
    const segPins = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')];
    const anWires = pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y + 36, pinX(p), pinY, '#7a4a2a')).join('');
    return `<g data-module="display">${base}
    <rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
    ${segs.map((t, i) => text(60 + (i % 4) * 56, 70 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
    ${segPins.map((p, i) => wire(DIG_X(0) - 32 + i * 5, DIG_Y + 36, pinX(p), pinY, COLOURS[i])).join('')}
    ${anWires}</g>`;
  }
  if (!hasVga) return '';
  const vgaPins = [['R', 'vga_red'], ['G', 'vga_green'], ['B', 'vga_blue']].map(([c, res]) => `${c}(${pinsOf(board, res).join(' ')})`)
    .concat(`HS(${pinsOf(board, 'vga_hsync')[0] ?? ''}) VS(${pinsOf(board, 'vga_vsync')[0] ?? ''})`);
  const all = ['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].flatMap((r) => pinsOf(board, r));
  return `<g data-module="vga">${base}
    <rect x="600" y="8" width="200" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="622" y="24" width="156" height="54" rx="3" fill="#151515"/>
    ${text(590, 40, 'VGA', { size: 12, anchor: 'end', fill: '#55503f' })}
    ${vgaPins.map((t, i) => text(380, 70 + i * 15, t, { size: 8, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
    ${all.map((p, i) => wire(630 + i * 15, 78, pinX(p), pinY, COLOURS[i % 8])).join('')}</g>`;
}

/** P6's breadboard under the board: LD0..LD7, SW0..SW3, BTN2 and BTN3, each under its pin, wired to it. */
function bottomBreadboard(board) {
  const pinY = T + P6_Y, y0 = T + BH + 14;
  const parts = [['led', BOT_Y - 12], ['sw', BOT_Y - 20], ['btn', BOT_Y - 14]];
  const ioWires = parts.map(([res, y]) => pinsOf(board, res).filter((p) => TANG4K_P6.includes(p)).map((p, i) => wire(pinX(p), y, pinX(p), pinY, COLOURS[i % 8])).join('')).join('');
  return `<g data-module="io"><rect x="20" y="${y0}" width="${W - 40}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, y0 + 8, 76)}${holeRows(32, y0 + BB - 46, 76)}
    ${ioWires}</g>`;
}
// its parts' look: the 9K's (its buttons, breadboard LEDs, upright power switch, upright ports: emulator-tangnano9k.js)
tangnano4kLayout.css = `${tangnano9kLayout.css}
.tn4-silk { font-size: 8px; }
.tn4-dark { color: #3a3628; }
`;
