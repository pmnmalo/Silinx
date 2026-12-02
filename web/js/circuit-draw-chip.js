// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's own chip on its bench (#6840, core/circuit-parts.js chipPart): its body seen from above, black, marked as
// the real chip's top (its maker, its part, its package) with its pin 1's dot. A QFP's (PQ208, TQ144, VQ100) leads out
// of its four sides to its pins; a BGA's (CP132, FT256, FG320) balls its pins, over its body, its rows' letters and its
// columns' numbers along its edges. Drawn on the part's grid, turned whole as every part (web/js/circuit-draw.js).
import { sv } from './dom.js';
import { partDef, bgaRow } from '/core/circuit-parts.js';

const P = 20;
const txt = (x, y, s, cls) => sv('text', { x, y, 'text-anchor': 'middle', class: cls, 'data-no-i18n': 'true' }, s);

/** The body of a device's chip appended to g (its pins' places `pins`, turned: partPins'), false for another part. */
export function drawChip(g, p, box, pins) {
  const d = partDef(p.type);
  if (d?.kind !== 'chip') return false;
  const qfp = d.form === 'qfp';
  // (a QFP's body inside its leads, half a step off them; a BGA's round its balls, a step out)
  const m = qfp ? -P * 0.6 : P * 0.8, body = { x: box.x0 - m, y: box.y0 - m, width: box.x1 - box.x0 + 2 * m, height: box.y1 - box.y0 + 2 * m };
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
  g.append(sv('circle', { cx: qfp ? body.x + P * 1.2 : p1.x * P - P * 0.55, cy: qfp ? body.y + P * 1.2 : p1.y * P - P * 0.55, r: P * (qfp ? 0.45 : 0.2), class: 'circ-chip-dot' }));
  // (its marking, centred: a BGA's on its body under its balls, as seen through)
  // (its letters as large as the body allows, as on the real chip's top: a twelfth of its side, at least 10 px)
  const cx = body.x + body.width / 2, cy = body.y + body.height / 2, f = Math.max(10, Math.round(Math.min(body.width, body.height) / 12));
  for (const [dy, s, cls] of [[-1.3, d.maker, 'circ-chip-mark circ-chip-maker'], [0.1, d.device, 'circ-chip-mark'], [1.3, d.package, 'circ-chip-mark']]) {
    const t = txt(cx, cy + dy * f, s, cls);
    t.setAttribute('font-size', f);
    g.append(t);
  }
  // (a BGA's rows and columns named along its top and left edges, unturned)
  if (!qfp && !p.rot) {
    for (let k = 0; k < d.grid; k++) g.append(txt((p.x + k) * P, body.y - P * 0.2, String(k + 1), 'circ-chip-grid'), txt(body.x - P * 0.45, (p.y + k) * P + 3, bgaRow(k), 'circ-chip-grid'));
  }
  return true;
}
