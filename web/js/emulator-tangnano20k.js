// Silinx - Board Emulator: the Tang Nano 20K drawn as the real board (#6641). Our own drawing, after the board's rendering and
// pinout in its maker's wiki, as they show it (the USB-C on the left, the HDMI on the right; the board 54.04 x 22.55 mm, 806 x
// 340): each part where it is, with its silkscreen's names (its maker's name not drawn); over and under it, the breadboards on
// its headers J5 and J6 that the board's data puts the examples' LEDs and switches (J5) and display, SW7, BTN2 and BTN3 (J6) on.
import { ledNumbers } from '/core/emulate.js';
import { BOARD_ART } from '/core/circuit-boards.js';
import { TANG20K_J5, TANG20K_J6 } from '/core/boards-tangnano9k.js';
import { boardFrame, svgText as text, ic, putPlaces } from './emulator-pcb.js';
import { tangnano9kLayout, BREADBOARD, holeRows, wire, COLOURS } from './emulator-tangnano9k.js';

const A = BOARD_ART.tangnano20k, W = A.w, BH = A.h, T = 190, BB = 230, H = T + BH + BB;   // the board T down, J5's breadboard over it, J6's under it
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers: J5 along the top edge, J6 along the bottom edge, 20 pins each, pin 1 at the USB-C's end (core/circuit-boards.js:
// the circuit's Tang Nano 20K's pins, its J6 8 pitches under J5)
const PIN_X = (j) => A.pin1[0] + j * A.pitch, J5_Y = A.pin1[1], J6_Y = J5_Y + 8 * A.pitch;
const rowOf = (pin) => (TANG20K_J5.includes(pin) ? TANG20K_J5 : TANG20K_J6);
const pinX = (pin) => PIN_X(Math.max(0, rowOf(pin).indexOf(pin)));
const headerRow = (y) => Array.from({ length: 20 }, (_, j) => `<circle cx="${PIN_X(j)}" cy="${y}" r="10" fill="#e8d84a"/><circle cx="${PIN_X(j)}" cy="${y}" r="5" fill="#2a2410"/>`).join('');
const pinNames = (row, y) => row.map((p, j) => text(PIN_X(j), y, p, { size: 8, weight: 'normal' })).join('');

// where the parts are (their centres, on the board)
const POWER = [106, 166];
const BTN_AT = [[52, 279], [52, 61]];                      // S1, S2: btn[0..1]
const LED_X = (i) => 145 + i * 19.8, LED_Y = 282;          // LED0 (left) .. LED5: led_n[0..1], the others an's lines
// over J5, each part over its pin: LD0..LD7, SW0..SW6; under J6: SW7, BTN2, BTN3 under their pins, the display AN3..AN0
const TOP_LED_Y = 112, TOP_SW_Y = 92, BOT_Y = T + BH + 62;
const DIG_X = (i) => 540 + i * 54, DIG_Y = T + BH + 140;

/** Sipeed Tang Nano 20K: black PCB. The USB-C on the left end, the buttons S2 (top) and S1 (bottom) beside it, the GW2AR-18
 *  left of the middle, LED0..LED5 in a row under it, the board's name over the middle, the two small ICs, the crystal, the
 *  WS2812 RGB LED, the UPDATE button, the LCD's 40-pin FPC connector along the bottom, the HDMI connector on the right end;
 *  the headers J5 (top) and J6 (bottom) along the long edges. The board has no power switch (the USB powers it): the
 *  emulator's is by the USB-C. Over it, the breadboard on J5 (LD0..LD7, SW0..SW6); under it, the breadboard on J6 (SW7,
 *  BTN2, BTN3, the 4-digit display, its anodes wired to LED2..LED5's lines). */
export function tangnano20kLayout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const hasDisp = board.resources.some((r) => r.name === 'an');
  const art = `${topBreadboard(board)}${bottomBreadboard(board, hasDisp)}<g transform="translate(0 ${T})">` + tangnano20kArt(board) + '</g>';
  const { put: putAt, wrap } = boardFrame({ h, W, H, art, board, title, clockNote });
  const put = (el, x, y, cls) => putAt(el, x, y + T, cls);   // (on the board, under J5's breadboard)
  const part = (w, name) => { w.dataset.part = name; return w; };
  const silk = (t, x, y, cls = '') => putAt(h('span', { class: `emu-silk tn20-silk ${cls}` }, t), x, y);
  const port = (res, k, x, y, cls = '') => putAt(h('span', { class: `emu-port${bitFor(res, k) ? '' : ' nc'}` }, portLabel(res, k)), x, y, cls);
  putPlaces(tangnano20kPlaces(board), { h, put, silk: 'emu-silk tn20-silk', mkLed, mkButton, mkPower, portLabel, bitFor });
  // J5's breadboard: LD0..LD7 and the switches on J5 (SW7 on J6's), each by its pin, named with it, its port by it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, p = pinsOf(board, 'led')[k];
    part(putAt(mkLed(k, 'emu-led b2-led tn9-bbled'), pinX(p), T - TOP_LED_Y), `led${k}`);
    silk(`LD${k}`, pinX(p), T - TOP_LED_Y - 26, 'tn20-dark');
    port('led', k, pinX(p), T - TOP_LED_Y - 70, 'tn9-vport');
  }
  for (let i = 0; i < 8; i++) {
    const k = 7 - i, p = pinsOf(board, 'sw')[k], top = rowOf(p) === TANG20K_J5, y = top ? T - TOP_SW_Y - 24 : BOT_Y;
    part(putAt(mkSwitch(k, 'emu-sw icb-sw'), pinX(p), y), `sw${k}`);
    silk(`SW${k}`, pinX(p), top ? y - 20 : y + 52, 'tn20-dark');
    port('sw', k, pinX(p), top ? y - 64 : y + 64, 'tn9-vport');
  }
  // J6's breadboard: BTN2, BTN3 under their pins (BTN0 and BTN1 the board's S1, S2), the 4-digit display (AN3..AN0)
  for (let i = 0; i < 2; i++) {
    const k = 3 - i, p = pinsOf(board, 'btn')[k];
    part(putAt(mkButton(k, 'emu-btn tn9-btn'), pinX(p), BOT_Y + 12), `btn${k}`);
    silk(`BTN${k}`, pinX(p), BOT_Y + 52, 'tn20-dark');
    port('btn', k, pinX(p), BOT_Y + 64, 'tn9-vport');
  }
  for (let i = 0; i < 4; i++) {
    const k = 3 - i, x = DIG_X(i);
    if (!hasDisp) break;
    part(putAt(mkDigit(k), x, DIG_Y - 27), `an${k}`);
    silk(`AN${k}`, x, DIG_Y + 36, 'tn20-dark');
    port('an', k, x, DIG_Y + 48);
  }
  return wrap;
}

/** Its drawing alone, its breadboard kit not drawn (the circuit editor's Tang Nano 20K too: web/js/circuit-draw-board.js), its
 *  headers' pins where the circuit's part has them. LED2..LED5 drawn as they are: the examples' display's anodes on their lines. */
export function tangnano20kArt() {
  const smdLed = (i) => `<rect x="${LED_X(i) - 6}" y="${LED_Y - 9}" width="12" height="18" rx="1" fill="#f4f4f0" stroke="#999"/><rect x="${LED_X(i) - 4}" y="${LED_Y - 3}" width="8" height="6" fill="#e9e3c9"/>`;
  return `
    <defs><linearGradient id="tn20pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#232325"/><stop offset="1" stop-color="#161618"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${BH - 4}" rx="22" fill="url(#tn20pcb) #232325" stroke="#000" stroke-width="3"/>
    ${headerRow(J5_Y)}${headerRow(J6_Y)}${text(PIN_X(0) - 30, J5_Y + 4, 'J5', { size: 9, anchor: 'start' })}${text(PIN_X(0) - 30, J6_Y + 4, 'J6', { size: 9, anchor: 'start' })}
    ${pinNames(TANG20K_J5, J5_Y + 26)}${pinNames(TANG20K_J6, J6_Y - 18)}
    <rect x="0" y="95" width="92" height="145" rx="10" fill="#c3c7cd" stroke="#6b7079"/><rect x="0" y="122" width="42" height="91" rx="8" fill="#55595f"/>${text(46, 254, 'USB-C', { size: 9 })}
    ${BTN_AT.map(([x, y]) => `<rect x="${x - 25}" y="${y - 22}" width="50" height="44" rx="3" fill="#e9e9e9" stroke="#9a9a9a"/>`).join('')}
    ${text(BTN_AT[0][0] + 44, BTN_AT[0][1] + 4, 'S1', { size: 10 })}${text(BTN_AT[1][0] + 44, BTN_AT[1][1] + 4, 'S2', { size: 10 })}
    ${ic(129, 76, 159, 158, [], 9)}${text(208, 150, 'GW2AR-LV18', { size: 11, fill: '#ddd' })}${text(208, 166, 'QN88C8/I7', { size: 9, weight: 'normal', fill: '#bbb' })}
    ${text(390, 52, 'TANG NANO', { size: 17 })}${text(560, 52, '[20K]', { size: 17 })}
    ${[0, 1, 2, 3, 4, 5].map((i) => smdLed(i)).join('')}${text(LED_X(5) + 20, LED_Y + 4, 'LED5', { size: 7, anchor: 'start' })}
    <rect x="292" y="82" width="27" height="27" rx="2" fill="#141414" stroke="#2c2c2c"/>
    <rect x="390" y="81" width="29" height="29" rx="2" fill="#f2f2f2" stroke="#999"/><circle cx="404.5" cy="95.5" r="7" fill="#dcdcdc"/>${text(404, 124, 'WS2812', { size: 7, weight: 'normal' })}
    ${[448, 474, 500, 525].map((x) => `<circle cx="${x}" cy="87" r="6" fill="#e8d84a"/>`).join('')}
    <rect x="565" y="82" width="27" height="27" rx="2" fill="#f2f2f2" stroke="#999"/>
    ${ic(327, 123, 77, 78, [], 8)}${ic(450, 120, 86, 75, [], 8)}
    <rect x="414" y="174" width="26" height="20" rx="3" fill="#d8dbe0" stroke="#7b8088"/>
    <rect x="564" y="144" width="30" height="40" rx="3" fill="#2a2a2a" stroke="#555"/><circle cx="579" cy="164" r="9" fill="#111"/>${text(608, 166, 'UPDATE', { size: 8, rotate: true })}
    <rect x="626" y="98" width="14" height="40" fill="#151515"/><rect x="626" y="146" width="14" height="40" fill="#151515"/>${text(633, 210, '1', { size: 10 })}
    <rect x="294" y="203" width="354" height="87" rx="3" fill="#f2f2f2" stroke="#999"/><rect x="306" y="216" width="330" height="40" fill="#151515"/>${text(471, 280, 'LCD', { size: 9, fill: '#55503f' })}
    <rect x="668" y="50" width="138" height="240" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="700" y="78" width="100" height="184" rx="4" fill="#9da2a9"/>${text(686, 170, 'HDMI', { size: 11, rotate: true })}`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, S1 and S2, LED0 and LED1,
 *  the WS2812 (#8368: its lens, lit in its colour on the bench, circuit-draw-board.js). */
export function tangnano20kPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'tn9-power'] });
  // S1, S2 (btn[0..1], active high) on the board, their ports right of them
  for (let k = 0; k < 2; k++) {
    const [x, y] = BTN_AT[k];
    at('btn', x, y - 12, { k, part: `btn${k}`, cls: 'emu-btn tn9-btn', w: 24, h: 24, look: 'grey' });
    at('port', x + 58, y, { res: 'btn', k });
  }
  // LED0, LED1 (led_n[0..1], active low); LED2..LED5 drawn (an's lines)
  const n = ledNumbers(board);
  for (let k = 0; k < 2; k++) at('led', LED_X(k), LED_Y - 6, { k, num: n.led_n + k, part: `led_n${k}`, cls: 'emu-led b2-led tn20-led', w: 10, h: 14 });
  at('ws2812', 404.5, 88.5, { res: 'rgb_led', k: 0, part: 'rgb_led', w: 14, h: 14 });
  return out;
}

/** J5's breadboard over the board: LD0..LD7 and SW0..SW6, each over its pin, wired to it. */
function topBreadboard(board) {
  const pinY = T + J5_Y;
  const on = (res) => pinsOf(board, res).filter((p) => TANG20K_J5.includes(p));
  const ioWires = [['led', T - TOP_LED_Y + 10], ['sw', T - TOP_SW_Y]].map(([res, y]) => on(res).map((p, i) => wire(pinX(p), y, pinX(p), pinY, COLOURS[i % 8])).join('')).join('');
  return `<g data-module="io"><rect x="20" y="8" width="${W - 40}" height="${T - 30}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, 18, 68)}${holeRows(32, T - 46, 68)}${text(32, 44, 'BREADBOARD', { size: 8, anchor: 'start', fill: '#55503f' })}
    ${ioWires}</g>`;
}

/** J6's breadboard under the board: SW7, BTN2 and BTN3 under their pins; the 4-digit display, its segments on J6's pins 1..10,
 *  its anodes on LED2..LED5's (J6's 15..18), as the board's data has them. */
function bottomBreadboard(board, hasDisp) {
  const pinY = T + J6_Y, y0 = T + BH + 14;
  const ins = [...pinsOf(board, 'sw').filter((p) => TANG20K_J6.includes(p)), ...pinsOf(board, 'btn').slice(2)];
  const inWires = ins.map((p, i) => wire(pinX(p), BOT_Y + 2, pinX(p), pinY, COLOURS[(i + 4) % 8])).join('');
  const base = `<rect x="20" y="${y0}" width="${W - 40}" height="${BB - 24}" rx="6" fill="${BREADBOARD}" stroke="#b7ae94" stroke-width="2"/>
    ${holeRows(32, y0 + 8, 68)}${holeRows(32, y0 + BB - 46, 68)}`;
  if (!hasDisp) return `<g data-module="io">${base}${inWires}</g>`;
  const segs = ['CA', 'CB', 'CC', 'CD', 'CE', 'CF', 'CG'].map((c, i) => `${c}(${pinsOf(board, 'seg')[i] ?? ''})`).concat(`DP(${pinsOf(board, 'dp')[0] ?? ''})`);
  const segPins = [...pinsOf(board, 'seg'), ...pinsOf(board, 'dp')];
  const anWires = pinsOf(board, 'an').map((p, i) => wire(DIG_X(3 - i), DIG_Y - 36, pinX(p), pinY, '#7a4a2a')).join('');
  return `<g data-module="display">${base}
    <rect x="${DIG_X(0) - 32}" y="${DIG_Y - 36}" width="${DIG_X(3) - DIG_X(0) + 64}" height="72" rx="3" fill="#0b0b0b" stroke="#2a2a2a"/>
    ${segs.map((t, i) => text(60 + (i % 4) * 74, T + BH + 160 + Math.floor(i / 4) * 14, t, { size: 7, anchor: 'start', weight: 'normal', fill: '#55503f' })).join('')}
    ${segPins.map((p, i) => wire(DIG_X(0) - 32, DIG_Y - 20 + i * 5, pinX(p), pinY, COLOURS[i])).join('')}
    ${anWires}${inWires}</g>`;
}
// its parts' look: the 9K's (its buttons, breadboard LEDs, upright power switch, upright ports: emulator-tangnano9k.js); the board's
// SMD LEDs upright
tangnano20kLayout.css = `${tangnano9kLayout.css}
.tn20-led { width: 10px; height: 14px; }
.tn20-silk { font-size: 8px; }
.tn20-dark { color: #3a3628; }
`;
