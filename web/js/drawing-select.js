// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A drawing editor's selection of several items (#7518's, the Circuit editor's, shared, #7707: the state diagram's, the
// ASM chart's and the Petri net's too): the items selected besides the editor's `sel` (its first, the one its Properties
// are of), Shift (or Ctrl / Cmd) + click adding or removing one, a box dragged on the empty canvas selecting every item all
// within it (`inBox`), the selection dragged together (`moveBy`). Items are { kind, id }. Each editor gives its own kinds'
// edits; this module, the selection's.
import { sv } from './dom.js';

const same = (a, b) => a.kind === b.kind && a.id === b.id;

/**
 * { items(), ids(), many(), has(t), set(first, rest), toggle(t), keep(exists, renamed), bandStart(w, add), bandTo(w),
 * bandEnd(), banding(), groupStart(g, base), groupTo(d, g, opts), cancel() } of an editor: sel(), setSel(s) its first item;
 * world its drawing's <g> (the band drawn in it, in its coordinates); inBox({ l, t, r, b }) the items all within a box, in
 * the editor's units (the world's divided by `scale`: a circuit's grid steps); moveBy(base, ids, by, opts) the drawing
 * `base` with the items `ids` moved by `by` ([dx, dy], those units): { model } or { error }; `min` the least box that
 * selects (a click, else); `cls` the band's own class.
 */
export function mountDrawingSelect({ sel, setSel, world, inBox, moveBy, scale = 1, min = 0.2, cls = '' }) {
  let rest = [], first0 = null;   // (the items selected besides sel(), none when it is null; the first one set with them)
  // (the editor's sel() set by itself to another item, a click's, an undo's: that one alone)
  const items = () => { const s = sel(); if (!s || !first0 || !same(s, first0)) rest = []; return s ? [s, ...rest] : []; };
  const set = (first, more = []) => { setSel(first); first0 = first; rest = first ? more.filter((x) => !same(x, first)) : []; };
  const toggle = (t) => {
    const all = items(), on = all.some((x) => same(x, t));
    const next = on ? all.filter((x) => !same(x, t)) : [...all, t];
    set(next[0] ?? null, next.slice(1));
  };
  // (the band: a rectangle over the drawing, in its world's coordinates)
  let band = null;
  function bandStart(w, add) {
    band = { a: w, b: w, add, before: add ? items() : [], el: sv('rect', { class: `asm-rubber${cls ? ` ${cls}` : ''}`, x: w.x, y: w.y, width: 0, height: 0 }) };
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
    const box = { l: Math.min(d.a.x, d.b.x) / scale, r: Math.max(d.a.x, d.b.x) / scale, t: Math.min(d.a.y, d.b.y) / scale, b: Math.max(d.a.y, d.b.y) / scale };
    const got = box.r - box.l > min || box.b - box.t > min ? inBox(box) : [];
    const all = [...d.before, ...got.filter((x) => !d.before.some((y) => same(x, y)))];
    set(all[0] ?? null, all.slice(1));
  }
  return {
    items, ids: () => items().map((x) => x.id), many: () => items().length > 1, has: (t) => items().some((x) => same(x, t)), set, toggle,
    // (after an undo, a merge: the items still there kept, renamed by a merge's map)
    keep(exists, renamed = null) { const all = items().map((x) => (renamed?.has(x.id) ? { ...x, id: renamed.get(x.id) } : x)).filter((x) => exists(x.id)); set(all[0] ?? null, all.slice(1)); },
    bandStart, bandTo, bandEnd, banding: () => !!band,
    // (the selection dragged: { kind: 'group', start, base, ids, moved }, moved by the editor's units)
    groupStart: (g, base) => ({ kind: 'group', start: g, base, ids: items().map((x) => x.id), at: [0, 0], moved: false }),
    groupTo(d, g, opts) {
      const by = [g[0] - d.start[0], g[1] - d.start[1]];
      if (by[0] === d.at[0] && by[1] === d.at[1]) return null;
      const r = moveBy(d.base, d.ids, by, opts);
      d.refused = r.error || null;
      if (r.error) return null;
      d.at = by; d.moved = !!(by[0] || by[1]);
      return r.model;
    },
    cancel() { if (band) { band.el.remove(); band = null; } },
  };
}
