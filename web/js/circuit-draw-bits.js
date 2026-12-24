// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// A part package's interactive bits drawn on its body (#6394, phase 3; core/part-bits.js): each at its place (in steps
// of the grid from pin 1), as the library's parts are drawn and with their looks (web/css/circuit-editor.css): an LED
// lit or not in its colour, a display's segments, a switch's lever (a click while trying it: data-input switch, or dip
// and its lever for one of several), a button's cap (held while the mouse is down), a text display's text for its pins'
// levels (#6503: its first text while not trying it; shown as text), a serial display's lines (#6504: what it received while
// trying it, as text; empty while not). Drawn unturned: the part's group turns them with it.
import { sv } from './dom.js';
import { lampLook } from './circuit-draw-parts.js';
import { bitText } from '/core/part-text.js';

const P = 20;
const px = (v) => v * P;
// (a display's segments a to g: their ends in a cell of 0.8 × 1.4 steps, from its top left)
const SEG = [[[0.1, 0], [0.7, 0]], [[0.8, 0.05], [0.8, 0.65]], [[0.8, 0.75], [0.8, 1.35]], [[0.1, 1.4], [0.7, 1.4]], [[0, 0.75], [0, 1.35]], [[0, 0.05], [0, 0.65]], [[0.1, 0.7], [0.7, 0.7]]];

/**
 * A part package's bits drawn into g: `d` its description (d.pkgBits), `p` the part (its place), `lamps` its lamps'
 * states (one, or a list: 'on', 'off', 'x'; none while not trying it), `glow` how bright each is (lampLook), `ins` its inputs' levels (one, or a list), `serial`
 * its serial displays' states by name (sim.serials()'s: { lines }; none while not trying it).
 */
export function drawPkgBits(g, p, d, { lamps = null, glow = null, ins = null, level = null, serial = null, sensed = null } = {}) {
  const ls = lamps == null ? [] : Array.isArray(lamps) ? lamps : [lamps];
  const is = ins == null ? [] : Array.isArray(ins) ? ins : [ins];
  const gs = glow == null ? [] : Array.isArray(glow) ? glow : [glow], state = (i) => lampLook(ls[i], gs[i]).cls;
  const many = (d.inputs?.length ?? 0) > 1;
  let lamp = 0, input = 0, pot = 0;
  for (const b of d.pkgBits) {
    const x = px(p.x + b.at[0]), y = px(p.y + b.at[1]);
    if (b.kind === 'led') g.append(sv('circle', { cx: x, cy: y, r: P * 0.3, class: `circ-led circ-led-${b.color}${state(lamp++)}`, 'data-bit': b.name }));
    else if (b.kind === 'seg7') {
      const cell = sv('g', { class: 'circ-pkg-seg7', 'data-bit': b.name });
      cell.append(sv('rect', { x: x - P * 0.2, y: y - P * 0.2, width: P * 1.3, height: P * 1.8, rx: 2, class: 'circ-seg-body' }));
      SEG.forEach(([[x1, y1], [x2, y2]], i) => cell.append(sv('line', { x1: x + px(x1), y1: y + px(y1), x2: x + px(x2), y2: y + px(y2), 'stroke-width': 3, 'stroke-linecap': 'round', stroke: 'currentColor', class: `circ-seg circ-led-red${state(lamp + i)}`, 'data-seg': 'abcdefg'[i] })));
      lamp += 7;
      if (b.dp) cell.append(sv('circle', { cx: x + P * 0.95, cy: y + P * 1.4, r: 2, class: `circ-seg circ-led-red${state(lamp++)}`, 'data-seg': 'dp' }));
      g.append(cell);
    } else if (b.kind === 'text') {
      const text = level ? bitText(b, (name) => level(d.pins.find((q) => q.name === name).n)) : Object.values(b.texts)[0];
      const w = P * 0.4 + 7 * Math.max(1, text.length);
      g.append(sv('rect', { x: x - P * 0.2, y: y - P * 0.45, width: w, height: P * 0.9, rx: 2, class: 'circ-pkg-text-body', 'data-bit': b.name }),
        sv('text', { x: x - P * 0.2 + w / 2, y: y + 4, 'text-anchor': 'middle', class: `circ-pkg-text${level ? '' : ' idle'}`, 'data-no-i18n': 'true', 'data-text': b.name }, text));
    } else if (b.kind === 'serial') {
      // (a serial text display, #6504: its rows of cols characters, a monospaced line each; its lines as text)
      const w = P * 0.4 + 7.2 * b.cols, hl = P * 0.7, lines = serial?.[b.name]?.lines ?? [];
      const screen = sv('g', { class: 'circ-pkg-serial', 'data-bit': b.name });
      screen.append(sv('rect', { x: x - P * 0.2, y: y - P * 0.5, width: w, height: hl * b.rows + P * 0.3, rx: 2, class: 'circ-pkg-serial-body' }));
      for (let r = 0; r < b.rows; r++) screen.append(sv('text', { x, y: y + r * hl + 3, class: 'circ-pkg-serial-line', 'data-no-i18n': 'true', 'data-row': String(r) }, lines[r] ?? ''));
      g.append(screen);
    } else if (b.kind === 'pot') {
      // (a potentiometer, #6513: its knob turned from −135° (0 %) to 135° (100 %), its position between its − and +,
      // each a click while trying it: data-input sense-down / sense-up, data-lever its sensed value's index)
      const v = sensed ? sensed(b.name) : p.sensed?.[b.name] ?? 50, a = (-135 + 2.7 * v) * Math.PI / 180, r = P * 0.45, k = String(pot++);
      const btn = (dx, t, input) => sv('g', { class: 'circ-temp-btn circ-an-btn', 'data-input': input, 'data-lever': k },
        sv('rect', { x: x + dx - P * 0.35, y: y - P * 0.35, width: P * 0.7, height: P * 0.7, rx: 2 }), sv('text', { x: x + dx, y: y + 4, 'text-anchor': 'middle', 'data-no-i18n': 'true' }, t));
      g.append(sv('circle', { cx: x, cy: y, r, class: 'circ-pot-knob', 'data-bit': b.name }),
        sv('path', { d: `M${x - Math.sin(a) * r * 0.9},${y + Math.cos(a) * r * 0.9}L${x + Math.sin(a) * r * 0.9},${y - Math.cos(a) * r * 0.9}`, class: 'circ-pot-slot' }),
        btn(-P * 1.2, '−', 'sense-down'), btn(P * 1.2, '+', 'sense-up'),
        sv('text', { x, y: y - P * 0.7, 'text-anchor': 'middle', class: 'circ-an-val', 'data-prop': b.name, 'data-no-i18n': 'true' }, `${Math.round(v)} %`));
    } else if (b.kind === 'switch') {
      const on = !!is[input];
      g.append(sv('rect', { x: x - P * 0.5, y: y - P * 0.3, width: P, height: P * 0.6, rx: 2, class: 'circ-sw-slot', 'data-input': many ? 'dip' : 'switch', 'data-lever': String(input), 'data-bit': b.name }),
        sv('rect', { x: x + (on ? 0 : -P * 0.45), y: y - P * 0.25, width: P * 0.45, height: P * 0.5, rx: 2, class: `circ-sw-knob${on ? ' on' : ''}`, 'data-input': many ? 'dip' : 'switch', 'data-lever': String(input) }));
      input++;
    } else {
      const down = !!is[input];
      g.append(sv('circle', { cx: x, cy: y, r: P * 0.4, class: `circ-btn-cap${down ? ' down' : ''}`, 'data-input': 'press', 'data-lever': String(input), 'data-bit': b.name }));
      input++;
    }
  }
}
