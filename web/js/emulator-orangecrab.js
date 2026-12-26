// Silinx - Board Emulator: the OrangeCrab r0.2 drawn as the real board (#6639, #5636). Our own drawing, after its PCB (its
// repository's KiCad file, hardware/orangecrab_r0.2/OrangeCrab.kicad_pcb: each part where it is, at 18 pixels a millimetre;
// the board 50.8 x 22.86 mm, 914 x 411) and its photo, with its silkscreen's names: a Feather board, its micro-USB on the
// left end, the Feather header J1 (12 pins) along its top edge and J2 (16 pins) along its bottom one. Over and under it, the
// breadboards on its headers that the board's data puts the examples' switches, buttons, LEDs and display (or VGA) on.
import { esc } from './dom.js';
import { ledNumbers } from '/core/emulate.js';
import { ORANGECRAB_J1, ORANGECRAB_J2 } from '/core/boards-ulx3s.js';
import { svgText as text, ic } from './emulator-pcb.js';

const MM = 18, BX = 64, W = BX + 50.8 * MM + 22, BH = 22.86 * MM + 2;
const T = 176, BB = 270, H = T + BH + BB;                   // the board T down, J1's breadboard over it, J2's under it
const X = (mm) => BX + (mm - 134.51) * MM, Y = (mm) => (mm - 91.52) * MM + 1;   // (the PCB's millimetres, its top left corner)
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
// the headers' pins: J1's from x 151.02 mm, J2's from 140.86 mm, 2.54 mm apart, pin 1 at the USB end (its square pad)
const J1_X = (j) => X(151.02 + j * 2.54), J2_X = (j) => X(140.86 + j * 2.54), J1_Y = Y(92.79), J2_Y = Y(113.11);
/** Where an FPGA pin is on the headers: { top: J1's, x }, or null. */
const headerOf = (pin) => {
  const j1 = ORANGECRAB_J1.findIndex(([, p]) => p === pin), j2 = ORANGECRAB_J2.findIndex(([, p]) => p === pin);
  return j1 >= 0 ? { top: true, x: J1_X(j1) } : j2 >= 0 ? { top: false, x: J2_X(j2) } : null;
};
// its own parts (their centres, on the board): the RGB LED D1 by the top left hole, the button btn0 (SW1) at the right end
const D1 = [X(136.25), Y(97.67)], SW1 = [X(181.9), Y(106.45)];
const POWER = [26, 186];
// the breadboards' rows: J1's switches and buttons, each over its pin; J2's LEDs and buttons, each under its pin; the 4-digit
// display (its segments on J2, its anodes on J1, wired across) or the VGA connector, under J2's analog pins
const TOP_Y = 70, BOT_Y = T + BH + 60, DIG_X = (i) => X(146.5) + i * 56, DIG_Y = T + BH + 170;

const PCB = '#b4611f', EDGE = '#6e360c', SILK = '#f6efe2', GOLD = '#e2b95c', METAL = '#c7cbd1';
const tag = (x, y, t, more = {}) => text(x, y, t, { size: 11, fill: SILK, ...more });
// a header's row of pads: pin 1's square
const pads = (n, x0, y) => Array.from({ length: n }, (_, j) => (j ? `<circle cx="${X(x0 + j * 2.54)}" cy="${y}" r="15" fill="${GOLD}"/>`
  : `<rect x="${X(x0) - 15}" y="${y - 15}" width="30" height="30" rx="5" fill="${GOLD}"/>`) + `<circle cx="${X(x0 + j * 2.54)}" cy="${y}" r="8" fill="#1a1208"/>`).join('');
// a part's rectangle by its centre and size in millimetres
const box = (cx, cy, w, hgt, fill, { rx = 0, stroke = 'none' } = {}) => `<rect x="${X(cx - w / 2)}" y="${Y(cy - hgt / 2)}" width="${w * MM}" height="${hgt * MM}" rx="${rx}" stroke="${esc(stroke)}" fill="${esc(fill)}"/>`;
const chipAt = (cx, cy, w, hgt, lines, size) => ic(X(cx - w / 2), Y(cy - hgt / 2), w * MM, hgt * MM, lines, size);
// small resistors and capacitors, lying (h) or upright (v)
const smd = (list) => list.map(([cx, cy, o]) => (o === 'h' ? box(cx, cy, 1, 0.5, '#2a1a0c') + box(cx, cy, 0.5, 0.5, '#8a6a4a') : box(cx, cy, 0.5, 1, '#2a1a0c') + box(cx, cy, 0.5, 0.5, '#8a6a4a'))).join('');

/** Its drawing alone: the PCB, its parts and silkscreen (the board's own coordinates, its top left corner at 0, 0), its
 *  breadboards not drawn (the circuit editor's OrangeCrab too, web/js/circuit-draw-board.js, #6893: its headers' pins where
 *  the circuit's part has them). */
export function orangecrabArt() {
  const holes = [[137.05, 94.06], [137.05, 111.84], [182.77, 94.06], [182.77, 111.84]];
  return `
    <defs><linearGradient id="ocbpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${PCB}"/><stop offset="1" stop-color="#9c5219"/></linearGradient></defs>
    <rect x="${X(134.51)}" y="1" width="${50.8 * MM}" height="${22.86 * MM}" rx="${2.54 * MM}" fill="url(#ocbpcb) ${PCB}" stroke="${EDGE}" stroke-width="2"/>
    ${holes.map(([x, y]) => `<circle cx="${X(x)}" cy="${Y(y)}" r="${1.9 * MM}" fill="${GOLD}"/><circle cx="${X(x)}" cy="${Y(y)}" r="${1.1 * MM}" fill="#f4f1ea"/>`).join('')}
    ${pads(12, 151.02, J1_Y)}${pads(16, 140.86, J2_Y)}
    ${ORANGECRAB_J1.map(([s], j) => tag(J1_X(j), J1_Y + 34, s)).join('')}${ORANGECRAB_J2.map(([s], j) => tag(J2_X(j), J2_Y - 22, s)).join('')}
    <rect x="${X(133.6)}" y="${Y(99.2)}" width="${6 * MM}" height="${7.5 * MM}" rx="4" fill="${METAL}" stroke="#6b7079" stroke-width="2"/>
    <rect x="${X(134.2)}" y="${Y(100.6)}" width="${3.4 * MM}" height="${4.7 * MM}" rx="3" fill="#9aa0a8"/>${tag(X(141.2), Y(108.9), 'CHG', { anchor: 'start', size: 13 })}
    ${box(140.3, 95.2, 1.2, 3.2, '#d7dade', { rx: 2 })}${box(146.5, 95.2, 1.2, 3.2, '#d7dade', { rx: 2 })}${box(143.5, 101.8, 1, 3.2, '#d7dade', { rx: 2 })}${box(145.3, 101.8, 1, 3.2, '#d7dade', { rx: 2 })}
    ${tag(X(145.4), Y(102.6), '+', { size: 14 })}
    ${chipAt(143.15, 104.4, 3, 3, [], 7)}${chipAt(152.55, 97.65, 1.9, 2.4, [], 6)}${chipAt(150, 110, 1.9, 2.4, [], 6)}${chipAt(143.4, 110.1, 1.9, 2.4, [], 6)}
    ${chipAt(181.05, 98.9, 2, 2, [], 6)}
    ${box(152.85, 95.45, 2, 1.25, '#3a3d42')}${box(150.78, 107.8, 2, 1.25, '#3a3d42')}${box(143.7, 107.9, 2, 1.25, '#3a3d42')}
    ${box(151.4, 103.3, 3.4, 6.4, '#141414', { rx: 2 })}${Array.from({ length: 10 }, (_, i) => box(150.8 + (i % 2) * 1.27, 100.75 + Math.floor(i / 2) * 1.27, 0.5, 0.5, GOLD)).join('')}
    ${chipAt(160.4, 100.9, 10, 10, ['LATTICE', 'LFE5U-25F', '8MG285C'], 13)}
    ${box(167.38, 102.78, 2, 2.5, '#d9dcdf', { rx: 2, stroke: '#8a8f96' })}
    ${chipAt(174.05, 102.4, 9, 13, ['MICRON', 'D9SFT'], 14)}
    ${chipAt(159.38, 108.65, 6, 5, ['winbond', '25Q128JV'], 11)}
    ${box(181.9, 106.45, 3.2, 4.2, '#b9bec6', { rx: 3, stroke: '#6b7079' })}<circle cx="${SW1[0]}" cy="${SW1[1]}" r="${1.1 * MM}" fill="#202020"/>
    ${tag(X(184.4), Y(106.4), 'btn0', { size: 12, rotate: true })}
    ${box(136.25, 97.67, 1.1, 1.1, '#f2f2f2', { stroke: '#9a9a9a' })}${box(136.31, 108.32, 1.1, 1.1, '#e7ece6', { stroke: '#8a8a8a' })}
    <g transform="translate(${X(164.6)} ${Y(106.6)})"><circle r="16" fill="none" stroke="${SILK}" stroke-width="5" stroke-dasharray="6 4"/><circle r="6" fill="${SILK}"/></g>
    ${tag(X(165.4), Y(109.8), 'GsD', { size: 18 })}
    ${smd([[148.5, 99.5, 'h'], [148.5, 101, 'h'], [148.5, 102.5, 'h'], [154.5, 106.2, 'v'], [155.6, 106.2, 'v'], [165.5, 96.2, 'h'], [165.5, 97.6, 'h'],
      [168, 106.4, 'h'], [168, 107.8, 'h'], [179.5, 104, 'v'], [180.6, 101.3, 'h'], [139.5, 104, 'v'], [140.6, 104, 'v'], [139.5, 98.6, 'h']])}`;
}

/** Its own parts' places, on the board (y from its top): the power switch, the RGB LED D1's red, green and blue (rgb_n,
 *  active low: numbered after the LEDs), the button btn0 (btn_n, active low; x its middle, #6893). */
export function orangecrabBoardPlaces(board) {
  const out = [], at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  // the emulator's power switch (the board has none), upright left of the USB, its LED right of it
  at('power', POWER[0], POWER[1] - 18, { cls: ['emu-power-v', 'ocb-power'] });
  const n = ledNumbers(board);
  ['red', 'green', 'blue'].forEach((colour, k) => at('led', D1[0] - 8 + k * 8, D1[1] - 4, { k, num: (n.rgb_n ?? 0) + k, colour, part: `rgb_n${k}`, cls: 'emu-led ocb-rgb', w: 6, h: 8 }));
  at('btn', SW1[0], SW1[1] - 13, { k: 0, res: 'btn_n', part: 'btn_n0', cls: 'emu-btn ocb-usrbtn', w: 26, h: 26, look: 'dark' });
  return out;
}

/** Its parts' places (y from the board's top; the breadboards' above it negative): its own (orangecrabBoardPlaces), the
 *  button's port; the breadboards' switches, buttons and LEDs over J1's pins and under J2's, each named, its port by it;
 *  the 4-digit display (AN3 leftmost). */
export function orangecrabPlaces(board) {
  const out = orangecrabBoardPlaces(board), at = (kind, x, y, more = {}) => out.push({ kind, x, y, ...more });
  at('port', SW1[0] - 44, SW1[1] + 30, { res: 'btn_n', k: 0 });
  // the switches, buttons and LEDs on the headers: over J1's pins, under J2's
  const cls = { sw: 'emu-sw icb-sw ocb-sw', btn: 'emu-btn ocb-btn', led: 'emu-led b2-led ocb-bbled' }, name = { sw: 'SW', btn: 'BTN', led: 'LD' };
  for (const res of ['sw', 'btn', 'led']) {
    const from = board.resources.find((r) => r.name === res)?.at ?? 0;   // (LD3 the first after the RGB LED's, #10934)
    pinsOf(board, res).forEach((p, k) => {
      const hd = headerOf(p);
      if (!hd) return;
      const y = (hd.top ? TOP_Y : BOT_Y) - T;
      at(res, hd.x, y - (res === 'sw' ? 24 : 12), { k, cls: cls[res] });
      at('silk', hd.x, hd.top ? y - 42 : y + 24, { text: `${name[res]}${from + k}`, wrap: 'ocb-dark' });
      at('port', hd.x, hd.top ? y + 26 : y + 36, { res, k, wrap: 'ocb-vport' });
    });
  }
  if (pinsOf(board, 'an').length) {
    for (let i = 0; i < 4; i++) {
      const k = 3 - i, x = DIG_X(i);
      at('digit', x, DIG_Y - T - 27, { k });
      at('silk', x, DIG_Y - T + 36, { text: `AN${k}`, wrap: 'ocb-dark' });
      at('port', x, DIG_Y - T + 48, { res: 'an', k });
    }
  }
  return out;
}

/** J1's breadboard over the board: the switches and buttons on J1, each over its pin, wired to it. */

/** J2's breadboard under the board: the LEDs and buttons on J2, each under its pin; the 4-digit display (its segments on J2,
 *  its anodes on J1, wired across the board), or a VGA connector (its colours, HSYNC and VSYNC on J2). */
