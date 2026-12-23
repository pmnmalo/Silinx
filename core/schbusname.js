// Silinx - where a named bus's name is written over its wire (web/js/sch-render.js, #173): near the start of the wire's
// longest run, unless another wire goes through it there (#9847): then the first clear place along its runs; none, and
// the wire at its own marker, which has the name already: not written. Only the text, drawn each time: no wire, symbol
// or net name of the drawing moves. Isomorphic ES module.
//
//   const spot = busNames(wires);  spot(w, text, { marked }) -> { x, y } | null
import { snap } from './schdoc.js';

const CHAR = 5.6, TALL = 8;   // (the class busname's 10 px letters)
const HOP = 6;                // (a crossing's hop, each side of it)
const MIN_RUN = 30;

export function busNames(wires) {
  const V = new Map(), H = new Map();   // x -> [y0, y1, wire id], y -> [x0, x1, wire id]
  const add = (m, k, a, b, id) => { if (!m.has(k)) m.set(k, []); m.get(k).push([Math.min(a, b), Math.max(a, b), id]); };
  for (const w of wires) for (let i = 0; i + 1 < w.points.length; i++) {
    const a = w.points[i], b = w.points[i + 1];
    if (a.x === b.x) add(V, a.x, a.y, b.y, w.id); else if (a.y === b.y) add(H, a.y, a.x, b.x, w.id);
  }
  // whether a wire but `own`, on the line `run` ({ hz, at }), goes through the box: one that crosses the run, its hop too
  const struck = (own, run, x, y, w) => {
    const box = { x0: x, x1: x + w, y0: y - TALL, y1: y + 2 };
    const through = (m, lo, hi, from, to, crosses) => {
      for (let k = snap(lo - HOP); k <= hi + HOP; k += 10) for (const [p, q, id] of m.get(k) || []) {
        if (id === own) continue;
        const near = crosses && p < run.at && q > run.at ? HOP : 0;
        if (k > lo - near && k < hi + near && p < to && q > from) return true;
      }
      return false;
    };
    return through(V, box.x0, box.x1, box.y0, box.y1, run.hz) || through(H, box.y0, box.y1, box.x0, box.x1, !run.hz);
  };
  return (w, text, { marked = false } = {}) => {
    const runs = [];
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = w.points[i], b = w.points[i + 1], hz = a.y === b.y;
      runs.push({ a, b, hz, at: hz ? a.y : a.x, len: hz ? Math.abs(b.x - a.x) : Math.abs(b.y - a.y) * 0.5 });   // (horizontal runs first)
    }
    runs.sort((p, q) => q.len - p.len);
    const best = runs[0];
    if (!best || best.len < MIN_RUN) return null;
    // (near the start of the run, clear of the taps and pins further on)
    const placeAt = (r, d) => (r.hz ? { x: Math.min(r.a.x, r.b.x) + d, y: r.a.y - 4 } : { x: r.a.x + 4, y: Math.min(r.a.y, r.b.y) + d });
    const first = placeAt(best, best.hz ? 12 : 16), width = text.length * CHAR;
    const clear = (r, p) => !struck(w.id, r, p.x, p.y, width);
    if (clear(best, first)) return first;
    for (const r of runs) {
      const full = r.hz ? Math.abs(r.b.x - r.a.x) - width : Math.abs(r.b.y - r.a.y);
      for (let d = r.hz ? 4 : 16; d <= full - 4; d += 4) { const p = placeAt(r, d); if (clear(r, p)) return p; }
    }
    return marked ? null : first;
  };
}
