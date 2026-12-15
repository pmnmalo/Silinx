// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The geometry of a board's chip under Show inside (#8225, core/board-chip-wiring.js): its pins' places over the chip's
// place on the board's drawing (a BGA's balls on their grid, centred; a QFP's and a QFN's on its edges; turned as the
// drawing turns the chip, #8553), and each wire's path from its pin to its connection point: horizontal and vertical
// lines, out of the chip by its side toward the point (or the point's own `exit`), along a lane of that side (the nearest
// points the innermost lanes), along the point's `via` lanes, then to the point. In the board's drawing's coordinates. Isomorphic module.
import { partDef } from './circuit-parts.js';

const LANE0 = 5, LANE = 3.2;   // (a side's first lane off the chip, the step between two)

/** The point [x, y] of the chip's rectangle `r` ({ x, y, w, h, rot, mirror }) where the board's drawing has it (#8553):
 *  mirrored left to right about its centre (`mirror`), then turned `rot` degrees about its centre (SVG's rotate: clockwise
 *  on the screen), as the drawing turns its chip; unturned, as it is. */
export function turnPoint(r, [x, y]) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2, mx = r.mirror ? 2 * cx - x : x;
  if (!r.rot) return [mx, y];
  const a = (r.rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), dx = mx - cx, dy = y - cy;
  // (a quarter turn's sines exact: the UPduino's -90's pins on its grid)
  const k = (v) => (Math.abs(v - Math.round(v)) < 1e-12 ? Math.round(v) : v);
  return [cx + k(c) * dx - k(s) * dy, cy + k(s) * dx + k(c) * dy];
}

/** The box ({ x, y, w, h }) the chip's rectangle `r` covers turned (turnPoint's): its corners' bounds; `r` unturned. The
 *  wires leave the chip by its sides (routeWires). */
export function turnedBox(r) {
  if (!r.rot) return { x: r.x, y: r.y, w: r.w, h: r.h };
  const cs = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map((p) => turnPoint(r, p));
  const xs = cs.map((p) => p[0]), ys = cs.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

/** The places of the chip `type`'s pins (chip:<part>-<package>, core/circuit-parts.js) over the rectangle `r` ({ x, y,
 *  w, h, rot, mirror }), turned as the board's drawing turns its chip (turnPoint, #8553): { pins: Map(name → [x, y]),
 *  pitch (a BGA's between two balls), form }; null for no such chip. */
export function chipPads(type, r) {
  const d = partDef(type);
  if (d?.kind !== 'chip' || !d.pins?.length) return null;
  const xs = d.pins.map((q) => q.dx), ys = d.pins.map((q) => q.dy);
  const x0 = Math.min(...xs), y0 = Math.min(...ys), nx = Math.max(...xs) - x0, ny = Math.max(...ys) - y0;
  const pins = new Map(), set = (n, p) => pins.set(n, turnPoint(r, p));
  if (d.form === 'bga') {
    // (its balls on a square grid, half a pitch and more inside the body's edges)
    const pitch = Math.min(r.w / (nx + 2), r.h / (ny + 2)), ox = r.x + (r.w - nx * pitch) / 2, oy = r.y + (r.h - ny * pitch) / 2;
    for (const q of d.pins) set(q.name, [ox + (q.dx - x0) * pitch, oy + (q.dy - y0) * pitch]);
    return { pins, pitch, form: d.form };
  }
  // (a QFP's leads, a QFN's pads: its outermost ones on its edges)
  for (const q of d.pins) set(q.name, [r.x + (nx ? ((q.dx - x0) / nx) * r.w : r.w / 2), r.y + (ny ? ((q.dy - y0) / ny) * r.h : r.h / 2)]);
  return { pins, pitch: Math.min(nx ? r.w / nx : r.w, ny ? r.h / ny : r.h), form: d.form };
}

/** The side of the rectangle `r` a wire to the point `t` leaves by: its own `exit`, else the side it lies farthest out of. */
export function exitSide(r, t) {
  if (t.exit) return t.exit;
  const dx = t.x < r.x ? r.x - t.x : t.x > r.x + r.w ? t.x - r.x - r.w : 0;
  const dy = t.y < r.y ? r.y - t.y : t.y > r.y + r.h ? t.y - r.y - r.h : 0;
  return dx >= dy ? (t.x < r.x + r.w / 2 ? 'left' : 'right') : (t.y < r.y + r.h / 2 ? 'top' : 'bottom');
}

/** The paths of the wires `ws` ([{ from: [x, y] (its pin), to: { x, y, exit, via, i } (its point; i its index in its
 *  via's group, each next one a lane further) }]) out of the chip's rectangle `r`: a list of points each, in ws's order.
 *  `pack` (a microcontroller board's, close to its headers): the wires whose runs along a side do not overlap share a lane,
 *  `lane0` and `lane` its first lane's offset and the step between two. */
export function routeWires(r, ws, { pack = false, lane0 = LANE0, lane: step = LANE } = {}) {
  const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
  // (each side's lanes: the nearest points the innermost; packed, the first lane free along a wire's run)
  const lane = new Map(), next = { top: 0, bottom: 0, left: 0, right: 0 }, runs = { top: [], bottom: [], left: [], right: [] };
  const run = (w, side) => { const along = side === 'top' || side === 'bottom' ? 0 : 1, v = w.to.via?.[0] ? w.to.via[0].v + (w.to.via[0].d ?? 0) * (w.to.i ?? 0) : along ? w.to.y : w.to.x;
    return [Math.min(w.from[along], v) - 1, Math.max(w.from[along], v) + 1]; };
  ws.map((w, n) => ({ n, side: exitSide(r, w.to), dist: Math.hypot(w.to.x - cx, w.to.y - cy) })).sort((a, b) => a.dist - b.dist || a.n - b.n)
    .forEach((x) => {
      if (!pack) { lane.set(x.n, { side: x.side, off: lane0 + step * next[x.side]++ }); return; }
      const [a, b] = run(ws[x.n], x.side), used = runs[x.side];
      let k = 0;
      while (used.some((u) => u.k === k && u.a < b && a < u.b)) k++;
      used.push({ k, a, b });
      lane.set(x.n, { side: x.side, off: lane0 + step * k });
    });
  return ws.map((w, n) => {
    const { side, off } = lane.get(n), [bx, by] = w.from, t = w.to;
    // (out of the chip, across its side, to its lane)
    const e = side === 'bottom' ? [bx, r.y + r.h + off] : side === 'top' ? [bx, r.y - off] : side === 'right' ? [r.x + r.w + off, by] : [r.x - off, by];
    const pts = [[bx, by], e];
    // (then along x and y in turn, the first along its side: its via lanes, then the point)
    let axis = side === 'top' || side === 'bottom' ? 0 : 1;
    const go = (v) => { const [x, y] = pts[pts.length - 1]; pts.push(axis ? [x, v] : [v, y]); axis ^= 1; };
    for (const l of t.via ?? []) go(l.v + (l.d ?? 0) * (t.i ?? 0));
    if (axis) { go(t.y); go(t.x); } else { go(t.x); go(t.y); }
    // (no point twice in a row, no bend in a straight line)
    return pts.filter((p, i) => !i || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1])
      .filter((p, i, a) => i === 0 || i === a.length - 1 || !((a[i - 1][0] === p[0] && p[0] === a[i + 1][0]) || (a[i - 1][1] === p[1] && p[1] === a[i + 1][1])));
  });
}
