// Silinx - Board Emulator: Lattice's MachXO3LF Starter Kit drawn as the real board (#6184, #5636). Our own drawing, after the
// board's photo and its parts' callouts in Lattice's user guide EB95 (Figs. 1 and 7): the board 76.2 x 76.2 mm at 10 px a mm,
// each part where it is, as it is turned, with its silkscreen names; under it, the breadboard on its headers J6 and J8
// that the board's data puts the examples' LEDs, switches, buttons and display (or VGA) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';
import { BOARD_ART, MACHXO3_J6, MACHXO3_J8 } from '/core/circuit-boards.js';

const W = 762, BH = 762, BB = 300, H = BH + BB;          // the board, the breadboard under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// a 2 x 20 header strip: its pin n's centre (pin 1 at its right end, the odd pins on its upper row)
// (#6617: J6's pin 1 the circuit's MachXO3LF Starter Kit's pin 1, J8 two rows under J6's)
const A = BOARD_ART['machxo3-sk'], STRIP_X0 = A.pin1[0], PITCH = A.pitch;
const STRIPS = { J3: 22, J4: 80, J6: A.pin1[1], J8: A.pin1[1] + 2 * PITCH };
const pinAt = (strip, n) => [STRIP_X0 - Math.floor((n - 1) / 2) * PITCH, STRIPS[strip] + ((n - 1) % 2) * PITCH];
// the examples' pins: which strip and pin each ball is on (EB95 Tables 6 and 7)
const J6 = MACHXO3_J6, J8 = MACHXO3_J8;
const ballAt = (ball) => {
  const j6 = J6.indexOf(ball), j8 = J8.indexOf(ball);
  return j6 >= 0 ? pinAt('J6', j6 + 1) : j8 >= 0 ? pinAt('J8', j8 + 1) : null;
};
const strip = (name) => Array.from({ length: 40 }, (_, i) => {
  const [x, y] = pinAt(name, i + 1);
  return `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" rx="${i ? 8 : 1}" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="4.5" fill="#1a1508"/>`;
}).join('');
const holes = [[40, 40], [722, 40], [40, 722], [722, 722]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="17" fill="#d9b85a"/><circle cx="${x}" cy="${y}" r="10" fill="#0b0b0b"/>`).join('');

// where the parts are (their centres, on the board)
const POWER = [92, 488];
const LED_X = 712, LED_Y = (i) => 172 + i * 27;            // D9 (top: led_n[0]) .. D2
const DIP_X = 708, DIP_Y = (i) => 548 + i * 20;            // SW2's positions 1 (top: sw_n[0]) .. 4, actuators across
const SW1 = [712, 632];
// on the breadboard: LD0..LD7, SW0..SW7, BTN0..BTN3 in rows, the display (or VGA) on the right
const BB_X = (i) => 40 + i * 34, BB_LED_Y = BH + 70, BB_SW_Y = BH + 150, BB_BTN_Y = BH + 230;
const DIG_X = (i) => 480 + i * 56, DIG_Y = BH + 130;

/** Lattice MachXO3LF Starter Kit: black PCB, 3 x 3 in. The headers J3 and J4 (top) and J6 and J8 (bottom), 2 x 20 landings
 *  each, their pin 1 at the right end; J7 and J1 (SPI / I2C, JTAG) top left; the mini USB J2 on the left edge, the blue
 *  power LED D1 under it; the FTDI FT2232H centre left, its 12 MHz crystal X1; the MachXO3 centre right; the red LEDs
 *  D9..D2 down the right edge, the prototype area under them, the DIP switch SW2 and the push button SW1 under it. The
 *  board has no power switch (the USB powers it): the emulator's is by J2. */
export function machxo3SkLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (res) => board.resources.some((r) => r.name === res);
  const hasDisp = has('an'), hasVga = has('vga_hsync');
  const art = `${breadboard(board, hasDisp, hasVga)}${machxo3SkArt(board)}`;
  const { put, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => put(h('span', { class: `emu-silk mx3-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => put(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(machxo3SkPlaces(board), { h, put, silk: 'emu-silk mx3-silk', mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  // the breadboard: LD0..LD7 over SW0..SW7 and BTN0..BTN3 (the breadboard's LEDs are the first of ledNumbers'), each named, its port under it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    part(put(mkLed(k, 'emu-led b2-led mx3-bbled'), BB_X(k), BB_LED_Y - 10), `led${k}`);
    silk(`LD${k}`, BB_X(k), BB_LED_Y + 14, 'mx3-dark');
    port('led', k, BB_X(k), BB_LED_Y + 26, 'mx3-vport');
    part(put(mkSwitch(k, 'emu-sw icb-sw'), BB_X(k), BB_SW_Y - 24), `sw${k}`);
    silk(`SW${k}`, BB_X(k), BB_SW_Y + 28, 'mx3-dark');
    port('sw', k, BB_X(k), BB_SW_Y + 40, 'mx3-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    part(put(mkButton(k, 'emu-btn mx3-btn'), BB_X(k) - 11, BB_BTN_Y - 12), `btn${k}`);
    silk(`BTN${k}`, BB_X(k), BB_BTN_Y + 18, 'mx3-dark');
    port('btn', k, BB_X(k), BB_BTN_Y + 30);
  }
  // the 4-digit display (AN3..AN0), when the board has it
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    if (!hasDisp) break;
    part(put(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 36, 'mx3-dark');
    port('an', k, x, DIG_Y + 48);
  }
  return wrap;
}

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's MachXO3LF Starter Kit too, #6617:
 *  web/js/circuit-draw-board.js), its J6's and J8's pins where the circuit's part has them. */
export function machxo3SkArt(board) {
  const proto = Array.from({ length: 40 }, (_, i) => `<circle cx="${650 + (i % 4) * 25.4}" cy="${425 + Math.floor(i / 4) * 10.5}" r="3" fill="#d9b85a"/>`).join('');
  return `
    <defs><linearGradient id="mx3pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#181818"/><stop offset="1" stop-color="#0e0e0e"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="6" fill="url(#mx3pcb) #181818" stroke="#000" stroke-width="3"/>
    ${holes}${strip('J3')}${strip('J4')}${strip('J6')}${strip('J8')}
    ${['J3', 'J4', 'J6', 'J8'].map((s) => text(STRIP_X0 + 26, STRIPS[s] + 17, s, { size: 11, anchor: 'start' })).join('')}
    ${[1, 2].map((i) => text(STRIP_X0 + 16, STRIPS.J3 + 5 + (i - 1) * PITCH, `${i}`, { size: 7, weight: 'normal', anchor: 'start' })).join('')}
    ${Array.from({ length: 6 }, (_, i) => `<rect x="20" y="${150 + i * 25.4}" width="14" height="14" fill="#d9b85a"/>`).join('')}${text(27, 140, 'J7', { size: 9 })}
    ${Array.from({ length: 8 }, (_, i) => `<rect x="50" y="${150 + i * 25.4}" width="14" height="14" fill="#d9b85a"/>`).join('')}${text(57, 140, 'J1', { size: 9 })}
    <rect x="0" y="372" width="64" height="76" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="390" width="34" height="40" rx="3" fill="#55595f"/>${text(84, 414, 'J2', { size: 9, anchor: 'start' })}
    <rect x="22" y="462" width="14" height="9" fill="#2a5ad8"/>${text(46, 470, 'D1', { size: 8, anchor: 'start' })}
    ${ic(150, 300, 120, 120, ['FTDI', 'FT2232H'], 9)}${text(210, 444, 'FTDI Chip', { size: 10 })}
    <rect x="290" y="440" width="44" height="22" rx="4" fill="#d8dbe0" stroke="#7b8088"/>${text(312, 455, '12MHz', { size: 7, weight: 'normal', fill: '#333' })}${text(312, 478, 'X1', { size: 8 })}
    ${text(470, 214, 'LATTICE', { size: 14 })}${text(470, 238, /^lcmxo3l-/.test(board.device?.part || '') ? 'MachXO3L Starter Kit' : 'MachXO3LF Starter Kit', { size: 11, weight: 'normal' })}
    ${ic(392, 262, 156, 156, ['MachXO3', (board.device?.part || 'lcmxo3lf-6900c').toUpperCase()], 9)}${text(470, 438, 'U5', { size: 9 })}
    ${proto}${text(626, 470, 'PROTOTYPE AREA', { size: 8, rotate: true, weight: 'normal' })}
    <rect x="${DIP_X - 26}" y="${DIP_Y(0) - 12}" width="52" height="84" rx="2" fill="#2b5fd0" stroke="#173a86"/>${text(DIP_X - 34, DIP_Y(0) + 4, 'SW2', { size: 9, anchor: 'end' })}
    ${[1, 2, 3, 4].map((i) => text(DIP_X + 34, DIP_Y(i - 1) + 4, `${i}`, { size: 8, weight: 'normal', anchor: 'start' })).join('')}
    <rect x="${SW1[0] - 18}" y="${SW1[1] - 14}" width="36" height="28" rx="2" fill="#e9e9e9" stroke="#9a9a9a"/>${text(SW1[0] - 26, SW1[1] + 4, 'SW1', { size: 9, anchor: 'end' })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, D9..D2, SW2's
 *  positions, SW1. */
export function machxo3SkPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by J2
  at('power', POWER[0], POWER[1], { cls: ['emu-power-v', 'mx3-power'] });
  // D9..D2 (led_n[0..7], active low), SW2's positions 1..4 (sw_n[0..3]: closed reads 0) and SW1 (btn_n, active low)
  const n = ledNumbers(board);
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    at('led', LED_X, LED_Y(k) - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'red', cls: 'emu-led b2-led mx3-led', w: 14, h: 8 });
    at('silk', LED_X - 30, LED_Y(k) - 6, { text: `D${9 - k}` });
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    at('sw', DIP_X - 17, DIP_Y(k) - 7, { k, res: 'sw_n', part: `sw_n${k}`, cls: 'emu-sw mx3-dip', w: 34, h: 14 });
  }
  at('btn', SW1[0] - 11, SW1[1] - 11, { k: 0, res: 'btn_n', part: 'btn_n0', cls: 'emu-btn mx3-btn', w: 22, h: 22, look: 'grey' });
  at('port', SW1[0], SW1[1] + 22, { res: 'btn_n', k: 0 });
  return out;
}

const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];
// a wire from a breadboard's point up to a header pin (none to a pin not on J6 or J8)
const wire = (x0, y0, at, colour) => (at ? `<path d="M${x0},${y0} C${x0},${y0 - 60} ${at[0]},${at[1] + 60} ${at[0]},${at[1]}" fill="none" stroke="${esc(colour)}" stroke-width="2" opacity=".85"/>` : '');

/** The breadboard under the board, wired to J6 (LD0..LD7, SW0..SW7, BTN0..BTN3, the UART) and J8 (the 4-digit display: its
 *  segments, its anodes; or a VGA connector), as the board's data has them. */
function breadboard(board, hasDisp, hasVga) {
  const y0 = BH + 16;
  const holeRows = (y) => Array.from({ length: 2 * 64 }, (_, i) => `<rect x="${24 + (i % 64) * 11.4}" y="${y + Math.floor(i / 64) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
  const io = [['led', BB_LED_Y - 12], ['sw', BB_SW_Y - 26], ['btn', BB_BTN_Y - 14]]
    .map(([res, y]) => pinsOf(board, res).map((p, i) => wire(BB_X(i), y, ballAt(p), COLOURS[i % 8])).join('')).join('');
  let right = '';
  if (hasDisp) {
    const segs = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')], ans = pinsOf(board, 'an');
    right = `<g data-module="display"><rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
      ${segs.map((p, i) => wire(DIG_X(0) - 20 + i * 24, DIG_Y - 36, ballAt(p), COLOURS[i])).join('')}
      ${ans.map((p, i) => wire(DIG_X(3 - i), DIG_Y + 36, ballAt(p), '#7a4a2a')).join('')}
      ${text(DIG_X(0) - 32, BH + 250, ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG', 'DP'].map((c, i) => `${c}(${segs[i] ?? ''})`).join(' '), { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })}</g>`;
  } else if (hasVga) {
    const all = ['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].flatMap((r) => pinsOf(board, r));
    right = `<g data-module="vga"><rect x="520" y="${BH + 90}" width="200" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="542" y="${BH + 106}" width="156" height="54" rx="3" fill="#151515"/>
      ${text(620, BH + 180, 'VGA', { size: 12, fill: '#55503f' })}
      ${all.map((p, i) => wire(550 + i * 15, BH + 90, ballAt(p), COLOURS[i % 8])).join('')}</g>`;
  }
  return `<g data-module="io"><rect x="12" y="${y0}" width="${W - 24}" height="${BB - 28}" rx="6" fill="#ebe6d6" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(y0 + 8)}${holeRows(y0 + BB - 50)}${text(24, y0 + 36, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}${io}</g>${right}`;
}
// its parts' look: the red SMD LEDs, the blue DIP switch's white sliders across, the square push buttons; the
// breadboard's switches the iCEBreaker's modules' (emulator-icebreaker.js); the ports upright
machxo3SkLayout.css = `${POWER_V_CSS}
.mx3-power .emu-power-led { left: 22px; top: 4px; }
.mx3-led { width: 14px; height: 8px; }
.mx3-bbled { width: 14px; height: 18px; border-radius: 7px 7px 2px 2px; }
.mx3-btn { width: 22px; height: 22px; border-radius: 50%; background: radial-gradient(#3a3a3a, #111); border: 1px solid #000; cursor: pointer; user-select: none; }
.mx3-btn.on { background: radial-gradient(#d33, #700); }
.mx3-dip { width: 34px; height: 14px; border-radius: 1px; background: #173a86; position: relative; cursor: pointer; }
.mx3-dip::after { content: ''; position: absolute; top: 1px; bottom: 1px; width: 14px; left: 1px; background: #f2f2f2; border-radius: 1px; transition: left .08s; }
.mx3-dip.on::after { left: 19px; }
.mx3-vport .emu-port { writing-mode: vertical-rl; }
.mx3-silk { font-size: 8px; }
.mx3-dark { color: #3a3628; }
`;
