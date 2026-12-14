// Silinx - Board Emulator: the Colorlight i5 in its extension board drawn as the real one (#6640). Our own drawing, after
// the extension board's photo and pinout (wuxx/Colorlight-FPGA-Projects: doc/ext-board-1.jpg, doc/i5-extboard-pinout.png):
// each part where it is, in proportion (the board 101 x 76 mm, 13 pixels a millimetre), with its silkscreen's names. Its
// headers P2..P6 (2 x 15) along its edges, P1 (the Ethernet's) on the right, the HDMI connector on the top edge, the USB-C
// (its DAPLink) on the bottom one, the button PWR by P6; the i5 module in its SO-DIMM slot in the middle. Under it, on a
// breadboard: the board's LEDs LD0..LD7 on P5 (its data's led, at the right end) and the modules a design's ports make on
// its headers (an example's display, switches, buttons: core/emulate-headers.js), as the Cmod A7's.
import { ledNumbers } from '/core/emulate.js';
import { boardFrame, svgText as text, ic, POWER_V_CSS, putPlaces } from './emulator-pcb.js';
import { pmodBlocks, pmodArt, putPmods, PMOD_CSS } from './emulator-pmods.js';

const S = 13, M = (mm) => Math.round(mm * S * 10) / 10, P = 2.54;   // (millimetres to pixels; the headers' pitch)
const W = M(101), H = M(76);
// its headers' pins (their centres, mm): [x, y, pin 1]; P3 and P2 along the top edge (their outer row on top, pin 1 at its
// right end), P5 and P6 along the bottom one (their outer row below, pin 1 at its left end), P4 down the left edge and P1
// down the right one (pin 1 at the top); all on one 0.1 inch grid from P3's outer row's left end (column c, row r: GX, GY),
// as the circuit's Colorlight i5 has them (core/circuit-boards.js, #6899): P2 and P6 23 columns right of P3 and P5, P4 and
// P1 6 rows down, P5 and P6 25 rows down
const GX = (c) => 3.6 + c * P, GY = (r) => 4.5 + r * P;
const across = (x0, yOut, yIn, one) => Array.from({ length: 30 }, (_, i) => [x0 + (i % 15) * P, i < 15 ? yOut : yIn, i === one]);
const down = (xA, xB, y0) => Array.from({ length: 30 }, (_, i) => [i % 2 ? xB : xA, y0 + Math.floor(i / 2) * P, i === 0]);
const HEADERS = {
  P3: across(GX(0), GY(0), GY(1), 14), P2: across(GX(23), GY(0), GY(1), 14),
  P5: across(GX(0), GY(26), GY(25), 0), P6: across(GX(23), GY(26), GY(25), 0),
  P4: down(GX(0), GX(1), GY(6)), P1: down(GX(36), GX(37), GY(6)),
};
const pad = ([x, y, one]) => (one ? `<rect x="${M(x) - 11}" y="${M(y) - 11}" width="22" height="22" fill="#d9b35a"/>` : `<circle cx="${M(x)}" cy="${M(y)}" r="11" fill="#d9b35a"/>`)
  + `<circle cx="${M(x)}" cy="${M(y)}" r="6" fill="#0d2610"/>`;
// each header's outline and its name where its silkscreen has it
const NAMES = { P3: [39, 11], P2: [97, 11], P5: [21, 66], P6: [79, 66], P4: [9, 37.5], P1: [93, 37.5] };
const headerArt = () => Object.entries(HEADERS).map(([name, pins]) => {
  const xs = pins.map((p) => p[0]), ys = pins.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs) - 1.4, Math.max(...xs) + 1.4, Math.min(...ys) - 1.4, Math.max(...ys) + 1.4];
  return `<rect x="${M(x0)}" y="${M(y0)}" width="${M(x1 - x0)}" height="${M(y1 - y0)}" fill="none" stroke="#eef3ec" stroke-width="2"/>`
    + pins.map(pad).join('') + text(M(NAMES[name][0]), M(NAMES[name][1]), name, { size: 22, weight: 'normal', anchor: name === 'P1' ? 'end' : name === 'P4' ? 'start' : 'middle' });
}).join('');

// where its own parts are (their centres, mm): the module's LED D2, the emulator's power switch (the board has none: the
// USB-C powers it) left of the USB-C, the button PWR
const D2 = [81, 30.5], POWER = [42.4, 63], PWR = [71.9, 62.6];
// the breadboard under the board (as emulator-pmods.js draws it: ROOM high), its LEDs LD7..LD0 at its right end (LD0 the
// rightmost)
const ROOM = 186, LED_PITCH = 30, LED_X = (k) => W - 40 - (k + 0.5) * LED_PITCH;

/** Colorlight i5 + its extension board: a green PCB, its headers P2..P6 for the FPGA's pins, P1 the Ethernet's; the HDMI
 *  connector (HDMI1) on the top edge between P3 and P2, the USB-C of its DAPLink (JTAG and serial port) on the bottom edge
 *  between P5 and P6, the regulator and the power LED by it, the button PWR and the JTAG pads (TCK, TMS, TDI, TDO: their
 *  names under the module's edge, not drawn) right of it; the i5 module in the SO-DIMM slot: the ECP5, the SDRAM left of it, the two Ethernet PHYs right of it, the
 *  module's LED D2 by its version (V7.0). Under it, the modules on its headers. */
export function colorlightI5Layout({ board, title, h, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, clockNote, mkPower }) {
  const mods = pmodBlocks(board, W, H);
  const art = colorlightI5Art(board) + (mods.room ? pmodArt(mods) : breadboard()) + ledBlock(board);
  const { pcb, put, wrap } = boardFrame({ h, W, H: H + ROOM, art, board, title, clockNote });
  pcb.dataset.moduleRoom = ROOM; pcb.classList.add('emu-room-below');
  putPlaces(colorlightI5Places(board), { h, put, silk: 'emu-silk ci5-silk', portCls: 'ci5-port', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor });
  putPmods(mods, { board, h, put, mkDigit, mkLed, mkSwitch, mkButton, portLabel, bitFor, silk: 'ci5-silk', swCls: 'emu-sw bs2-sw', btnCls: 'emu-btn nx2-btn' });
  return wrap;
}

/** Its drawing alone: the extension board, the i5 module in its slot (the circuit editor's Colorlight i5 too,
 *  web/js/circuit-draw-board.js, #6899: its headers' pins where the circuit's part has them). */
export function colorlightI5Art(board) {
  const part = (board.device?.part || 'lfe5u-25f').toUpperCase();
  return `
    <defs><linearGradient id="ci5pcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c9c3e"/><stop offset="1" stop-color="#238633"/></linearGradient></defs>
    <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="8" fill="url(#ci5pcb) #2c9c3e" stroke="#145a20" stroke-width="3"/>
    ${headerArt()}
    <rect x="${M(41.5)}" y="0" width="${M(17)}" height="${M(10)}" rx="4" fill="#c3c7cd" stroke="#6b7079"/><rect x="${M(43.5)}" y="${M(1)}" width="${M(13)}" height="${M(4.5)}" rx="3" fill="#55595f"/>
    ${text(M(50), M(14.8), 'HDMI1', { size: 16, weight: 'normal' })}
    <rect x="${M(45.5)}" y="${M(68)}" width="${M(7)}" height="${M(8) - 2}" rx="6" fill="#c3c7cd" stroke="#6b7079"/><rect x="${M(46.6)}" y="${M(71.5)}" width="${M(4.8)}" height="${M(2)}" rx="6" fill="#55595f"/>
    ${ic(M(55.6), M(61), M(4.5), M(3.6))}${text(M(57.8), M(66.6), 'SOT-89', { size: 10, weight: 'normal' })}
    <rect x="${M(47.4) - 6}" y="${M(62.8) - 8}" width="12" height="16" rx="1" fill="#e7ece6" stroke="#8a8a8a"/>
    <rect x="${M(PWR[0] - 3.4)}" y="${M(PWR[1] - 1.9)}" width="${M(6.8)}" height="${M(3.8)}" rx="2" fill="#d6d9de" stroke="#7b8088"/>
    ${text(M(PWR[0]), M(PWR[1] + 3.5), 'PWR', { size: 13, weight: 'normal' })}
    ${[0, 1, 2, 3].map((i) => `<circle cx="${M(67.5 + i * 2.3)}" cy="${M(58.2)}" r="12" fill="#d9b35a"/>`).join('')}
    <rect x="${M(14.4)}" y="${M(17.7)}" width="${M(72.9)}" height="${M(3.4)}" rx="2" fill="#e8e8e2" stroke="#9a9a92"/>${text(M(50), M(20.3), '9A6CA', { size: 12, weight: 'normal', fill: '#55595f' })}
    <rect x="${M(14.2)}" y="${M(19)}" width="${M(2)}" height="${M(27)}" rx="2" fill="#c9cdd3" stroke="#7b8088"/><rect x="${M(85.3)}" y="${M(19)}" width="${M(2)}" height="${M(27)}" rx="2" fill="#c9cdd3" stroke="#7b8088"/>
    <rect x="${M(15.7)}" y="${M(22)}" width="${M(70)}" height="${M(34.5)}" rx="6" fill="#2f7a3c" stroke="#173f1e" stroke-width="2"/>
    ${ic(M(38.1), M(29.7), M(15), M(15), ['LATTICE', part], 15)}
    ${ic(M(30.1), M(30.6), M(8), M(14.7), ['SDRAM'], 11)}
    ${ic(M(68.7), M(29.5), M(7.5), M(7.5), ['B50612D'], 9)}${ic(M(68.7), M(42.3), M(7.5), M(7.5), ['B50612D'], 9)}
    ${ic(M(20), M(39), M(4), M(4))}${ic(M(23), M(48), M(4.4), M(3.6), ['GD25Q16'], 7)}
    <circle cx="${M(61.4)}" cy="${M(38.5)}" r="${M(1.6)}" fill="#d9b35a"/><circle cx="${M(61.4)}" cy="${M(38.5)}" r="${M(0.9)}" fill="#0d2610"/>
    <rect x="${M(56)}" y="${M(28)}" width="${M(3.2)}" height="${M(2.5)}" rx="2" fill="#c9cdd3" stroke="#7b8088"/>${text(M(57.6), M(27), '25MHz', { size: 9, weight: 'normal' })}
    ${text(M(79.6), M(26.4), 'V7.0', { size: 15, weight: 'normal' })}
    <rect x="${M(D2[0]) - 6}" y="${M(D2[1]) - 4}" width="12" height="8" rx="1" fill="#e7ece6" stroke="#8a8a8a"/>
    ${text(M(28), M(54.5), 'Colorlight i5', { size: 16, weight: 'normal' })}`;
}

// the breadboard alone (no module on the headers), as emulator-pmods.js draws it
const breadboard = () => `<g data-module="io"><rect x="8" y="${H + 10}" width="${W - 16}" height="${ROOM - 18}" rx="6" fill="#ebe6d6" stroke="#b7ae94" stroke-width="2"/></g>`;
/** The LEDs' block on the breadboard: its outline, its name and its Pmod, LD7..LD0 each named with its pin. */
function ledBlock(board) {
  const pins = board.resources.find((r) => r.name === 'led')?.pins ?? [], y0 = H + 10, x0 = LED_X(7) - LED_PITCH / 2 - 14;
  return `<g data-module="leds"><rect x="${x0}" y="${y0 + 10}" width="${W - 26 - x0}" height="${ROOM - 38}" rx="4" fill="none" stroke="#b7ae94" stroke-dasharray="4 3"/>
    ${text(x0 + 8, y0 + 26, 'LEDS (P5)', { size: 8, anchor: 'start', fill: '#55503f' })}
    ${pins.map((p, k) => text(LED_X(k), y0 + 140, p, { size: 8, weight: 'normal', fill: '#55503f' })).join('')}</g>`;
}

/** Its own parts' places, on the board (emulator-basys2.js basys2Places's form): the power switch, the module's LED D2
 *  (led_n, active low; the circuit's Colorlight i5's too, #6899). */
export function colorlightI5BoardPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright by the USB-C, its LED under it
  at('power', M(POWER[0]), M(POWER[1]) - 18, { cls: ['emu-power-v', 'ci5-power'] });
  at('led', M(D2[0]), M(D2[1]) - 4, { k: 0, num: board ? ledNumbers(board).led_n : undefined, res: 'led_n', part: 'led_n0', cls: 'emu-led b2-led ci5-led', w: 10, h: 8 });   // (its LED's number led_n's, on the bench too, #8450)
  return out;
}

/** Its parts' places: its own (colorlightI5BoardPlaces), D2 named with its pin, its port; LD7..LD0 on the breadboard. */
export function colorlightI5Places(board) {
  const out = colorlightI5BoardPlaces(board), at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  const pins = board.resources.find((r) => r.name === 'led_n')?.pins ?? [];
  at('silk', M(D2[0]), M(D2[1]) + 8, { text: `D2(${pins[0] ?? ''})` });
  at('port', M(D2[0]), M(D2[1]) + 22, { res: 'led_n', k: 0 });
  // LD7..LD0 on the breadboard (led, on P5), each named, its port under it
  for (let i = 0; i < 8; i++) {
    const k = 7 - i;
    at('led', LED_X(k), H + 72, { k, cls: 'emu-led emu-pmod-led', w: 14, h: 18 });
    at('silk', LED_X(k), H + 98, { text: `LD${k}` });
    at('port', LED_X(k), H + 109, { res: 'led', k });
  }
  return out;
}
// its parts' look: the small SMD LED; the upright power switch, its LED under it; the modules' parts
colorlightI5Layout.css = `${POWER_V_CSS}${PMOD_CSS}
.ci5-power .emu-power-led { left: 3px; top: 40px; }
.ci5-led { width: 10px; height: 7px; }
.ci5-silk { font-size: 9px; }
.ci5-port { font-size: 9px; }
`;
