// Silinx - the boards' drawing helpers (#405, #2478: out of emulator.js as they were): the PCB in SVG, its connectors and
// chips, an RGB LED's places (the frame the Board Emulator's layouts placed the parts on: gone with #8540).
import { esc } from './dom.js';
import { pmodPlace } from '/core/circuit-boards.js';
import { trustedHtml } from '../../core/trusted-types.js';

const SVG = (tag, attrs = {}) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
};

// each drawn board its own ids (#2838): the Board Emulator and I/O Pin Planning's Board view draw the same board at once,
// and a url(#id) the document has twice resolves to the first, maybe in a hidden tab, its fill then lost. The ids the
// drawing defines get the drawing's number, in their definitions and in every reference to them (url(#…), href="#…").
export function scopeIds(body, n) {
  const ids = new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
  return ids.size ? body.replace(/(\sid="|url\(#|href="#)([^")]+)/g, (m, pre, id) => (ids.has(id) ? `${pre}${id}-${n}` : m)) : body;
}
let drawn = 0;
/** No context menu over the emulated board: on a tablet a long press is one, and it released a push button held down
 *  (#1985). (Here, so that this module imports no emulator: the circuit's boards, #5366.) */

/** A board's drawing, an <svg> w x hgt of its own ids: the emulators' and the circuit editor's boards' (#5366). */
export function svgEl(w, hgt, body) {
  const s = SVG('svg', { width: w, height: hgt, viewBox: `0 0 ${w} ${hgt}`, class: 'emu-pcb-art' });
  s.innerHTML = trustedHtml(scopeIds(body, `b${++drawn}`));
  return s;
}

export const holes4 = (W, H) => mountingHoles([[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]], 5, 9);
/** Mounting holes at `at` ([[x, y]]): each a hole of radius `r` in a gold ring of radius `ring` (#6275: where its board's
 *  reference drawing has them, #5636). */
export const mountingHoles = (at, r, ring) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${ring}" fill="#d8c67e" class="emu-hole"/><circle cx="${x}" cy="${y}" r="${r}" fill="#1b1b1b"/>`).join('');

/** An RGB LED's red, green and blue LEDs as places (#8363: drawn from the board's places, on the bench as everywhere): `n`
 *  the board's LED numbers (core/emulate.js ledNumbers: its three numbered after the LEDs before it), `res` its resource
 *  (none when the board lacks it), `name` its silkscreen's (each LED's part `<name>_red`…), the red's centre x0, the
 *  others dx apart, their top y, each `size` square, its look `cls`. */
export const rgbPlaces = (n, res, name, x0, y, dx, size, cls) => (res in n ? ['red', 'green', 'blue'].map((c, i) =>
  ({ kind: 'led', x: x0 + i * dx, y, res, k: i, num: n[res] + i, colour: c, part: `${name}_${c}`, cls, w: size, h: size })) : []);

// a place of the circuit's grid on a board's drawing (#6602: its BOARD_ART, core/circuit-boards.js; dx, dy from its pin 1)
export const gridXY = (a, dx, dy) => [a.pin1[0] + dx * a.pitch, a.pin1[1] + dy * a.pitch];
// a Pmod's 12 pads where the circuit's part has its pins (core/circuit-boards.js pmodPlace), each 8 x 8 (a 6-pin
// header's 6: rows 1, #6610)
export const pmodPads = (a, at, rows = 2) => Array.from({ length: 6 * rows }, (_, i) => {
  const [x, y] = gridXY(a, ...pmodPlace(at, Math.floor(i / 6), i % 6));
  return `<rect x="${x - 4}" y="${y - 4}" width="8" height="8" fill="#c9a94a"/>`;
}).join('');

// text on the board (its silkscreen, a chip's marking), upright or turned a quarter left
export const svgText = (x, y, t, { size = 9, anchor = 'middle', weight = 'bold', fill = '#eef3ec', rotate = false, family = 'Arial' } = {}) =>
  `<text x="${x}" y="${y}" fill="${fill}" font-size="${size}" text-anchor="${esc(anchor)}" font-family="${esc(family)}" font-weight="${esc(weight)}"${rotate ? ` transform="rotate(-90 ${x} ${y})"` : ''}>${esc(t)}</text>`;
// a chip seen from above, its marking in lines
export const ic = (x, y, w, hgt, lines = [], size = 8) => `<rect x="${x}" y="${y}" width="${w}" height="${hgt}" rx="2" fill="#141414" stroke="#2c2c2c"/>`
  + lines.map((t, i) => svgText(x + w / 2, y + hgt / 2 + (i - (lines.length - 1) / 2) * (size + 3) + 3, t, { size, fill: i ? '#a9a9a9' : '#d6d6d6', weight: i ? 'normal' : 'bold' })).join('');
