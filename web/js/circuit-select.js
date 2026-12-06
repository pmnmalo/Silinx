// The circuit editor's selection of several items (#7518, as the Schematic editor's): the items selected besides the
// editor's `sel` (its first, the one its Properties and a wire's handles are of), Shift (or Ctrl / Cmd) + click adding or
// removing one, a box dragged on the empty canvas selecting every part and wire all within it (core/circuit-group.js
// itemsInBox), the selection dragged together (moveItems). Its edits: core/circuit-group.js's, the MCP server's
// edit_circuit's with `ids`.
import { sv } from './dom.js';
import { itemsInBox, moveItems } from '/core/circuit-group.js';
import { P } from './circuit-draw.js';

const same = (a, b) => a.kind === b.kind && a.id === b.id;

/** { items(), ids(), many(), has(t), set(first, rest), toggle(t), keep(exists), rename(map), bandStart(w, add), bandTo(w),
 *  bandEnd(), groupStart(g, base), groupTo(g, keep), cancel(d) } of mountCircuitEditor (sel(), setSel(s): its first item;
 *  world: the drawing's <g>; M(): its circuit). */
export function mountCircuitSelect({ sel, setSel, world, M }) {
  let rest = [];   // (the items selected besides sel(), none when it is null)
  const items = () => (sel() ? [sel(), ...rest] : []);
  const set = (first, more = []) => { setSel(first); rest = first ? more.filter((x) => !same(x, first)) : []; };
  const toggle = (t) => {
    const all = items(), on = all.some((x) => same(x, t));
    const next = on ? all.filter((x) => !same(x, t)) : [...all, t];
    set(next[0] ?? null, next.slice(1));
  };
  // (the band: a rectangle over the drawing, in its world's coordinates)
  let band = null;
  function bandStart(w, add) {
    band = { a: w, b: w, add, before: add ? items() : [], el: sv('rect', { class: 'asm-rubber circ-band', x: w.x, y: w.y, width: 0, height: 0 }) };
    if (!add) set(null);
    world.append(band.el);
  }
  function bandTo(w) {
    if (!band) return;
    band.b = w;
    const x = Math.min(band.a.x, w.x), y = Math.min(band.a.y, w.y);
    for (const [k, v] of Object.entries({ x, y, width: Math.abs(band.a.x - w.x), height: Math.abs(band.a.y - w.y) })) band.el.setAttribute(k, v);
    if (!band.el.isConnected) world.append(band.el);   // (the drawing drawn again meanwhile)
  }
  function bandEnd() {
    const d = band;
    band = null;
    d?.el.remove();
    if (!d) return;
    const box = { l: Math.min(d.a.x, d.b.x) / P, r: Math.max(d.a.x, d.b.x) / P, t: Math.min(d.a.y, d.b.y) / P, b: Math.max(d.a.y, d.b.y) / P };
    const got = box.r - box.l > 0.2 || box.b - box.t > 0.2 ? itemsInBox(M(), box) : [];
    const all = [...d.before, ...got.filter((x) => !d.before.some((y) => same(x, y)))];
    set(all[0] ?? null, all.slice(1));
  }
  return {
    items, ids: () => items().map((x) => x.id), many: () => items().length > 1, has: (t) => items().some((x) => same(x, t)), set, toggle,
    // (after an undo, a merge: the items still there kept, renamed by a merge's map)
    keep(exists, renamed = null) { const all = items().map((x) => (renamed?.has(x.id) ? { ...x, id: renamed.get(x.id) } : x)).filter((x) => exists(x.id)); set(all[0] ?? null, all.slice(1)); },
    bandStart, bandTo, bandEnd, banding: () => !!band,
    // (the selection dragged: { kind: 'group', start, base, ids, moved }, moved by whole grid steps)
    groupStart: (g, base) => ({ kind: 'group', start: g, base, ids: items().map((x) => x.id), at: [0, 0], moved: false }),
    groupTo(d, g, keep) {
      const by = [g[0] - d.start[0], g[1] - d.start[1]];
      if (by[0] === d.at[0] && by[1] === d.at[1]) return null;
      const r = moveItems(d.base, d.ids, by, { keep });
      d.refused = r.error || null;
      if (r.error) return null;
      d.at = by; d.moved = !!(by[0] || by[1]);
      return r.model;
    },
    cancel() { if (band) { band.el.remove(); band = null; } },
  };
}
