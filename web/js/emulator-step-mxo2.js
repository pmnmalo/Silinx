// Silinx - Board Emulator: STEP's STEP-MXO2 V1.1 drawn as the real board (#6184, #5636). Our own drawing, after the board's
// photos and schematic on its maker's wiki (wiki.stepfpga.com): the board 52 x 18 mm at 20 px a mm, in a DIP-40's size,
// each part where it is, as it is turned, with its silkscreen names; over and under it, the breadboard it is plugged into,
// on which the board's data puts the examples' LEDs, switches and buttons (its top row, P1) and their display or VGA
// (its bottom row, P2), each wired to its pin.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART, STEP_P1, STEP_P2 } from '/core/circuit-boards.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';

const W = 1040, BH = 360, T = 240, BB = 250, H = T + BH + BB;   // the board T down, the breadboard over it and under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the DIP-40's rows (2.54 mm apart, 15.24 mm between them): P1 left to right along the top, P2 right to left along the bottom
// (its pin 1 bottom right), each pin's silkscreen and ball
// (core/circuit-boards.js, #6617: the circuit's STEP-MXO2's pins, its P2 6 pitches under P1)
const P1 = STEP_P1, P2 = STEP_P2, A = BOARD_ART['step-mxo2'];
const PIN_X = (j) => A.pin1[0] + j * A.pitch, TOP_Y = A.pin1[1], BOT_Y = TOP_Y + 6 * A.pitch;
// a ball's pin: [x, y] on the board, or null
const ballAt = (ball) => {
  const t = P1.findIndex(([, b]) => b === ball), b = P2.findIndex(([, x]) => x === ball);
  return t >= 0 ? [PIN_X(t), TOP_Y] : b >= 0 ? [PIN_X(19 - b), BOT_Y] : null;
};
const row = (y, pins, rev) => pins.map(([name], j) => {
  const x = PIN_X(rev ? 19 - j : j);
  return `<circle cx="${x}" cy="${y}" r="16" fill="#e2c35a"/><circle cx="${x}" cy="${y}" r="7" fill="#1d1a0c"/>${text(x, y + (y < BH / 2 ? 34 : -24), name, { size: 10 })}`;
}).join('');

// where the parts are (their centres, on the board)
const POWER = [74, 250];
const RGB_AT = [['rgb1_n', 'LED1', 312, 112], ['rgb2_n', 'LED2', 312, 248]];
const BTN_AT = [['K1', 780, 112], ['K2', 780, 248]];          // btn_n[0..1]
const LD_AT = [['LD1', 884, 130], ['LD2', 884, 230]];          // led_n[0..1]
// on the breadboard: over the top row, each part over its pin; under the bottom row, the display (or VGA) and BTN1..BTN3
const OVER_Y = 150, DIG_X = (i) => 300 + i * 56, DIG_Y = T + BH + 150;

/** STEP-MXO2 V1.1: green PCB in a DIP-40's size. The micro USB J1 on the left end (it powers the board alone), the red power
 *  LED LD3 by it with the board's name; the RGB LEDs LED1 (top) and LED2; the MachXO2 in the middle, turned 45 degrees; the
 *  buttons K1 (top) and K2; the LEDs LD1 and LD2 across; the JTAG header P3 on the right end, its pins out of the board. The
 *  header's rows P1 (top) and P2 (bottom) along the long edges. The emulator's power switch is by J1. */
export function stepMxo2Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const has = (res) => board.resources.some((r) => r.name === res);
  const hasDisp = has('an'), hasVga = has('vga_hsync');
  const n = ledNumbers(board);
  const art = `${breadboard(board, hasDisp, hasVga)}<g transform="translate(0 ${T})">` + stepMxo2Art(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under the top breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => putAt(h('span', { class: `emu-silk stp-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(stepMxo2Places(board), { h, put, silk: 'emu-silk stp-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // the board's RGB LEDs (red, green, blue)
  for (const [res, name, x, y] of RGB_AT) {
    ['red', 'green', 'blue'].forEach((c, i) => {
      const l = mkLed(n[res] + i, 'emu-led stp-rgb');
      l.dataset.colour = c;
      part(put(l, x - 12 + i * 9, y - 4), `${name.toLowerCase()}_${c}`);
    });
  }
  // over the top row: LD0..LD7, SW0..SW3 and BTN0 over their pins; under the bottom row: BTN1..BTN3 under theirs
  const over = (res, k, mk, label, dy) => {
    const at = ballAt(pinsOf(board, res)[k]);
    if (!at) return;
    part(putAt(mk(), at[0], OVER_Y + dy), `${res}${k}`);
    silk(`${label}${k}`, at[0], OVER_Y - 100, 'stp-dark');
    port(res, k, at[0], OVER_Y - 86, 'stp-vport');
  };
  // (the breadboard's LEDs the first of ledNumbers')
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    over('led', k, () => mkLed(k, 'emu-led b2-led stp-bbled'), 'LD', -10);
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i;
    over('sw', k, () => mkSwitch(k, 'emu-sw icb-sw'), 'SW', -24);
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, at = ballAt(pinsOf(board, 'btn')[k]);
    if (!at) continue;
    const top = at[1] === TOP_Y, y = top ? OVER_Y : T + BH + 60;
    part(putAt(mkButton(k, 'emu-btn stp-btn'), at[0] - 13, y - 13), `btn${k}`);
    silk(`BTN${k}`, at[0], top ? y - 100 : y + 22, 'stp-dark');
    port('btn', k, at[0], top ? y - 86 : y + 34, top ? 'stp-vport' : '');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    if (!hasDisp) break;
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 36, 'stp-dark');
    port('an', k, x, DIG_Y + 48);
  }
  return wrap;
}

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's STEP-MXO2 too, #6617: web/js/circuit-draw-board.js),
 *  its headers' pins where the circuit's part has them. */
export function stepMxo2Art(board) {
  return `
    <defs><linearGradient id="stppcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22733a"/><stop offset="1" stop-color="#1a5c2d"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="10" fill="url(#stppcb) #22733a" stroke="#0e3a18" stroke-width="3"/>
    ${row(TOP_Y, P1, false)}${row(BOT_Y, P2, true)}${text(PIN_X(0) - 22, TOP_Y + 5, 'P1', { size: 10, anchor: 'end' })}${text(PIN_X(19) + 22, BOT_Y + 5, 'P2', { size: 10, anchor: 'start' })}
    ${text(PIN_X(9), TOP_Y + 54, 'GPIO[1:29]', { size: 9, weight: 'normal' })}
    <rect x="0" y="146" width="66" height="70" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="160" width="30" height="42" rx="3" fill="#55595f"/>${text(84, 136, 'J1', { size: 10, anchor: 'start' })}
    <rect x="128" y="236" width="14" height="9" fill="#c0392b"/>${text(150, 245, 'LD3', { size: 8, anchor: 'start' })}${text(150, 278, 'STEP V1.1', { size: 13, anchor: 'start' })}${text(150, 296, 'E-Base', { size: 9, weight: 'normal', anchor: 'start' })}
    ${RGB_AT.map(([, name, x, y]) => `<rect x="${x - 20}" y="${y - 20}" width="40" height="40" rx="4" fill="#f4f4f0" stroke="#9a9a96"/>${text(x, y + 38, name, { size: 9 })}`).join('')}
    <g transform="rotate(45 520 180)">${ic(460, 120, 120, 120, [], 8)}</g>${text(520, 176, 'MachXO2', { size: 11, fill: '#ddd' })}${text(520, 192, (board.device?.part || 'lcmxo2-1200hc').toUpperCase(), { size: 8, weight: 'normal', fill: '#bbb' })}
    ${BTN_AT.map(([name, x, y]) => `<rect x="${x - 26}" y="${y - 26}" width="52" height="52" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/>${text(x + 40, y + 4, name, { size: 10, anchor: 'start' })}`).join('')}
    ${LD_AT.map(([name, x, y]) => text(x, y - 16, name, { size: 8 })).join('')}
    <rect x="${W - 64}" y="134" width="62" height="92" fill="#151515"/>${Array.from({ length: 6 }, (_, i) => `<rect x="${W - 52 + (i % 2) * 26}" y="${144 + Math.floor(i / 2) * 26}" width="12" height="12" fill="#e2c35a"/>`).join('')}
    ${text(W - 74, 130, 'P3', { size: 9, anchor: 'end' })}${['GND TDI', 'TCK TDO', 'TMS 3.3V'].map((t, i) => text(W - 74, 156 + i * 26, t, { size: 7, anchor: 'end', weight: 'normal' })).join('')}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, K1 and K2, LD1 and LD2. */
export function stepMxo2Places(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), by J1
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'stp-power'] });
  // its K1, K2 (btn_n, active low) and LD1, LD2 (led_n, active low; its RGB LEDs the layout's)
  for (let i = 0; i < 2; i++) {
    const k = 1 - i, [, x, y] = BTN_AT[k];
    at('btn', x - 13, y - 13, { k, res: 'btn_n', part: `btn_n${k}`, cls: 'emu-btn stp-btn', w: 26, h: 26, look: 'grey' });
    at('port', x + 40, y + 12, { res: 'btn_n', k });
  }
  const n = ledNumbers(board);
  LD_AT.forEach(([, x, y], k) => at('led', x, y - 4, { k, num: n.led_n + k, part: `led_n${k}`, colour: 'red', cls: 'emu-led b2-led stp-ld', w: 8, h: 14 }));
  return out;
}

const COLOURS = ['#c0392b', '#e67e22', '#f1c40f', '#27ae60', '#2980b9', '#8e44ad', '#7f8c8d', '#ecf0f1'];
// a wire from a breadboard's point to a header pin (none to a pin not on the header)
const wire = (x0, y0, at, colour) => (at ? `<path d="M${x0},${y0} C${x0},${(y0 + at[1]) / 2} ${at[0]},${(y0 + at[1]) / 2} ${at[0]},${at[1]}" fill="none" stroke="${esc(colour)}" stroke-width="2.5" opacity=".85"/>` : '');

/** The breadboard the board is plugged into: over it, its parts on the top row's pins; under it, the 4-digit display (its
 *  segments and anodes on the bottom row's pins) or a VGA connector, and the buttons on the bottom row, each wired to its pin. */
function breadboard(board, hasDisp, hasVga) {
  const holeRows = (y) => Array.from({ length: 2 * 88 }, (_, i) => `<rect x="${24 + (i % 88) * 11.4}" y="${y + Math.floor(i / 88) * 9}" width="3" height="3" fill="#a59c82"/>`).join('');
  const on = (a) => a && [a[0], a[1] + T];
  const topWires = ['led', 'sw', 'btn'].flatMap((res) => pinsOf(board, res).map((p) => ballAt(p)).filter((a) => a && a[1] === TOP_Y))
    .map((a, i) => wire(a[0], OVER_Y + 20, on(a), COLOURS[i % 8])).join('');
  const btnWires = pinsOf(board, 'btn').map((p) => ballAt(p)).filter((a) => a && a[1] === BOT_Y).map((a, i) => wire(a[0], T + BH + 46, on(a), COLOURS[i])).join('');
  let under = '';
  if (hasDisp) {
    const segs = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')], ans = pinsOf(board, 'an');
    under = `<g data-module="display"><rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
      ${segs.map((p, i) => wire(DIG_X(0) - 20 + i * 24, DIG_Y - 36, on(ballAt(p)), COLOURS[i])).join('')}
      ${ans.map((p, i) => wire(DIG_X(3 - i), DIG_Y + 36, on(ballAt(p)), '#7a4a2a')).join('')}</g>`;
  } else if (hasVga) {
    const all = ['vga_red', 'vga_green', 'vga_blue', 'vga_hsync', 'vga_vsync'].flatMap((r) => pinsOf(board, r));
    under = `<g data-module="vga"><rect x="300" y="${DIG_Y - 30}" width="200" height="16" rx="2" fill="#b9bec6" stroke="#6b7079"/><rect x="322" y="${DIG_Y - 14}" width="156" height="54" rx="3" fill="#151515"/>
      ${text(400, DIG_Y + 62, 'VGA', { size: 12, fill: '#55503f' })}
      ${all.map((p, i) => wire(330 + i * 15, DIG_Y - 30, on(ballAt(p)), COLOURS[i % 8])).join('')}</g>`;
  }
  return `<g data-module="io"><rect x="12" y="8" width="${W - 24}" height="${H - 16}" rx="6" fill="#ebe6d6" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(18)}${holeRows(H - 36)}${text(24, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}${topWires}${btnWires}</g>${under}`;
}
// its parts' look: the RGB LEDs' three dies, the white tact buttons, the SMD LEDs across; the ports upright
stepMxo2Layout.css = `${POWER_V_CSS}
.stp-power .emu-power-led { left: 22px; top: 4px; }
.emu-led.stp-rgb { width: 7px; height: 7px; border-width: 0; }
.stp-ld { width: 8px; height: 14px; }
.stp-bbled { width: 14px; height: 18px; border-radius: 7px 7px 2px 2px; }
.stp-btn { width: 26px; height: 26px; border-radius: 50%; background: radial-gradient(#3a3a3a, #111); border: 1px solid #000; cursor: pointer; user-select: none; }
.stp-btn.on { background: radial-gradient(#d33, #700); }
.stp-vport .emu-port { writing-mode: vertical-rl; }
.stp-silk { font-size: 8px; }
.stp-dark { color: #3a3628; }
`;
