// Silinx - Board Emulator: Lattice's iCEstick drawn as the real board (#6637, #5636). Our own drawing, after the board's
// photo and its user guide: a USB stick (the board 983 x 236, its USB-A plug on the left end, its IrDA transceiver's lenses
// past the right end), each part where it is, with its silkscreen names; over it, the breadboard on its header J1 (the
// examples' switches), under it, the breadboard on J3 and the Pmod (the buttons, the 4-digit display or a VGA connector), as
// the board's data has them.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } from '/core/boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const W = 1000, BH = 236, T = 190, BB = 250, H = T + BH + BB;   // the board T down, J1's breadboard over it, J3's under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers J1 (top edge) and J3 (bottom edge) on the right half: 10 pins each, 2.54 mm apart, pin 1 (3.3 V, its square
// pad) at the right end, 2 GND, 3..10 the I/O pins leftwards (J1: 119-112, GND, 3.3V; J3: 44,45,47,48,56,60-62, GND, 3.3V)
const PITCH = 23.7, PIN1_X = 965, J1_Y = 15, J3_Y = BH - 16;
const PIN_X = (j) => PIN1_X - j * PITCH;
const headerX = (row, pin) => PIN_X(2 + Math.max(0, row.indexOf(pin)));
// the Pmod J2 between the headers, upright: pins 1..6 its right column bottom to top (1 by its ◄), 7..12 its left column
const PMOD_X = [891, 914], PMOD_Y = (i) => 57 + i * PITCH;
const pmodXY = (pin) => { const i = Math.max(0, ICESTICK_PMOD.indexOf(pin)); return [PMOD_X[i < 4 ? 1 : 0], PMOD_Y(5 - (i % 4))]; };
// the LEDs: D5 (green) in the middle, D1 over it, D2 right, D3 under, D4 left (red); the power switch on the USB plug
const LED_C = [814, 118], LED_DX = 27, LED_DY = 46;
const LED_AT = [[0, -1], [1, 0], [0, 1], [-1, 0], [0, 0]].map(([dx, dy]) => [LED_C[0] + dx * LED_DX, LED_C[1] + dy * LED_DY]);   // D1..D5
const POWER = [100, 120];
// the breadboards' rows: J1's switches; J3's buttons (left of J3, wired to its pins 7..10); the display's digits AN3..AN0
// under J3's pins 3..6, their anodes'
const SW_Y = T - 70, BTN_X = (i) => 560 + i * 40, BTN_Y = T + BH + 60, DIG_X = (i) => 790 + i * 54, DIG_Y = T + BH + 150;

/** Lattice iCEstick: green PCB, a USB stick. The USB-A plug on the left end, the FT2232H (U1) and its EEPROM (U2), the SPI
 *  flash and the regulator (U6), the iCE40 (U3) in the middle, LED D1..D4 (red) around D5 (green), the headers J1 (top) and
 *  J3 (bottom) on the right half, the Pmod J2 between them, the IrDA transceiver (U4) on the right end. The board has no
 *  power switch (the USB powers it): the emulator's is on the USB plug. Over it, the breadboard on J1 (SW7..SW0, each over
 *  its pin); under it, the breadboard on J3 and the Pmod (BTN3..BTN0, the 4-digit display under J3's pins, or VGA). */
export function icestickLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (res) => board.resources.some((r) => r.name === res);
  const hasDisp = has('an'), hasVga = has('vga_hsync');
  const base = icestickArt();
  const art = `${topBreadboard(board)}${bottomBreadboard(board, hasDisp, hasVga)}<g transform="translate(0 ${T})">${base}</g>`;
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under J1's breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y) => putAt(h('span', { class: 'emu-silk ist-silk ist-dark' }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(icestickPlaces(board), { h, put, silk: 'emu-silk ist-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // J1's breadboard: SW7..SW0, each over its pin
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = headerX(ICESTICK_J1, pinsOf(board, 'sw')[k]);
    part(putAt(mkSwitch(k, 'emu-sw icb-sw ist-sw'), x, SW_Y - 24), `sw${k}`);
    silk(`SW${k}`, x, SW_Y + 28);
    port('sw', k, x, SW_Y + 40, 'ist-vport');
  }
  // J3's breadboard: BTN3..BTN0, wired to J3's pins 10..7; the 4-digit display (AN3..AN0), when the board has it
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = BTN_X(i);
    part(putAt(mkButton(k, 'emu-btn ist-btn'), x, BTN_Y - 12), `btn${k}`);
    silk(`BTN${k}`, x, BTN_Y + 20);
    port('btn', k, x, BTN_Y + 32, 'ist-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    if (!hasDisp) break;
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 36);
    port('an', k, x, DIG_Y + 48);
  }
  return wrap;
}

const PCB = '#1d6a3c', SILK = '#f2f5ef', GOLD = '#d9c25a', LEAD = '#b9bec6';
const tag = (x, y, t, more = {}) => text(x, y, t, { size: 8, weight: 'normal', fill: SILK, ...more });
// a header's row: pin 1's pad square, the others round
const holes = (y) => Array.from({ length: 10 }, (_, j) => (j ? `<circle cx="${PIN_X(j)}" cy="${y}" r="8" fill="${GOLD}"/>` : `<rect x="${PIN_X(j) - 8}" y="${y - 8}" width="16" height="16" fill="${GOLD}"/>`)
  + `<circle cx="${PIN_X(j)}" cy="${y}" r="4" fill="#161616"/>`).join('');
// a chip's leads: n a side, out of its sides ('lrtb': left, right, top, bottom), drawn as dashed lines
const pins = (x, y, w, hgt, n, sides, len = 6) => [...sides].map((s) => {
  const v = s === 'l' || s === 'r', span = v ? hgt : w, p = span / n, d = `${(p * 0.45).toFixed(2)} ${(p * 0.55).toFixed(2)}`;
  const [x1, y1, x2, y2] = { l: [x - len / 2, y, x - len / 2, y + hgt], r: [x + w + len / 2, y, x + w + len / 2, y + hgt], t: [x, y - len / 2, x + w, y - len / 2], b: [x, y + hgt + len / 2, x + w, y + hgt + len / 2] }[s];
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${LEAD}" stroke-width="${len}" stroke-dasharray="${d}" stroke-dashoffset="${-p * 0.27}"/>`;
}).join('');
// a chip with its leads and its pin 1's dot
const chip = (x, y, w, hgt, n, sides, lines, size) => `${pins(x, y, w, hgt, n, sides)}${ic(x, y, w, hgt, lines, size)}<circle cx="${x + 7}" cy="${y + 7}" r="2.5" fill="#2c2c2c"/>`;
// a row of n small resistors or capacitors, 'h' (lying) or 'v' (upright), d apart
const row = (x, y, n, o, d = 12) => Array.from({ length: n }, (_, i) => {
  const [cx, cy, w, hgt] = o === 'h' ? [x, y + i * d, 14, 6] : [x + i * d, y, 6, 14];
  return `<rect x="${cx}" y="${cy}" width="${w}" height="${hgt}" fill="#161616"/><rect x="${cx + (o === 'h' ? 3 : 0)}" y="${cy + (o === 'h' ? 0 : 3)}" width="${o === 'h' ? 8 : 6}" height="${o === 'h' ? 6 : 8}" fill="${LEAD}"/>`;
}).join('');

/** Its drawing alone: the PCB, its parts and silkscreen (the bench's too, #8365). */
export function icestickArt() {
  return `
    <rect x="0" y="59" width="160" height="121" rx="3" fill="#c7cbd1" stroke="#6b7079" stroke-width="2"/><rect x="30" y="80" width="28" height="18" fill="#6b7079"/><rect x="30" y="141" width="28" height="18" fill="#6b7079"/>
    <defs><linearGradient id="istpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#155530"/></linearGradient></defs>
    <path d="M148,46 L237,2 L975,2 Q983,2 983,10 L983,226 Q983,234 975,234 L237,234 L148,190 Z" fill="url(#istpcb) ${PCB}" stroke="#0c3a1f" stroke-width="3"/>
    ${[[228, 23], [199, 193], [956, 44]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="8" fill="${GOLD}"/><circle cx="${x}" cy="${y}" r="4" fill="#161616"/>`).join('')}
    ${tag(182, 64, 'J4')}<rect x="212" y="59" width="14" height="14" fill="#2b3a55"/>${tag(219, 54, 'X1')}
    ${chip(245, 81, 82, 82, 16, 'lrtb', ['FT2232H'], 9)}${tag(204, 125, 'U1')}
    ${chip(326, 12, 28, 38, 4, 'lr', [], 7)}${tag(342, 70, 'U2')}
    ${chip(392, 100, 38, 34, 4, 'tb', ['FLASH'], 6)}
    ${chip(366, 168, 44, 54, 10, 'lr', [], 7)}${tag(342, 200, 'U6', { anchor: 'end' })}
    ${row(372, 12, 2, 'h', 16)}${row(404, 12, 3, 'h')}${row(238, 198, 6, 'v')}${row(448, 134, 4, 'h', 14)}${row(742, 66, 5, 'h', 12)}${row(292, 12, 3, 'h')}
    ${[[481, 21, 'TP1 3.3V'], [481, 86, 'GND'], [481, 117, 'TP2 1.2V']].map(([x, y, t]) => `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="${GOLD}"/>${tag(x - 9, y + 3, t, { anchor: 'end', size: 7 })}`).join('')}
    ${chip(528, 30, 176, 176, 36, 'lrtb', ['iCE40HX1K', 'TQ144'], 12)}${tag(526, 228, 'U3')}${tag(518, 22, '144', { size: 7, anchor: 'end' })}
    <rect x="750" y="38" width="16" height="8" fill="#161616"/>${tag(758, 58, 'D6', { size: 7 })}
    ${holes(J1_Y)}${holes(J3_Y)}${tag(740, J1_Y + 3, '10', { anchor: 'end', size: 7 })}${tag(740, J3_Y + 3, '10', { anchor: 'end', size: 7 })}
    ${tag(938, 38, '119-112,GND,3.3V', { anchor: 'end', size: 10 })}${tag(973, 203, '44,45,47,48,56,60-62,GND,3.3V', { anchor: 'end', size: 10 })}
    ${tag(840, 58, 'J1', { size: 10 })}${tag(840, 184, 'J3', { size: 10 })}
    ${LED_AT.map(([x, y], i) => tag(x + 8, y + 3, `D${i + 1}`, { size: 7, anchor: 'start' })).join('')}
    <rect x="${PMOD_X[0] - 15}" y="${PMOD_Y(0) - 15}" width="${PMOD_X[1] - PMOD_X[0] + 30}" height="${PMOD_Y(5) - PMOD_Y(0) + 30}" rx="2" fill="#121212" stroke="#000"/>
    ${Array.from({ length: 12 }, (_, i) => `<rect x="${PMOD_X[i % 2] - 5}" y="${PMOD_Y(Math.floor(i / 2)) - 5}" width="10" height="10" fill="#2a2a2a"/>`).join('')}
    ${tag(PMOD_X[0] - 22, PMOD_Y(0) + 4, '12', { size: 9 })}${tag(PMOD_X[1] + 22, PMOD_Y(0) + 4, '6', { size: 9 })}${tag(PMOD_X[0] - 22, PMOD_Y(5) + 4, '7', { size: 9 })}
    <path d="M${PMOD_X[1] + 17},${57 + 5 * PITCH} l6,-4 v8 z" fill="${SILK}"/>${tag(PMOD_X[0] - 24, 122, 'J2', { size: 10 })}
    <rect x="953" y="72" width="30" height="91" rx="2" fill="#141414" stroke="#333"/><circle cx="989" cy="89" r="9" fill="#262626"/><circle cx="989" cy="143" r="9" fill="#262626"/>
    ${tag(943, 122, 'U4', { size: 8 })}${tag(944, 90, '8', { size: 8 })}${tag(946, 156, '1', { size: 8 })}`;
}

/** Its own parts' places, on the board: the power switch, LED D1..D5 (led[0..4]: D1..D4 red, D5 green). */
export function icestickPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'ist-power'] });
  const n = ledNumbers(board);
  LED_AT.forEach(([x, y], k) => at('led', x - 5, y - 9, { k, num: n.led + k, ...(k < 4 ? { colour: 'red' } : {}), cls: 'emu-led ist-led', w: 10, h: 18 }));
  return out;
}

const BREADBOARD = '#ebe6d6';
const holeRows = (x0, y, n) => Array.from({ length: 2 * n }, (_, i) => `<rect x="${x0 + (i % n) * 11}" y="${y + Math.floor(i / n) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
// a wire from a breadboard's point to a pin
const wire = (x0, y0, x1, y1, colour) => `<path d="M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}" fill="none" stroke="${esc(colour)}" stroke-width="2.5"/>`;
const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];

/** J1's breadboard over the board: SW7..SW0, each over its pin, wired to it. */
function topBreadboard(board) {
  const topWires = pinsOf(board, 'sw').map((p, i) => wire(headerX(ICESTICK_J1, p), SW_Y - 2, headerX(ICESTICK_J1, p), T + J1_Y, COLOURS[i % 8])).join('');
  return `<g data-module="switches"><rect x="700" y="8" width="${W - 704}" height="${T - 30}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(712, 18, 25)}${text(712, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}${topWires}</g>`;
}

/** J3's and the Pmod's breadboard under the board: BTN3..BTN0 on J3's pins 10..7; the 4-digit display (its segments on
 *  the Pmod, its anodes on J3's pins 6..3, over them), or a VGA connector (its colours on the Pmod, HSYNC and VSYNC on J3). */
function bottomBreadboard(board, hasDisp, hasVga) {
  const y0 = T + BH + 14, j3Y = T + J3_Y, pmod = (p) => { const [x, y] = pmodXY(p); return [x, T + y]; };
  const btnWires = [3, 2, 1, 0].map((k, i) => wire(BTN_X(i), BTN_Y - 14, headerX(ICESTICK_J3, pinsOf(board, 'btn')[k]), j3Y, COLOURS[i % 8])).join('');
  const toPmod = (pins, x0, y) => pins.map((p, i) => { const [x, py] = pmod(p); return wire(x0 + i * 10, y, x, py, COLOURS[i % 8]); }).join('');
  let extra = '';
  if (hasDisp) {
    const anWires = toPmod([...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')], DIG_X(1) + 10, DIG_Y - 36) + pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y - 36, headerX(ICESTICK_J3, p), j3Y, '#7a4a2a')).join('');
    const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
    extra = `<rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
      ${segs.map((t, i) => text(460 + (i % 4) * 52, DIG_Y + 20 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${anWires}`;
  } else if (hasVga) {
    const vga = ['vga_red', 'vga_green', 'vga_blue'].flatMap((r) => pinsOf(board, r));
    const ioWires = toPmod(vga, 850, y0 + 70) + ['vga_hsync', 'vga_vsync'].map((r, i) => wire(940 + i * 14, y0 + 70, headerX(ICESTICK_J3, pinsOf(board, r)[0]), j3Y, '#7a4a2a')).join('');
    const names = [['R', 'vga_red'], ['G', 'vga_green'], ['B', 'vga_blue']].map(([c, r]) => `${c}(${pinsOf(board, r).join(' ')})`)
      .concat(`HS(${pinsOf(board, 'vga_hsync')[0] ?? ''}) VS(${pinsOf(board, 'vga_vsync')[0] ?? ''})`);
    extra = `<rect x="830" y="${y0 + 70}" width="160" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="850" y="${y0 + 86}" width="120" height="50" rx="3" fill="#151515"/>
      ${text(910, y0 + 156, 'VGA', { size: 12, fill: '#55503f' })}
      ${names.map((t, i) => text(460, y0 + 150 + i * 15, t, { size: 8, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${ioWires}`;
  }
  return `<g data-module="${hasDisp ? 'display' : hasVga ? 'vga' : 'io'}"><rect x="440" y="${y0}" width="${W - 444}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(452, y0 + 8, 49)}${holeRows(452, y0 + BB - 46, 49)}${btnWires}${extra}</g>`;
}
// its parts' look: the LEDs upright as the board's, the white tact buttons, the upright power switch (its LED right of it),
// the switches the iCEBreaker's modules' (emulator-icebreaker.js), narrower for J1's pitch; the ports upright
icestickLayout.css = `${POWER_V_CSS}
.ist-power .emu-power-led { left: 22px; top: 4px; }
.ist-btn { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(#fafafa, #c9c9c9); border: 1px solid #888; cursor: pointer; user-select: none; }
.ist-btn.on { background: radial-gradient(#ff6a5a, #b31d12); }
.ist-led { width: 10px; height: 18px; border-radius: 2px; }
.ist-sw { width: 20px; }
.ist-vport .emu-port { writing-mode: vertical-rl; }
.ist-silk { font-size: 8px; }
.ist-dark { color: #3a3628; }
`;
