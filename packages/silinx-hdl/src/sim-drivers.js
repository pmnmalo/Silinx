// Silinx simulator - a VHDL driver's projected waveform (IEEE 1076-1993 8.4.1, 2008 10.5.2, #11131). An assignment
// replaces the transactions its process has already given the same elements at its time or later, and one with an inertial
// delay those inside its reject window too, except the run of equal values right before it. It holds per element: a later
// assignment to a slice, or to one element of an array or a record, replaces that part alone.
//
// A transaction is the queue's or the heap's item, { wr (its write), val, … }; once a part of it is replaced, what is left
// is in its `parts` ([{ wr, val }]), and with none it is `cancelled`. commit() gives each signal the values that become
// its own in one delta as one change: a signal that keeps its value has no event.
import * as V from './values.js';
import { sameDeep } from './interp.js';
import { applyElem, applyWrite } from './interp-assign.js';

const partsOf = tx => tx.parts ?? [tx];
// the containers down to a write's own: the outer indices, then its element's; [] for the signal itself
export const pathOf = wr => (wr.elem == null ? [] : wr.path ? [...wr.path, wr.elem] : [wr.elem]);
const at = (wr, path, val) => ({
  sig: wr.sig, elem: path.length ? path.at(-1) : null, ...(path.length > 1 && { path: path.slice(0, -1) }), lo: 0,
  w: Array.isArray(val) ? 0 : val.w, whole: !path.length, sub: Array.isArray(val),
});
const childrenOf = ({ wr, val }) => { const p = pathOf(wr); return val.map((v, k) => ({ wr: at(wr, [...p, k], v), val: v })); };
export function* leavesOf(part) { if (Array.isArray(part.val)) for (const c of childrenOf(part)) yield* leavesOf(c); else yield part; }

const same = (a, b) => a === b || (V.same(a, b) && a.real === b.real && a.str === b.str);
// the bits from..to of a part (those of its element), or the part itself when it is all of it
function bits(part, from, to) {
  const { wr, val } = part;
  if (from === wr.lo && to === wr.lo + wr.w) return part;
  return { wr: { ...wr, lo: from, w: to - from, whole: false }, val: V.getBits(V.resize(val, wr.w), from - wr.lo, to - from) };
}

// whether a part of the write's type is one value, not bits: an integer, an enumeration's, a real, a string
function isOne(wr) {
  const t = pathOf(wr).reduce((u, k) => (u?.fields ? u.fields[k]?.t : u?.elem), wr.sig.t);
  return t?.kind !== 'logic';
}

// The part `old` once `leaf`, a scalar's or a vector's write, has replaced it: what is left of it. stays(part, from, to):
// whether the bits that both have stay, all of them or one bit alone (null: none does); gone(from, to): those that do not.
function cut(old, leaf, stays, gone) {
  const a = pathOf(old.wr), b = pathOf(leaf.wr);
  for (let k = 0; k < Math.min(a.length, b.length); k++) if (a[k] !== b[k]) return [old];
  if (Array.isArray(old.val)) {   // (an array with the leaf in it: its other elements stay)
    const k = b[a.length];
    return k < 0 || k >= old.val.length ? [old] : childrenOf(old).flatMap((c, i) => (i === k ? cut(c, leaf, stays, gone) : [c]));
  }
  const lo = old.wr.lo, hi = lo + old.wr.w;
  if (isOne(leaf.wr)) {
    if (leaf.wr.chr != null && leaf.wr.chr !== old.wr.chr) return [old];   // (another character of a string)
    if (stays?.(old, lo, hi)) return [old];
    gone?.(lo, hi);
    return [];
  }
  const from = Math.max(lo, leaf.wr.lo), to = Math.min(hi, leaf.wr.lo + leaf.wr.w);
  if (from >= to || stays?.(bits(old, from, to), from, to)) return [old];
  const left = from > lo ? [bits(old, lo, from)] : [];
  for (let i = from; stays && i < to; i++) { const one = bits(old, i, i + 1); if (stays(one, i, i + 1)) left.push(one); else gone(i, i + 1); }
  if (to < hi) left.push(bits(old, to, hi));
  return left;
}

const samePlace = (a, b) => a.elem === b.elem && a.lo === b.lo && a.w === b.w && String(a.path) === String(b.path);
// The same for one bit, and for Verilog's delays (a net's, a cell's model's: its value replaced whole): `live` its
// transactions at t or later, and in the reject window
function replaceWhole(live, wr, val, t) {
  let run = true;
  for (let k = live.length - 1; k >= 0; k--) {
    const tx = live[k];
    if (!samePlace(tx.wr, wr)) continue;
    if (tx.t < t && run && same(tx.val, val)) continue;
    if (tx.t < t) run = false;
    tx.cancelled = true;
  }
}

/** The transactions `old` of a driver (in the order they were made: { wr, val, t }) once it is given val by the write wr at
 *  the time t, mech its delay's ({ mech, cont, reject: ps | null, vhdl: a VHDL assignment's }): the replaced parts out of them. now: the time. */
export function replaceTransactions(old, wr, val, t, mech, now) {
  const win = mech.mech === 'transport' || mech.cont ? Infinity : t - (mech.reject ?? (t - now));
  const live = old.filter(tx => !tx.cancelled && (tx.t >= t || tx.t >= win));
  if (!live.length) return;
  if (!mech.vhdl || (wr.whole && val.w === 1)) { replaceWhole(live, wr, val, t); return; }
  for (const leaf of leavesOf({ wr, val })) {
    const { lo, w } = leaf.wr, mask = (from, to) => V.mask(Math.max(to - from, 1)) << BigInt(from - lo);
    let run = V.mask(Math.max(w, 1));   // (the bits whose run of equal values, from t back, goes on)
    for (let k = live.length - 1; k >= 0; k--) {
      const tx = live[k];
      if (tx.cancelled) continue;
      const stays = tx.t >= t ? null : (part, from, to) => {
        const M = mask(from, to);
        return (run & M) === M && same(part.val, to - from === w ? leaf.val : V.getBits(V.resize(leaf.val, w), from - lo, to - from));
      };
      const parts = partsOf(tx).flatMap(p => cut(p, leaf, stays, stays && ((from, to) => { run &= ~mask(from, to); })));
      if (!parts.length) tx.cancelled = true; else if (parts.length > 1 || parts[0] !== tx) tx.parts = parts;
    }
  }
}

/** The writes q ({ wr, val, drv, parts?, cancelled? }) that become the signal sig's values in one delta, as one change. */
function commit(sim, sig, q) {
  if (sig.res || sig.parts) { sim.driveAll(sig, q.flatMap(tx => (tx.cancelled ? [] : partsOf(tx).map(({ wr, val }) => ({ wr, val, drv: tx.drv }))))); return; }
  if (sig.forced) return;
  const writes = q.filter(tx => !tx.cancelled).flatMap(partsOf);
  if (Array.isArray(sig.val) && !sig.split && writes.every(({ wr }) => wr.elem != null && !wr.path)) {
    // (a memory's elements: changed in place, not the whole of it copied; split: bound-walk.js's partTriggers)
    const arr = sig.val, was = new Map();
    for (const { wr, val } of writes) {
      if (wr.elem < 0 || wr.elem >= arr.length) continue;
      if (!was.has(wr.elem)) was.set(wr.elem, arr[wr.elem]);
      arr[wr.elem] = applyElem(arr[wr.elem], wr, val);
    }
    if ([...was].some(([k, v]) => !sameDeep(v, arr[k]))) sim.changed(sig, arr, arr);
    return;
  }
  let v = sig.val;
  for (const { wr, val } of writes) v = applyWrite(v, wr, val, v !== sig.val);
  sim.setSignal(sig, v);
}

/** The writes q of one delta, or those of a time step's start, made: one(tx) for each, but a VHDL signal with several, whose
 *  change is one, made at the last. */
export function commitAll(sim, q, one) {
  const of = new Map();
  for (const tx of q) if (tx.vhdl) { const all = of.get(tx.wr.sig); if (all) all.push(tx); else of.set(tx.wr.sig, [tx]); }
  for (const tx of q) {
    const all = tx.vhdl ? of.get(tx.wr.sig) : null;
    if (all?.length > 1) { if (all.at(-1) === tx) commit(sim, tx.wr.sig, all); } else if (tx.parts) commit(sim, tx.wr.sig, [tx]); else if (!tx.cancelled) one(tx);
  }
}
