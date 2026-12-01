// Silinx - Board Emulator: Lattice's iCEstick drawn as the real board (#6637, #5636). Our own drawing, after the board's
// photo and its user guide: a USB stick (the board 1000 x 270, its USB-A plug on the left end, its Pmod J2 on the right end),
// each part where it is, with its silkscreen names; over it, the breadboard on its header J1 (the examples' switches), under
// it, the breadboard on J3 and the Pmod (the buttons, the 4-digit display or a VGA connector), as the board's data has them.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { ICESTICK_J1, ICESTICK_J3, ICESTICK_PMOD } from '/core/boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const W = 1000, BH = 270, T = 190, BB = 250, H = T + BH + BB;   // the board T down, J1's breadboard over it, J3's under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers J1 (top edge) and J3 (bottom edge): 10 pins each, 2.54 mm apart, pin 1 on the left (1: 3.3 V, 2: GND)
const PITCH = 25.4, PIN1_X = 392, J1_Y = 22, J3_Y = BH - 22;
const PIN_X = (j) => PIN1_X + j * PITCH;
const headerX = (row, pin) => PIN_X(2 + Math.max(0, row.indexOf(pin)));
// the Pmod J2 on the right end, its pins 1..6 (column nearer the board's middle) and 7..12, top to bottom
const PMOD_X = [905, 935], PMOD_Y = (i) => 70 + i * PITCH;
const pmodXY = (pin) => { const i = ICESTICK_PMOD.indexOf(pin), r = i < 0 ? 0 : i; return [PMOD_X[r < 4 ? 0 : 1], PMOD_Y(r % 4)]; };
// the LEDs: D5 (green) in the middle, D1..D4 (red) around it; the power switch by the USB plug
const LED_C = [690, 135], LED_D = 34;
const LED_AT = [[1, 0], [0, -1], [-1, 0], [0, 1], [0, 0]].map(([dx, dy]) => [LED_C[0] + dx * LED_D, LED_C[1] + dy * LED_D]);   // D1..D5
const POWER = [138, 214];
// the breadboards' rows: J1's switches; J3's buttons; the display's digits AN3..AN0
const SW_Y = T - 70, BTN_Y = T + BH + 60, DIG_X = (i) => 690 + i * 54, DIG_Y = T + BH + 140;

/** Lattice iCEstick: green PCB, a USB stick. The USB-A plug on the left end, the FT2232H, the flash and the 12 MHz
 *  oscillator, the iCE40 in the middle under its headers J1 (top) and J3 (bottom), LED D1..D4 (red) around D5 (green), the
 *  IrDA transceiver, the Pmod J2 on the right end. The board has no power switch (the USB powers it): the emulator's is by
 *  the USB plug. Over it, the breadboard on J1 (SW0..SW7, each over its pin); under it, the breadboard on J3 (BTN0..BTN3,
 *  each under its pin) and the Pmod (the 4-digit display, or VGA). */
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
  // J1's breadboard: SW0..SW7, each over its pin
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, x = headerX(ICESTICK_J1, pinsOf(board, 'sw')[k]);
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), x, SW_Y - 24), `sw${k}`);
    silk(`SW${k}`, x, SW_Y + 28);
    port('sw', k, x, SW_Y + 40, 'ist-vport');
  }
  // J3's breadboard: BTN0..BTN3, each under its pin; the 4-digit display (AN3..AN0), when the board has it
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = headerX(ICESTICK_J3, pinsOf(board, 'btn')[k]);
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

const PCB = '#1d6a3c', SILK = '#f2f5ef';
const holes = (y) => Array.from({ length: 10 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="9" fill="#d9c25a"/><circle cx="${PIN_X(j)}" cy="${y}" r="4.5" fill="#161616"/>`).join('');
// the I/O pins' FPGA pins, by the header's holes (3..10)
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j + 2), y, p, { size: 8, weight: 'normal', fill: SILK })).join('');

/** Its drawing alone: the PCB, its parts and silkscreen. */
function icestickArt() {
  return `
    <rect x="0" y="70" width="130" height="130" rx="4" fill="#c7cbd1" stroke="#6b7079" stroke-width="2"/><rect x="10" y="98" width="98" height="74" fill="#e9ebee" stroke="#9aa0a8"/>
    ${[0, 1, 2, 3].map((i) => `<rect x="20" y="${104 + i * 17}" width="34" height="8" fill="#d4b24a"/>`).join('')}${text(64, 222, 'USB', { size: 10, fill: '#3a3a3a' })}
    <defs><linearGradient id="istpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#155530"/></linearGradient></defs>
    <rect x="120" y="2" width="${W - 124}" height="${BH - 4}" rx="14" fill="url(#istpcb) ${PCB}" stroke="#0c3a1f" stroke-width="3"/>
    ${ic(180, 85, 92, 92, ['FT2232H'], 9)}${text(226, 72, 'U2', { size: 9, fill: SILK })}
    ${ic(300, 52, 46, 34, ['FLASH'], 7)}${text(323, 102, 'U3', { size: 9, fill: SILK })}
    <rect x="300" y="168" width="44" height="30" rx="3" fill="#d8dbe0" stroke="#7b8088"/>${text(322, 187, '12MHz', { size: 8, weight: 'normal', fill: '#333' })}
    ${ic(420, 68, 136, 136, ['iCE40HX1K', 'TQ144'], 11)}${text(488, 222, 'U1', { size: 9, fill: SILK })}
    ${holes(J1_Y)}${holes(J3_Y)}${text(PIN_X(0) - 20, J1_Y + 4, 'J1', { size: 10, anchor: 'end', fill: SILK })}${text(PIN_X(0) - 20, J3_Y + 4, 'J3', { size: 10, anchor: 'end', fill: SILK })}
    ${pinNames(ICESTICK_J1, J1_Y + 24)}${pinNames(ICESTICK_J3, J3_Y - 16)}${text(PIN_X(0), J1_Y + 24, '3V3', { size: 7, weight: 'normal', fill: SILK })}${text(PIN_X(1), J1_Y + 24, 'GND', { size: 7, weight: 'normal', fill: SILK })}
    ${text(600, 236, 'iCEstick', { size: 18, fill: SILK, family: 'Arial Black, Arial' })}
    ${LED_AT.map(([x, y], i) => text(x + (i === 2 ? -12 : 10), y + (i === 4 ? -10 : 4), `D${i + 1}`, { size: 8, anchor: i === 2 ? 'end' : 'start', fill: SILK })).join('')}
    <rect x="770" y="92" width="62" height="88" rx="4" fill="#141414" stroke="#333"/><circle cx="801" cy="118" r="13" fill="#3b2a4a"/><circle cx="801" cy="154" r="13" fill="#262626"/>
    ${text(801, 82, 'IrDA', { size: 10, fill: SILK })}${text(801, 198, 'U4', { size: 9, fill: SILK })}
    <rect x="${PMOD_X[0] - 22}" y="30" width="${PMOD_X[1] - PMOD_X[0] + 44}" height="200" rx="3" fill="#121212" stroke="#000"/>${Array.from({ length: 12 }, (_, i) => `<rect x="${PMOD_X[i % 2] - 5}" y="${PMOD_Y(0) - 30 + Math.floor(i / 2) * PITCH - 5}" width="10" height="10" fill="#c9a94a"/>`).join('')}
    ${text(PMOD_X[0] - 32, 135, 'J2  PMOD', { size: 10, fill: SILK, rotate: true })}
    ${[[150, 24], [150, BH - 24], [W - 140, 24], [W - 140, BH - 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#d9c25a"/><circle cx="${x}" cy="${y}" r="3.5" fill="#161616"/>`).join('')}`;
}

/** Its own parts' places, on the board: the power switch, LED D1..D5 (led[0..4]: D1..D4 red, D5 green). */
export function icestickPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'ist-power'] });
  const n = ledNumbers(board);
  LED_AT.forEach(([x, y], k) => at('led', x - 6, y - 6, { k, num: n.led + k, ...(k < 4 ? { colour: 'red' } : {}), cls: 'emu-led ist-led', w: 12, h: 12 }));
  return out;
}

const BREADBOARD = '#ebe6d6';
const holeRows = (x0, y, n) => Array.from({ length: 2 * n }, (_, i) => `<rect x="${x0 + (i % n) * 11}" y="${y + Math.floor(i / n) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
// a wire from a breadboard's point to a pin
const wire = (x0, y0, x1, y1, colour) => `<path d="M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}" fill="none" stroke="${esc(colour)}" stroke-width="2.5"/>`;
const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];

/** J1's breadboard over the board: SW0..SW7, each over its pin, wired to it. */
function topBreadboard(board) {
  const topWires = pinsOf(board, 'sw').map((p, i) => wire(headerX(ICESTICK_J1, p), SW_Y - 2, headerX(ICESTICK_J1, p), T + J1_Y, COLOURS[i % 8])).join('');
  return `<g data-module="switches"><rect x="300" y="8" width="420" height="${T - 30}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(312, 18, 36)}${text(312, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}${topWires}</g>`;
}

/** J3's and the Pmod's breadboard under the board: BTN0..BTN3 on J3's pins 7..10; the 4-digit display (its segments on
 *  the Pmod, its anodes on J3's pins 3..6), or a VGA connector (its colours on the Pmod, HSYNC and VSYNC on J3). */
function bottomBreadboard(board, hasDisp, hasVga) {
  const y0 = T + BH + 14, j3Y = T + J3_Y, pmod = (p) => { const [x, y] = pmodXY(p); return [x, T + y]; };
  const btnWires = pinsOf(board, 'btn').map((p, i) => wire(headerX(ICESTICK_J3, p), BTN_Y - 14, headerX(ICESTICK_J3, p), j3Y, COLOURS[i % 8])).join('');
  const toPmod = (pins, x0, y) => pins.map((p, i) => { const [x, py] = pmod(p); return wire(x0 + i * 12, y, x, py, COLOURS[i % 8]); }).join('');
  let extra = '';
  if (hasDisp) {
    const anWires = toPmod([...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')], DIG_X(2) + 4, DIG_Y - 36) + pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y - 36, headerX(ICESTICK_J3, p), j3Y, '#7a4a2a')).join('');
    const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
    extra = `<rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
      ${segs.map((t, i) => text(450 + (i % 4) * 52, DIG_Y + 20 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${anWires}`;
  } else if (hasVga) {
    const vga = ['vga_red', 'vga_green', 'vga_blue'].flatMap((r) => pinsOf(board, r));
    const ioWires = toPmod(vga, 770, y0 + 70) + ['vga_hsync', 'vga_vsync'].map((r, i) => wire(760 + i * 14, y0 + 70, headerX(ICESTICK_J3, pinsOf(board, r)[0]), j3Y, '#7a4a2a')).join('');
    const names = [['R', 'vga_red'], ['G', 'vga_green'], ['B', 'vga_blue']].map(([c, r]) => `${c}(${pinsOf(board, r).join(' ')})`)
      .concat(`HS(${pinsOf(board, 'vga_hsync')[0] ?? ''}) VS(${pinsOf(board, 'vga_vsync')[0] ?? ''})`);
    extra = `<rect x="740" y="${y0 + 70}" width="160" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="760" y="${y0 + 86}" width="120" height="50" rx="3" fill="#151515"/>
      ${text(820, y0 + 156, 'VGA', { size: 12, fill: '#55503f' })}
      ${names.map((t, i) => text(330, y0 + 80 + i * 15, t, { size: 8, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${ioWires}`;
  }
  return `<g data-module="${hasDisp ? 'display' : hasVga ? 'vga' : 'io'}"><rect x="300" y="${y0}" width="${W - 320}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(312, y0 + 8, 60)}${holeRows(312, y0 + BB - 46, 60)}${btnWires}${extra}</g>`;
}
// its parts' look: the round LEDs, the white tact buttons, the upright power switch (its LED right of it), the switches the
// iCEBreaker's modules' (emulator-icebreaker.js); the ports upright
icestickLayout.css = `${POWER_V_CSS}
.ist-power .emu-power-led { left: 22px; top: 4px; }
.ist-btn { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(#fafafa, #c9c9c9); border: 1px solid #888; cursor: pointer; user-select: none; }
.ist-btn.on { background: radial-gradient(#ff6a5a, #b31d12); }
.ist-led { width: 12px; height: 12px; border-radius: 50%; }
.ist-vport .emu-port { writing-mode: vertical-rl; }
.ist-silk { font-size: 8px; }
.ist-dark { color: #3a3628; }
`;
