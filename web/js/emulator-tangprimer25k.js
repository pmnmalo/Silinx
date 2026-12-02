// Silinx - Board Emulator: the Tang Primer 25K drawn as the real board (#6642, #5636). Our own drawing, after the photo of
// its Dock in its maker's wiki (the Dock 1000 x 627, as it is seen from above): the 40-pin header J3 along the top edge (pin 1
// at its bottom left, 2 above it, 39 and 40 at its right end), the MODE key and the POWER, READY and DONE LEDs at its top left,
// the USB-A host port on the left edge, the SoM in the middle (the GW5A-LV25 and its SPI flash), the keys S1 and S2 at its
// top right, the BL616 and the USB-C debugger on the right edge, the three right-angle Pmods (J4, J5, J6, left to right as
// LiteX lists them) along the bottom edge, two capacitors between them, each with its silkscreen names; under it, the
// breadboard that the board's data puts the examples' LEDs (J4), switches (J5), buttons (J6) and display or VGA (J6 and J3) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { PRIMER25K_PMODS, PRIMER25K_J3, PRIMER25K_PMOD_AT } from '/core/boards-tangnano9k.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const W = 1000, BH = 627, T = 300, H = BH + T;   // the Dock on top, the breadboard T under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the 0.1 inch: 39.7 (the Dock 64 mm wide); J3: 20 columns, its odd pins the bottom row (pin 1 on the left), its even pins
// the top row
const PITCH = 39.7, J3_X = (n) => 118 + ((n - 1) >> 1) * PITCH, J3_Y = (n) => (n % 2 ? 64 : 64 - PITCH);
// the Pmods J4, J5, J6 along the bottom edge, on the grid from J3's pin 1 (the Circuit editor's part's pins on them, #6902):
// pins 1..6 the row nearer the SoM (1 on the left; 5 GND, 6 3V3), 7..12 the row behind it; their FPGA pins those of pins
// 1..4 and 7..10
const PMOD_X = PRIMER25K_PMOD_AT.cols.map((c) => J3_X(1) + c * PITCH), ROW_Y = [0, 1].map((r) => J3_Y(1) + (PRIMER25K_PMOD_AT.row + r) * PITCH);
const padXY = (g, i) => [PMOD_X[g] + (i % 4) * PITCH, ROW_Y[i < 4 ? 0 : 1]];
/** A pin's place on the board (its Pmod's or J3's pad), or null. */
const pinXY = (pin) => {
  const g = PRIMER25K_PMODS.findIndex((row) => row.includes(pin));
  if (g >= 0) return padXY(g, PRIMER25K_PMODS[g].indexOf(pin));
  const n = PRIMER25K_J3.indexOf(pin) + 1;
  return n ? [J3_X(n), J3_Y(n)] : null;
};
// the board's own parts: the READY and DONE LEDs under POWER, the keys S1 and S2 at the top right
const LED_X = 214, LED_Y = [147, 170], KEY_X = 930, KEY_Y = [121, 192];
const POWER = [268, 300];
// on the breadboard (under the board): LD7..LD0 under J4, SW7..SW0 under J5, BTN3..BTN0 and the digits AN3..AN0 under J6
const BB = BH + 20, BB_LED_Y = BB + 64, BB_SW_Y = BB + 92, BB_BTN_Y = BB + 92, DIG_X = (i) => 755 + i * 54, DIG_Y = BB + 210;
const groupX = (x0, d) => (i) => x0 + i * d;
const LD_X = groupX(50, 26), SW_X = groupX(400, 25), BTN_X = groupX(700, 40);

/** Sipeed Tang Primer 25K: its SoM (black, the GW5A-LV25 in MG121N, in a gold frame) on its Dock (black PCB). The board has
 *  no power switch (the USB powers it): the emulator's is left of the SoM. Under it, the breadboard on the Dock's headers
 *  (LD7..LD0, SW7..SW0, BTN3..BTN0, the 4-digit display or VGA), each part wired to its pin. */
export function tangprimer25kLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (res) => board.resources.some((r) => r.name === res);
  const hasDisp = has('an'), hasVga = has('vga_hsync');
  // (the breadboard after the board: its wires over the board, up to the headers' pins)
  const art = tangprimer25kArt() + breadboard(board, hasDisp, hasVga);
  const { put, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y) => put(h('span', { class: 'emu-silk tp25-silk tp25-dark' }, t), x, y);
  const port = (res, k, x, y, cls = '') => put(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(tangprimer25kPlaces(board), { h, put, silk: 'emu-silk tp25-silk', mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  // the breadboard: LD7..LD0, SW7..SW0, BTN3..BTN0, the 4-digit display (AN3..AN0) when the board has it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    part(put(mkLed(k, 'emu-led b2-led tp25-bbled'), LD_X(i), BB_LED_Y - 10), `led${k}`);
    silk(`LD${k}`, LD_X(i), BB_LED_Y + 14);
    port('led', k, LD_X(i), BB_LED_Y + 26, 'tp25-vport');
  }
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    part(put(mkSwitch(k, 'emu-sw icb-sw tp25-sw'), SW_X(i), BB_SW_Y - 24), `sw${k}`);
    silk(`SW${k}`, SW_X(i), BB_SW_Y + 28);
    port('sw', k, SW_X(i), BB_SW_Y + 40, 'tp25-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    part(put(mkButton(k, 'emu-btn tp25-btn'), BTN_X(i), BB_BTN_Y - 12), `btn${k}`);
    silk(`BTN${k}`, BTN_X(i), BB_BTN_Y + 28);
    port('btn', k, BTN_X(i), BB_BTN_Y + 40, 'tp25-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    if (!hasDisp) break;
    part(put(mkDigit(k), DIG_X(i), DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, DIG_X(i), DIG_Y + 36);
    port('an', k, DIG_X(i), DIG_Y + 48);
  }
  return wrap;
}

const PCB = '#141416', SILK = '#eef0ee', GOLD = '#d9c25a', METAL = '#c3c7cd', EDGE = '#6b7079';
const tag = (x, y, t, more = {}) => text(x, y, t, { size: 11, fill: SILK, ...more });
const mount = (x, y) => `<circle cx="${x}" cy="${y}" r="22" fill="${GOLD}"/><circle cx="${x}" cy="${y}" r="12" fill="#111"/>`;
// J3's 2 x 20 header: its black body, its 40 pins
const header = () => `<rect x="${J3_X(1) - 20}" y="8" width="${J3_X(39) - J3_X(1) + 40}" height="76" rx="2" fill="#0c0c0c" stroke="#3a3a3a"/>`
  + Array.from({ length: 40 }, (_, i) => { const x = J3_X(i + 1), y = J3_Y(i + 1);
    return `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" fill="#2a2a2a"/><rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="${GOLD}"/>`; }).join('');
// a right-angle Pmod at the bottom edge: its 2 x 6 bent pins, its black body over the edge
const pmodBottom = (g) => `<rect x="${PMOD_X[g] - 22}" y="${ROW_Y[1] + 14}" width="${5 * PITCH + 44}" height="${BH - ROW_Y[1] - 14}" rx="2" fill="#0d0d0d" stroke="#333"/>`
  + Array.from({ length: 12 }, (_, j) => { const x = PMOD_X[g] + (j % 6) * PITCH, y = ROW_Y[j < 6 ? 0 : 1];
    return `<rect x="${x - 4}" y="${y - 10}" width="8" height="${ROW_Y[1] + 18 - y}" fill="${METAL}" stroke="${EDGE}" stroke-width="0.5"/><rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="${GOLD}"/>`; }).join('');
// an electrolytic capacitor seen from above
const cap = (x, y) => `<circle cx="${x}" cy="${y}" r="38" fill="#c9ccd1" stroke="${EDGE}"/>${text(x, y - 6, 'CK 220', { size: 11, fill: '#2a2a2a' })}${text(x, y + 10, '10V', { size: 11, fill: '#2a2a2a' })}`;

/** Its drawing alone: the Dock's PCB, the SoM, the parts and the silkscreen. */
export function tangprimer25kArt() {
  return `
    <defs><linearGradient id="tp25pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#0c0c0e"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="22" fill="url(#tp25pcb) ${PCB}" stroke="#000" stroke-width="3"/>
    ${mount(41, 38)}${mount(959, 38)}${mount(316, 570)}${mount(668, 570)}
    ${header()}${tag(J3_X(1) - 30, J3_Y(1) + 5, '1')}${tag(J3_X(1) - 30, J3_Y(2) + 5, '2')}${tag(J3_X(39) + 32, J3_Y(39) + 5, '39')}${tag(J3_X(39) + 32, J3_Y(40) + 5, '40')}
    <rect x="28" y="116" width="40" height="36" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/>${tag(14, 136, 'MODE', { size: 11, rotate: -90 })}
    ${['POWER', 'READY', 'DONE'].map((t, i) => `<rect x="${LED_X - 12}" y="${124 + i * 23}" width="24" height="10" fill="#3a3a3a"/>${tag(LED_X + 22, 133 + i * 23, t, { anchor: 'start' })}`).join('')}
    ${[0, 1, 2, 3].map((i) => `<circle cx="${201 + i * 32}" cy="${202}" r="9" fill="${GOLD}"/><circle cx="${201 + i * 32}" cy="${202}" r="4" fill="#111"/>`).join('')}
    <rect x="0" y="192" width="156" height="204" rx="4" fill="${METAL}" stroke="${EDGE}"/><rect x="20" y="222" width="104" height="144" rx="3" fill="#9da2a9"/>
    ${tag(166, 372, 'USB1.1-Host', { size: 11, anchor: 'start' })}${tag(166, 387, 'Default', { size: 11, anchor: 'start' })}
    <rect x="320" y="109" width="341" height="281" rx="16" fill="${GOLD}"/><rect x="330" y="119" width="321" height="261" rx="10" fill="#0e0e0e"/>
    ${ic(375, 190, 120, 110, ['GW5A-LV25', 'MG121NC1/I0'], 11)}${ic(545, 190, 80, 80, ['XT25F64F'], 8)}
    ${tag(450, 360, 'TANG', { size: 30 })}<rect x="528" y="336" width="60" height="30" rx="3" fill="none" stroke="${SILK}" stroke-width="2"/>${tag(558, 358, '25K', { size: 18 })}
    ${Array.from({ length: 8 }, (_, i) => `<circle cx="${700 + (i % 4) * 30}" cy="${122 + Math.floor(i / 4) * 30}" r="9" fill="${GOLD}"/>`).join('')}
    ${KEY_Y.map((y, i) => `<rect x="${KEY_X - 26}" y="${y - 20}" width="52" height="40" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/>${tag(KEY_X + 46, y + 5, `S${i + 1}`, { size: 13, rotate: -90 })}`).join('')}
    ${ic(720, 205, 50, 34, ['24MHz'], 7)}${ic(722, 255, 76, 76, ['BL616C50'], 8)}
    <rect x="898" y="243" width="102" height="141" rx="12" fill="${METAL}" stroke="${EDGE}"/><rect x="918" y="262" width="62" height="103" rx="10" fill="#55595f"/>
    ${tag(870, 312, 'USB-Debugger', { size: 11, rotate: -90 })}
    ${[0, 1, 2].map(pmodBottom).join('')}${cap(297, 432)}${cap(661, 432)}`;
}

/** Its own parts' places, on the board: the power switch, the keys S1 and S2 (btn_dock[0..1]), the LEDs READY and DONE
 *  (led_dock[0..1]). */
export function tangprimer25kPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright left of the SoM, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tp25-power'] });
  for (let k = 0; k < 2; k++) {
    at('btn', KEY_X, KEY_Y[k] - 12, { k, res: 'btn_dock', part: `btn_dock${k}`, cls: 'emu-btn tp25-btn', w: 24, h: 24, look: 'grey' });
    at('port', KEY_X - 62, KEY_Y[k] - 6, { res: 'btn_dock', k });
  }
  const n = ledNumbers(board);
  for (let k = 0; k < 2; k++) at('led', LED_X, LED_Y[k] - 6, { k, num: n.led_dock + k, part: `led_dock${k}`, cls: 'emu-led b2-led tp25-led', w: 24, h: 10 });
  return out;
}

const BREADBOARD = '#ebe6d6';
const holeRows = (x0, y, n) => Array.from({ length: 2 * n }, (_, i) => `<rect x="${x0 + (i % n) * 11}" y="${y + Math.floor(i / n) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
// a wire from a breadboard's point to a pin of a header
const wire = (x0, y0, pin, colour) => {
  const [x1, y1] = pinXY(pin) ?? [x0, BH];
  return `<path d="M${x0},${y0} C${x0},${(y0 + y1) / 2} ${x1},${(y0 + y1) / 2} ${x1},${y1}" fill="none" stroke="${esc(colour)}" stroke-width="2.5"/>`;
};
const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];

/** The breadboard under the board: LD7..LD0, SW7..SW0 and BTN3..BTN0, each wired to its pin; the examples' 4-digit display
 *  (its segments on J6 and J3, its anodes on J3), or a VGA connector (its colours and syncs on J6 and J3). */
function breadboard(board, hasDisp, hasVga) {
  const rev = (res) => pinsOf(board, res).map((p, k) => [p, k]).reverse();
  const io = [...rev('led').map(([p], i) => wire(LD_X(i), BB_LED_Y - 12, p, COLOURS[i % 8])),
    ...rev('sw').map(([p], i) => wire(SW_X(i), BB_SW_Y - 26, p, COLOURS[i % 8])),
    ...rev('btn').map(([p], i) => wire(BTN_X(i), BB_BTN_Y - 14, p, COLOURS[i % 8]))].join('');
  let extra = '';
  if (hasDisp) {
    const segPins = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')];
    const anWires = pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y - 36, p, '#7a4a2a')).join('');
    const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
    extra = `<rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
      ${segs.map((t, i) => text(560 + (i % 4) * 46, BB + 196 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${segPins.map((p, i) => wire(DIG_X(0) - 24 + i * 8, DIG_Y - 36, p, COLOURS[i % 8])).join('')}
      ${anWires}`;
  } else if (hasVga) {
    const all = ['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].flatMap((r) => pinsOf(board, r));
    const names = [['R', 'vga_red'], ['G', 'vga_green'], ['B', 'vga_blue']].map(([c, r]) => `${c}(${pinsOf(board, r).join(' ')})`)
      .concat(`HS(${pinsOf(board, 'vga_hsync')[0] ?? ''}) VS(${pinsOf(board, 'vga_vsync')[0] ?? ''})`);
    extra = `<rect x="760" y="${BB + 230}" width="180" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="780" y="${BB + 176}" width="140" height="54" rx="3" fill="#151515"/>
      ${text(850, BB + 166, 'VGA', { size: 12, fill: '#55503f' })}
      ${names.map((t, i) => text(560, BB + 176 + i * 15, t, { size: 8, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
      ${all.map((p, i) => wire(785 + i * 13, BB + 176, p, COLOURS[i % 8])).join('')}`;
  }
  return `<g data-module="${hasDisp ? 'display' : hasVga ? 'vga' : 'io'}"><rect x="20" y="${BB}" width="${W - 40}" height="${T - 28}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, BB + 10, 85)}${holeRows(32, BB + T - 58, 85)}${text(32, BB + 38, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}
    ${io}${extra}</g>`;
}
// its parts' look: the white tact keys, the SMD LEDs (the breadboard's bigger), the upright power switch (its LED right of
// it), the switches the iCEBreaker's modules' (emulator-icebreaker.js); the ports upright
tangprimer25kLayout.css = `${POWER_V_CSS}
.tp25-power .emu-power-led { left: 22px; top: 4px; }
.tp25-btn { width: 24px; height: 24px; border-radius: 50%; background: radial-gradient(#fafafa, #c9c9c9); border: 1px solid #888; cursor: pointer; user-select: none; }
.tp25-btn.on { background: radial-gradient(#ff6a5a, #b31d12); }
.tp25-led { width: 24px; height: 10px; }
.tp25-bbled { width: 14px; height: 18px; border-radius: 7px 7px 2px 2px; }
.tp25-sw { width: 18px; }
.tp25-vport .emu-port { writing-mode: vertical-rl; }
.tp25-silk { font-size: 9px; }
.tp25-dark { color: #3a3628; }
`;
