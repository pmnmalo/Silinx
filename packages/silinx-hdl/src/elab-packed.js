// SystemVerilog's packed arrays (logic [3:0][7:0], my_t [3:0]) as elab-expr.js binds them, read and written: an element, and
// a part of several elements, x[2:1], x[i+:2] (#11133: IEEE 1800-2017 7.4.5, 7.4.6: consecutive elements of the first dimension).
import * as V from './values.js';
import { INT, diag, vecT } from './elaborate.js';
import { bitpos, evalE } from './interp.js';
import { probeCtx, ElabError } from './elaborate.js';

/** An element of a packed array (logic [0:3][7:0], my_t [3:0]): its bits of the vector, the
 *  first element the most significant when the range is ascending, the last when descending. */
export function packedElem(base, index) {
  const p = base.t.packed, ew = p.elem.w;
  if (index.k === 'c' && !index.val.x) {
    const off = bitpos(p, V.toNum(index.val));
    if (off >= 0 && off < p.n) return { k: 'slice', base, lo: off * ew, t: p.elem };
  }
  // offset of the element: (i - right) or (right - i), times the element's width
  const cI32 = n => ({ k: 'c', val: V.fromInt(n), t: INT });
  const i = { k: 'conv', a: index, ext: !!index.t.s, t: INT };
  const off = p.desc ? { k: 'bin', o: '-', a: i, b: cI32(p.right), t: INT } : { k: 'bin', o: '-', a: cI32(p.right), b: i, t: INT };
  const start = { k: 'bin', o: '*', a: off, b: cI32(ew), t: INT };
  return { k: 'pslice', base, start, dir: '+', t: p.elem };
}

// n elements of base, the least significant one's index `low`; left: the index of the first (a constant), or null
function elements(base, low, n, left) {
  const p = base.t.packed, e = packedElem(base, low), w = n * p.elem.w;
  const t = { ...vecT(w), packed: { left: left ?? n - 1, right: left === null ? 0 : left + (p.desc ? 1 - n : n - 1), desc: left === null || p.desc, n, elem: p.elem }, ...(p.elem.two ? { two: true } : {}) };
  return e.k === 'slice' && e.lo + w <= base.t.w ? { ...e, t } : { k: 'pslice', base, start: e.start ?? { k: 'c', val: V.fromInt(e.lo), t: INT }, dir: '+', t };
}

const outside = (E, base, loc) => diag(E, `slice out of range for '${base.name || 'expression'}'`, loc, 'warning');
const inside = (p, ...at) => at.every(i => { const k = bitpos(p, i); return k >= 0 && k < p.n; });

/** The part [left:right] of the packed array base: the elements from one index to the other. */
export function packedSlice(E, base, left, right, loc) {
  const p = base.t.packed;
  let l, r;
  try { const ctx = probeCtx(E); l = V.toNum(evalE(left, ctx)); r = V.toNum(evalE(right, ctx)); } catch {
    throw new ElabError('slice bounds must be constant (or depend only on loop variables)', loc);
  }
  if (left.k !== 'c' || right.k !== 'c') return elements(base, right, Math.abs(l - r) + 1, null);
  const against = p.desc ? l < r : l > r;
  if (against) diag(E, `part-select [${l}:${r}] of '${base.name || 'expression'}' in the opposite order of its range [${p.left}:${p.right}]`, loc);
  if (!inside(p, l, r)) outside(E, base, loc);
  return elements(base, against ? left : right, Math.abs(l - r) + 1, against ? r : l);
}

/** The part [start+:w] or [start-:w] of base: of a packed array w elements, of another vector w bits. */
export function partNode(E, base, start, dir, w, loc) {
  const p = base.t.packed;
  if (!p) return { k: 'pslice', base, start, dir, t: vecT(w) };
  const at = start.k === 'c' && !start.val.x ? V.toNum(start.val) : null, step = (dir === '+') === p.desc ? 0 : dir === '+' ? w - 1 : 1 - w;   // (from start to the least significant element)
  if (at !== null) {
    if (!inside(p, at, at + (dir === '+' ? w - 1 : 1 - w))) outside(E, base, loc);
    return elements(base, { k: 'c', val: V.fromInt(at + step), t: INT }, w, p.desc ? at + step + w - 1 : at + step - w + 1);
  }
  const i = { k: 'conv', a: start, ext: !!start.t.s, t: INT };
  return elements(base, step ? { k: 'bin', o: '+', a: i, b: { k: 'c', val: V.fromInt(step), t: INT }, t: INT } : start, w, null);
}
