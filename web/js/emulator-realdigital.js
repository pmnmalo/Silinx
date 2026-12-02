// Silinx - Board Emulator: what RealDigital's Boolean Board and Urbana (#6643) draw alike, after the boards' photos: their
// black PCB, their silkscreen's names black on white boxes, the slide switches' black housings, the two 4-digit displays
// DISP1 (D0: the examples' seg / dp / an) and DISP2 (D1: seg_d1 / dp_d1 / an_d1, its digits the emulator's 4..7), the RGB
// LEDs RGB0 and RGB1, the row of LD15..LD0 over SW15..SW0. emulator-boolean.js and emulator-urbana.js place them.
import { ledNumbers } from '/core/emulate.js';
import { svgText as text } from './emulator-pcb.js';

const RD_PCB = '#0d0d0d', RD_INK = '#111';
// the board: black, rounded (its gradient's id made the drawing's own by svgEl, emulator-pcb.js scopeIds)
export const rdBoard = (W, H) => `<defs><linearGradient id="rdpcb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${RD_PCB}"/><stop offset="1" stop-color="#161616"/></linearGradient></defs>`
  + `<rect x="3" y="3" width="${W - 6}" height="${H - 6}" rx="14" fill="url(#rdpcb) ${RD_PCB}" stroke="#2a2a2a" stroke-width="3"/>`;
const pinsOf = (board, res) => board.resources.find((r) => r.name === res)?.pins ?? [];
const has = (board, res) => board.resources.some((r) => r.name === res);
// a name of the silkscreen: black on a white box, as the boards'
export const rdTag = (x, y, t, size = 8) => `<rect x="${x - t.length * size * 0.36 - 4}" y="${y - size - 1}" width="${t.length * size * 0.72 + 8}" height="${size + 5}" fill="#f2f2f2"/>`
  + text(x, y + 1, t, { size, fill: RD_INK });
// a tact button (its square body pale, its round cap black)
export const rdTact = (x, y, s = 30) => `<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="2" fill="#cfd1d4" stroke="#7c8087"/><circle cx="${x}" cy="${y}" r="${s / 4}" fill="#1a1a1a"/>`;
// a micro-USB (or a USB-C: wide) receptacle on the top edge, its centre x
export const rdUsb = (x, w = 34) => `<rect x="${x - w / 2}" y="0" width="${w}" height="26" rx="3" fill="#c3c7cd" stroke="#6b7079"/><rect x="${x - w / 2 + 6}" y="0" width="${w - 12}" height="10" rx="2" fill="#55595f"/>`;
// a slide switch's black housing (its lever the emulator's), w x h about its centre
const housing = (x, y, w, h) => `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="2" fill="#1c1c1c" stroke="#555"/>`;
// a 2 x n header of gold pins (a Pmod+ or a servo header), from its first pin's (x, y), 0.1 inch (pitch) apart, down
export const rdPins = (x, y, n, pitch, cols = 2) => Array.from({ length: n * cols }, (_, i) => `<circle cx="${x + (i % cols) * pitch}" cy="${y + Math.floor(i / cols) * pitch}" r="${pitch / 4}" fill="#c9a94a"/>`).join('');
// the Spartan-7 (its package, the caps around it as on the board), its centre (x, y), s wide
export const rdFpga = (board, x, y, s) => {
  const part = (board.device?.part || 'XC7S50').toUpperCase(), d = s * 0.78;
  const pads = [[-d, -d], [d, -d], [-d, d], [d, d], [0, -d * 1.05], [d * 1.05, 0]].map(([dx, dy]) => `<rect x="${x + dx - 9}" y="${y + dy - 9}" width="18" height="18" rx="2" fill="#e9dcc0" stroke="#8a7a58"/>`).join('');
  return `${pads}<rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="3" fill="#2a2a2a" stroke="#4a4a4a"/>`
    + text(x, y - 4, 'SPARTAN-7', { size: 9, fill: '#d6d6d6' }) + text(x, y + 10, part, { size: 8, fill: '#a9a9a9', weight: 'normal' });
};

/** The two displays' art: their black windows, DISP1 and DISP2 in their top-left corners; dx: the digits' centres (DISP1's AN3..AN0, then
 *  DISP2's), y their centre, w x h a digit's size. */
export function rdDisplaysArt(dx, y, w, h) {
  const box = (a, b, name) => `<rect x="${a - w * 0.75}" y="${y - h * 0.7}" width="${b - a + w * 1.5}" height="${h * 1.4}" rx="2" fill="#050505" stroke="#3a3a3a"/>`
    + text(a - w * 0.7, y - h * 0.7 + 9, name, { size: 6, anchor: 'start', fill: '#bdbdbd', weight: 'normal' });
  return box(dx[0], dx[3], 'DISP1') + box(dx[4], dx[7], 'DISP2');
}

/** The rows' art: SW15..SW0's housings at sx(i) (i 0: SW15), y sy, w x h each. */
export const rdSwitchesArt = (sx, sy, w, h) => Array.from({ length: 16 }, (_, i) => housing(sx(i), sy, w, h)).join('');

/** The places of LD15..LD0 (at lx(i), ly) over SW15..SW0 (at sx(i), sy; sw: w x h, cls the board's class of their size),
 *  their names with their FPGA pins. */
export function rdRowPlaces(board, at, { lx, ly, sx, sy, sw }) {
  for (let i = 0; i < 16; i++) {
    const k = 15 - i;
    at('silk', lx(i), ly - 22, { text: `LD${k}(${pinsOf(board, 'led')[k] ?? ''})` });
    at('led', lx(i), ly - 5, { k, cls: 'emu-led b2-led rd-led', w: 10, h: 12 });
    at('port', lx(i), ly + 10, { res: 'led', k });
    at('sw', sx(i), sy - sw.h / 2 + 4, { k, cls: `emu-sw bs2-sw ${sw.cls}`, w: sw.w - 8, h: sw.h - 8 });
    at('silk', sx(i), sy + sw.h / 2 + 8, { text: `SW${k}(${pinsOf(board, 'sw')[k] ?? ''})` });
    at('port', sx(i), sy + sw.h / 2 + 19, { res: 'sw', k });
  }
}

/** The places of the 8 digits (dx: DISP1's AN3..AN0, then DISP2's; w x h each), each named with its anode's pin over it. */
export function rdDigitPlaces(board, at, dx, y, w, h) {
  for (let i = 0; i < 8; i++) {
    const second = i >= 4, k = 3 - (i % 4), res = second ? 'an_d1' : 'an';
    if (!has(board, res)) continue;
    at('digit', dx[i], y - h / 2, { k: second ? 4 + k : k, w, h, ...(second && { part: `an_d1_${k}` }) });
    at('silk', dx[i], y - h * 0.7 - 24, { text: `AN${k}(${pinsOf(board, res)[k] ?? ''})` });
    at('port', dx[i], y - h * 0.7 - 13, { res, k });
  }
}

/** The places of the buttons ([k, x, y], s wide), each named with its pin over it. */
export function rdButtonPlaces(board, at, buttons, s) {
  for (const [k, x, y] of buttons) {
    at('silk', x, y - s / 2 - 22, { text: `BTN${k}(${pinsOf(board, 'btn')[k] ?? ''})` });
    at('port', x, y - s / 2 - 11, { res: 'btn', k });
    at('btn', x, y - s / 2 + 2, { k, cls: 'emu-btn nx2-btn', w: s - 4, h: s - 4, look: 'grey' });
  }
}

/** RGB0 and RGB1 ([res, name, x, y]): their package (art), then their three LEDs (the emulator's, numbered after LD0..LD15). */
export const rdRgbArt = (rgbs) => rgbs.map(([, name, x, y]) => `<rect x="${x - 10}" y="${y - 10}" width="20" height="20" rx="2" fill="#f6f6f2" stroke="#9a9a96"/>${rdTag(x, y - 16, name, 7)}`).join('');
export function rdRgbPut(board, rgbs, { mkLed, put }) {
  const n = ledNumbers(board);
  for (const [res, name, x, y] of rgbs) {
    if (!has(board, res)) continue;
    ['red', 'green', 'blue'].forEach((c, i) => {
      const l = mkLed(n[res] + i, 'emu-led rd-rgb');
      l.dataset.colour = c;
      put(l, x - 6 + i * 6, y - 3).dataset.part = `${name.toLowerCase()}_${c}`;
    });
  }
}

// their parts' look: the white silkscreen boxes' black names, the slide switches in their housings, the RGB LEDs' three LEDs
export const RD_CSS = `
.rd-silk { color: #f2f2f2; font-size: 8px; }
.emu-port.rd-port { color: #e0b64a; }
.emu-port.rd-port.nc { color: #8a96c8; }
.emu-led.rd-led { width: 10px; height: 12px; }
.emu-led.rd-rgb { width: 5px; height: 5px; border-width: 0; }
`;
