// Silinx simulator - the drivers of a VHDL signal that is a record or an array (#11176). Two processes may drive one element of it (a
// bus kept in a record): each element that is a std_logic or a vector keeps one value per driver and is resolved as a signal of its own.
// Only a signal with such an element, or one that an inout port is connected to a part of, has them (sig.parts); one whose elements
// have a driver each, a memory, is written as it is.
//   sig.parts: { first: [{ key, path, m }], at: Map(an element's path, joined -> { t, res: Map(driver's key -> { val, m }) }) }
// first: what each process drives from the start (#11148), m null for all that is under its path; an element's drivers are made from
// it the first time that one is written.
import * as V from './values.js';
import { applyWrite } from './interp-assign.js';
import { leavesOf, pathOf } from './sim-drivers.js';
import { resolve } from './simulator.js';

const typeAt = (t, path) => path.reduce((u, k) => (u?.fields ? u.fields[k]?.t : u?.elem), t);
const valueAt = (val, path) => path.reduce((v, k) => v?.[k], val);
const starts = (path, by) => by.length <= path.length && by.every((k, i) => k === path[i]);

/** Whether two drivers reach one element: reaches: [{ key, path, m: its bits, null for all that is under the path }]. */
export function overlap(reaches) {
  const node = () => ({ kids: new Map(), own: new Map(), below: new Set() }), root = node();
  const other = (keys, key) => keys.size > 1 || (keys.size === 1 && !keys.has(key));
  for (const { key, path, m } of reaches) {
    let n = root;
    for (const k of path) {
      if ([...n.own].some(([by, bits]) => by !== key && bits === null)) return true;
      n.below.add(key);
      if (!n.kids.has(k)) n.kids.set(k, node());
      n = n.kids.get(k);
    }
    if (other(n.below, key) || [...n.own].some(([by, bits]) => by !== key && (m === null || bits === null || (m & bits)))) return true;
    n.own.set(key, m === null || n.own.get(key) === null ? null : m | (n.own.get(key) ?? 0n));
  }
  return false;
}

// the element of sig at the path, and its drivers
function elementAt(sig, path) {
  const id = path.join();
  let e = sig.parts.at.get(id);
  if (!e) {
    const t = typeAt(sig.t, path), val = valueAt(sig.val, path);
    e = { t, res: new Map() };
    for (const { key, path: by, m, start } of sig.parts.first) if (starts(path, by)) {
      const d = e.res.get(key), bits = m ?? V.mask(t.w);
      if (d) d.m |= bits; else e.res.set(key, { val: start === undefined ? val : valueAt(start, path), m: bits });
    }
    sig.parts.at.set(id, e);
  }
  return e;
}
const resolved = (sig, path, val, except) => { const e = elementAt(sig, path); return resolve({ t: e.t, res: e.res, val }, except); };

/** The drivers of sig, a record or an array, given the writes q ({ wr, val, drv }) of one delta: { val: its new value, moved: the
 *  processes whose driver changed }. key(p): a driver's key. An element that is no std_logic (an integer) has the last value given. */
export function driveElements(sig, q, key) {
  const moved = new Set(), touched = new Map();
  let val = sig.val;
  for (const tx of q) for (const { wr, val: v } of leavesOf(tx)) {
    const path = pathOf(wr), t = typeAt(sig.t, path);
    if (t?.kind !== 'logic' || valueAt(sig.val, path)?.w === undefined) { val = applyWrite(val, wr, v); continue; }
    const { res } = elementAt(sig, path), id = tx.drv ? key(tx.drv) : 'ext', w = t.w;
    let d = res.get(id);
    if (!d) res.set(id, d = { val: V.allX(w, t.s), m: 0n });
    const was = d.val, m = d.m, part = { ...wr, path: null, elem: null, whole: wr.lo === 0 && wr.w === w };
    d.val = applyWrite(d.val, part, v);
    d.m |= (part.whole ? V.mask(w) : V.mask(Math.min(wr.lo + wr.w, w)) & ~V.mask(Math.max(wr.lo, 0))) & ~(tx.drv?.open?.of(sig, path) ?? 0n);   // (a port's bits that nothing drives inside, #11179)
    if (d.m !== m || !V.same(was, d.val)) moved.add(tx.drv);
    touched.set(path.join(), path);
  }
  for (const path of touched.values()) val = put(val, path, resolved(sig, path, valueAt(sig.val, path)));
  return { val, moved };
}
function put(val, path, v) {
  if (!path.length) return v;
  const [k, ...rest] = path, out = val.slice();
  out[k] = put(out[k], rest, v);
  return out;
}

/** The value of what is at the path of sig without the driver `except` (an inout port's own, #4360). */
export function elementsExcept(sig, path, except) {
  const of = (val, p) => (Array.isArray(val) ? val.map((v, k) => of(v, [...p, k])) : typeAt(sig.t, p)?.kind === 'logic' ? resolved(sig, p, val, except) : val);
  return of(valueAt(sig.val, path), path);
}
