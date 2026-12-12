// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's own chip on its bench (#6840, core/circuit-parts.js chipPart): its body seen from above, black, marked as
// the real chip's top (its maker, its part, its package) with its pin 1's dot. A QFP's (PQ208, TQ144, VQ100) leads out
// of its four sides to its pins; a BGA's (CP132, FT256, FG320) balls its pins, over its body, its rows' letters and its
// columns' numbers along its edges; a DIP's (a microcontroller's PDIP28, #7662, core/mcu-chips.js) leads out of its long
// sides, its body between its two rows. Drawn on the part's grid, turned whole as every part (web/js/circuit-draw.js).
import { sv } from './dom.js';
import { bgaRow, partDefOf } from '/core/circuit-parts.js';
import { loadMcuChips } from '/core/mcu-chip-index.js';
import { drawnAgain } from './circuit-draw-board.js';

const P = 20;
const txt = (x, y, s, cls) => sv('text', { x, y, 'text-anchor': 'middle', class: cls, 'data-no-i18n': 'true' }, s);

/** The body of a device's chip appended to g (its pins' places `pins`, turned: partPins'), false for another part; `sig`
 *  the design's signals at its pins (core/bench-signals.js partSignals', #8070), each written at its pin. */
export function drawChip(g, p, box, pins, sig = null) {
  const d = partDefOf(p);
  if (d?.kind !== 'chip') return false;
  // (a microcontroller's chip whose pins are not loaded yet, #7662: its outline, drawn again once they are)
  if (d.loading) { loadMcuChips().then(drawnAgain); g.append(sv('rect', { x: 0, y: -P, width: P * 4, height: P * 2, rx: 2, class: 'circ-chip-body' })); return true; }
  const qfp = d.form === 'qfp' || d.form === 'dip';
  // (a QFP's body inside its leads, half a step off them; a BGA's round its balls, a step out; a DIP's between its rows,
  // half a step past its ends)
  const m = qfp ? -P * 0.6 : P * 0.8;
  const body = d.form === 'dip' ? { x: box.x0 - P * 0.5, y: box.y0 + P * 0.6, width: box.x1 - box.x0 + P, height: box.y1 - box.y0 - P * 1.2 }
    : { x: box.x0 - m, y: box.y0 - m, width: box.x1 - box.x0 + 2 * m, height: box.y1 - box.y0 + 2 * m };
  if (qfp) {
    const lead = [];
    for (const q of pins) {
      const x = q.x * P, y = q.y * P, ex = Math.min(Math.max(x, body.x), body.x + body.width), ey = Math.min(Math.max(y, body.y), body.y + body.height);
      lead.push(`M${x},${y}L${ex},${ey}`);
    }
    g.append(sv('path', { d: lead.join(''), class: 'circ-chip-lead' }));
  }
  g.append(sv('rect', { ...body, rx: 2, class: 'circ-chip-body' }), sv('title', {}, `${p.id}  ${d.title}`));
  // (its pin 1's dot, in its corner)
  const p1 = pins[0];
  // (a DIP's by its pin 1, at its bottom row's left)
  const dot = d.form === 'dip' ? [p1.x * P, body.y + body.height - P * 0.55] : qfp ? [body.x + P * 1.2, body.y + P * 1.2] : [p1.x * P - P * 0.55, p1.y * P - P * 0.55];
  g.append(sv('circle', { cx: dot[0], cy: dot[1], r: P * (qfp ? 0.45 : 0.2), class: 'circ-chip-dot' }));
  // (its marking, centred: a BGA's on its body under its balls, as seen through)
  // (its letters as large as the body allows, as on the real chip's top: a twelfth of its side, at least 10 px)
  // (a DIP's narrow body two lines: its maker and its part, then its package, a third of its height each)
  const dipped = d.form === 'dip';
  const cx = body.x + body.width / 2, cy = body.y + body.height / 2, f = dipped ? Math.max(8, Math.round(body.height / 3.2)) : Math.max(10, Math.round(Math.min(body.width, body.height) / 12));
  const lines = dipped ? [[-0.35, `${d.maker}  ${d.device}`, 'circ-chip-mark'], [0.95, d.package, 'circ-chip-mark']] : [[-1.3, d.maker, 'circ-chip-mark circ-chip-maker'], [0.1, d.device, 'circ-chip-mark'], [1.3, d.package, 'circ-chip-mark']];
  for (const [dy, s, cls] of lines) {
    const t = txt(cx, cy + dy * f, s, cls);
    t.setAttribute('font-size', f);
    g.append(t);
  }
  // (a BGA's rows and columns named along its top and left edges, unturned)
  if (!qfp && !p.rot) {
    // (its rows as many as its columns but an iCE40's UWG30's, 6 by 5, #8159)
    for (let k = 0; k < d.grid; k++) g.append(txt((p.x + k) * P, body.y - P * 0.2, String(k + 1), 'circ-chip-grid'));
    for (let k = 0; k < (d.rows ?? d.grid); k++) g.append(txt(body.x - P * 0.45, (p.y + k) * P + 3, bgaRow(k), 'circ-chip-grid'));
  }
  if (sig) chipSignals(g, d, pins, sig, qfp);
  return true;
}

// the design's signal at each of a chip's pins a port is on (#8070): a QFP's out of its lead, along it (its top and bottom
// sides' upright); a BGA's under its ball, small, a long name cut (the whole one in its tip); a DIP's under its pin
function chipSignals(g, d, pins, sig, qfp) {
  const side = new Map(d.pins.map((q) => [q.n, q.side]));
  for (const q of pins) {
    const s = sig[String(q.name).toUpperCase()];
    if (!s) continue;
    const x = q.x * P, y = q.y * P, at = qfp ? side.get(q.n) : null, D = P * 0.4;
    const pos = at === 'left' ? { x: x - D, y: y + 3, 'text-anchor': 'end' } : at === 'right' ? { x: x + D, y: y + 3, 'text-anchor': 'start' }
      : at === 'top' ? { x: x + 3, y: y - D, 'text-anchor': 'start', transform: `rotate(-90 ${x + 3} ${y - D})` }
        : at === 'bottom' ? { x: x + 3, y: y + D, 'text-anchor': 'end', transform: `rotate(-90 ${x + 3} ${y + D})` }
          : { x, y: y + P * 0.5, 'text-anchor': 'middle' };
    const short = !at && s.length > 7;
    const t = sv('text', { ...pos, class: `circ-chip-port${at ? '' : ' circ-chip-port-ball'}`, 'data-no-i18n': 'true', 'data-pin': q.name }, short ? `${s.slice(0, 6)}…` : s);
    if (short) t.append(sv('title', {}, s));
    g.append(t);
  }
}
