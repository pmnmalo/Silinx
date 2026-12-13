// Silinx - Board Emulator: the drawing helpers of the boards (#405, #2478: out of emulator.js as they were): the PCB
// in SVG, its connectors and chips, the frame the layouts place the parts on, and the note under the board.
import { esc } from './dom.js';
import { pmodPlace } from '/core/circuit-boards.js';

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
 *  (#1985). (Here, not in emulator-board.js, so that this module imports no emulator: the circuit's boards, #5366.) */
export const noMenu = (el) => el.addEventListener('contextmenu', (e) => e.preventDefault());

/** A board's drawing, an <svg> w x hgt of its own ids: the emulators' and the circuit editor's boards' (#5366). */
export function svgEl(w, hgt, body) {
  const s = SVG('svg', { width: w, height: hgt, viewBox: `0 0 ${w} ${hgt}`, class: 'emu-pcb-art' });
  s.innerHTML = scopeIds(body, `b${++drawn}`);
  return s;
}

export const holes4 = (W, H) => mountingHoles([[22, 22], [W - 22, 22], [22, H - 22], [W - 22, H - 22]], 5, 9);
/** Mounting holes at `at` ([[x, y]]): each a hole of radius `r` in a gold ring of radius `ring` (#6275: where its board's
 *  reference drawing has them, #5636). */
export const mountingHoles = (at, r, ring) => at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${ring}" fill="#d8c67e" class="emu-hole"/><circle cx="${x}" cy="${y}" r="${r}" fill="#1b1b1b"/>`).join('');

// "<board> — <design> · <clock note>": the names are data (not translated), the note is UI text
const boardNote = (h, board, title, clockNote) => h('div', { class: 'emu-board-note' },
  h('span', { 'data-no-i18n': true }, `${board.name}${title ? ` — ${title}` : ''}`), ' · ', h('span', {}, clockNote));

export function boardFrame({ h, W, H, art, board, title, clockNote }) {
  const pcb = h('div', { class: 'emu-pcb', style: { width: `${W}px`, height: `${H}px` } });
  pcb.append(svgEl(W, H, art));
  const put = (el, x, y, cls = '') => { const w = h('div', { class: `emu-at ${cls}`, style: { left: `${x}px`, top: `${y}px` } }, el); pcb.append(w); return w; };
  const wrap = h('div', { class: 'emu-board-wrap' }, pcb, boardNote(h, board, title, clockNote));
  noMenu(wrap);
  return { pcb, put, wrap };
}

/** A board's parts put on it at their places (emulator-basys2.js basys2Places): its LEDs, switches, buttons, digits and
 *  power switch (the emulator's widgets), its silkscreen, the design's ports (portCls a class of their labels, #6602); a
 *  button's or a switch's `res` its resource when not `btn` or `sw` (the Nexys A7's CPU RESET, the Elbert V2's DIP
 *  switch, #6610); a place's `wrap` a class of the widget's wrapper; an LED's `num` its number when not k and `colour`,
 *  a widget's `part` its name when not its resource's and k (the boards' own LEDs and buttons of led_n, btn_n, #6617; a
 *  digit of a hexN resource, #6762), a digit's w, h its size when not 36 x 54. */
/** An RGB LED's red, green and blue LEDs as places (#8363: drawn from the board's places, on the bench as everywhere): `n`
 *  the board's LED numbers (core/emulate.js ledNumbers: its three numbered after the LEDs before it), `res` its resource
 *  (none when the board lacks it), `name` its silkscreen's (each LED's part `<name>_red`…), the red's centre x0, the
 *  others dx apart, their top y, each `size` square, its look `cls`. */
export const rgbPlaces = (n, res, name, x0, y, dx, size, cls) => (res in n ? ['red', 'green', 'blue'].map((c, i) =>
  ({ kind: 'led', x: x0 + i * dx, y, res, k: i, num: n[res] + i, colour: c, part: `${name}_${c}`, cls, w: size, h: size })) : []);

export function putPlaces(places, { h, put, silk, portCls = '', mkDigit, mkLed, mkSwitch, mkButton, mkPower, portLabel, bitFor }) {
  const part = (w, name) => { w.dataset.part = name; return w; };
  for (const q of places) {
    const at = (el) => put(el, q.x, q.y, ...(q.wrap ? [q.wrap] : []));
    if (q.kind === 'silk') at(h('span', { class: silk }, q.text));
    else if (q.kind === 'port') at(h('span', { class: `emu-port${portCls ? ` ${portCls}` : ''}${bitFor(q.res, q.k) ? '' : ' nc'}` }, portLabel(q.res, q.k)));
    else if (q.kind === 'power') part(at(mkPower()), 'power').firstChild.classList.add(...q.cls);
    else if (q.kind === 'led') {
      const l = mkLed(q.num ?? q.k, q.cls);
      if (q.colour) l.dataset.colour = q.colour;
      part(at(l), q.part ?? `led${q.k}`);
    }
    else if (q.kind === 'sw') part(at(mkSwitch(q.k, q.cls, ...(q.res ? [q.res] : []))), q.part ?? `${q.res ?? 'sw'}${q.k}`);
    else if (q.kind === 'digit') {
      const d = mkDigit(q.k);
      if (q.w) { d.setAttribute('width', q.w); d.setAttribute('height', q.h); }
      part(at(d), q.part ?? `an${q.k}`);
    }
    else if (q.kind === 'btn') part(at(mkButton(q.k, q.cls, ...(q.res ? [q.res] : []))), q.part ?? q.res ?? `btn${q.k}`);
  }
}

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
// the upright power switch (ON up), for the boards that have one; its LED placed by the board's own style
export const POWER_V_CSS = `
.emu-power-v { flex-direction: column; gap: 0; position: relative; }
.emu-power-v .emu-power-sw { width: 16px; height: 36px; }
.emu-power-v .emu-power-sw::after { left: 1px; right: 1px; width: auto; top: auto; bottom: 2px; height: 15px; transition: bottom .08s; }
.emu-power-v.on .emu-power-sw::after { left: 1px; bottom: 17px; }
.emu-power-v .emu-power-led { position: absolute; }
`;
