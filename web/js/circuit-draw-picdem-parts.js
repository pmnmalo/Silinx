// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the PICDEM boards' own parts share on the bench (#5506, #10068: web/js/circuit-draw-picdem.js,
// web/js/circuit-draw-picdem4.js): a LED as bright as it was lit, a button pressed or not, the arrow on a potentiometer's
// knob. `q` a part's place in its board's drawing: { part, x (its centre's), y (its top's), w, h }.
import { sv } from './dom.js';
import { tipped } from './circuit-draw-tips.js';

/** The LED `q`, lit for the share `v` of the time. */
export const ledPart = (q, v, tip) => tipped(sv('circle', { cx: q.x, cy: q.y + q.h / 2, r: q.w / 2, 'data-part': q.part, class: `circ-bd-led circ-p2p-led${v > 0.05 ? ' circ-bd-on' : ''}`, ...(v > 0.05 ? { 'fill-opacity': 0.3 + 0.7 * v } : {}) }), tip);

/** The button `q`, held or not; on the bench's run (`live`) one to press; `look` its colours, 'dark' or 'grey' (metal, its
 *  cap black). */
export function buttonPart(q, live, tip, look = 'dark') {
  const { part, x, y, w, h } = q, on = !!(live?.held?.[part] || live?.ins?.[`${part}0`]);
  return tipped(sv('g', { 'data-part': part, ...(live ? { 'data-input': 'bd-btn', 'data-res': part, 'data-lever': '0' } : {}) },
    sv('rect', { x: x - w / 2, y, width: w, height: h, rx: 3, class: `circ-bd-btn circ-bd-btn-${look}${on ? ' circ-bd-pressed' : ''}` }),
    sv('circle', { cx: x, cy: y + h / 2, r: w * (on ? 0.25 : 0.3), class: `circ-bd-cap circ-bd-cap-${look}` })), tip);
}

/** The arrow on the knob of the potentiometer `q`, as a path: `share` its turn, 0 to 1, 270 degrees in all, half way up.
 *  (Its real travel, and which end is 5 V, are in none of the boards' documents.) */
export function knobArrow({ x, y, h }, share) {
  const a = ((share - 0.5) * 270 * Math.PI) / 180;
  const at = (dx, dy) => `${(x + dx * Math.cos(a) - dy * Math.sin(a)).toFixed(2)},${(y + h / 2 + dx * Math.sin(a) + dy * Math.cos(a)).toFixed(2)}`;
  return `M${at(0, 14)}L${at(0, -16)}M${at(-7, -7)}L${at(0, -16)}L${at(7, -7)}`;
}
