// Aggregates (#11599: out of elab-expr.js): VHDL's (…) and a Verilog assignment pattern's values bound for the type
// expected: a string's, a record's, an array's, one of an unconstrained array (its bounds from its choices), a vector's (runs of
// bits of one value). elab-expr.js binds the elements and calls this module for the aggregate (the two, and elab-call.js, only call each other).
import * as V from './values.js';
import { bitpos } from './interp.js';
import { MAX_BITS, MAX_ELEMENTS, widthMessage } from './util.js';
import { BIT, CHAR, ElabError, INT, STR, constOf, defaultValue, evalRange, fold, vecT } from './elaborate.js';
import { ownVector } from './elab-call.js';
import { bindExpr, bindTo } from './elab-expr.js';

// A VHDL aggregate gives each element once (IEEE 1076-1993, 7.3.2; #11696), as ISE and GHDL have it: chosen, the indexes that its choices give,
// [least, greatest] for each. (In the time of the choices, not of the indexes: #3555.)
function onceEach(E, chosen, loc) {
  if (E.lang !== 'vhdl') return;
  chosen.sort((a, b) => a[0] - b[0]);
  for (let k = 1, last = chosen[0]?.[1]; k < chosen.length; last = Math.max(last, chosen[k++][1])) {
    if (chosen[k][0] <= last) throw new ElabError(`aggregate has two elements for index ${chosen[k][0]}`, loc);
  }
}
const spanOf = r => [Math.min(r.left, r.right), Math.max(r.left, r.right)];

// An aggregate of an unconstrained array type takes its bounds (IEEE 1076-2008 9.3.3.3, #2548): a positional one
// from the index subtype's left bound in its direction (`natural range <>`: 0 to n - 1), a named one from its
// choices, in the index subtype's direction. (Elements are stored from the low index up.)
function unconstrainedAggregate(E, e, expect, loc) {
  const desc = !!expect.idesc, mk = (lo, len, elems) => fold({
    k: 'arr', elems, t: { ...expect, unconstrained: false, left: desc ? lo + len - 1 : lo, right: desc ? lo : lo + len - 1, desc, lo, len },
  });
  if (e.items.every(i => !i.choices)) {
    const elems = e.items.map(i => bindExpr(E, i.value, expect.elem, loc)), lb = expect.ileft ?? 0;
    return mk(desc ? lb - elems.length + 1 : lb, elems.length, desc ? elems.reverse() : elems);
  }
  const at = new Map(), chosen = [];
  for (const it of e.items) {
    if (!it.choices) throw new ElabError('an aggregate mixes positional and named elements', loc);
    const val = bindExpr(E, it.value, expect.elem, loc);
    for (const ch of it.choices) {
      if (ch === 'others') throw new ElabError('aggregate with others needs a constrained target', loc);
      if (ch.range) {
        const r = evalRange(E, ch.range, expect.ix);
        if (!r.isNull && Math.abs(r.left - r.right) >= MAX_ELEMENTS) throw new ElabError(`array too large (${Math.abs(r.left - r.right) + 1} elements)`, loc);
        if (r.isNull) continue;
        chosen.push(spanOf(r));
        for (let i = Math.min(r.left, r.right); i <= Math.max(r.left, r.right); i++) at.set(i, val);
      } else { const i = V.toNum(constOf(E, bindExpr(E, ch, expect.ix, loc), loc)); chosen.push([i, i]); at.set(i, val); }
    }
  }
  onceEach(E, chosen, loc);
  if (!at.size) return mk(expect.ileft ?? 0, 0, []);
  const [lo, hi] = [...at.keys()].reduce(([a, b], i) => [Math.min(a, i), Math.max(b, i)], [Infinity, -Infinity]), len = hi - lo + 1;
  // (its elements within MAX_ELEMENTS, #3555)
  if (len > MAX_ELEMENTS) throw new ElabError(`array too large (${len} elements)`, loc);
  const elems = Array.from({ length: len }, (_, k) => at.get(lo + k));
  const gap = elems.findIndex(x => !x);
  if (gap >= 0) throw new ElabError(`aggregate has no element for index ${lo + gap}`, loc);
  return mk(lo, len, elems);
}

export function bindAggregate(E, e, expect, loc) {
  if (!expect) {
    // positional aggregate without context: concatenation
    if (e.items.every(i => !i.choices)) {
      const parts = e.items.map(i => bindExpr(E, i.value, BIT, loc));
      return fold({ k: 'cat', parts, t: vecT(parts.reduce((a, p) => a + p.t.w, 0)) });
    }
    throw new ElabError('cannot determine the type of the aggregate', loc);
  }
  if (expect.kind === 'str') {
    // a string aggregate ((others => ' '), ('a', 'b'), (1 => 'x', others => '.')) of constant
    // characters: its declared length, or as many characters as it lists (strings index from 1 here)
    const chars = [], chosen = [];
    let pos = 0, other = null;
    const ch = it => String.fromCharCode(V.toNum(constOf(E, bindExpr(E, it.value, CHAR, loc), loc)) & 255);
    for (const it of e.items) {
      if (!it.choices) { chars[pos++] = ch(it); continue; }
      for (const c of it.choices) {
        if (c === 'others') { other = ch(it); continue; }
        if (c.range) {
          const r = evalRange(E, c.range), hi = Math.max(r.left, r.right);
          if (r.isNull) continue;
          // (a string past MAX_BITS, 8 bits a character: #3555)
          if (8 * hi > MAX_BITS) throw new ElabError(widthMessage('the expression', 8 * hi), loc);
          const x = ch(it);
          chosen.push(spanOf(r));
          for (let i = Math.min(r.left, r.right); i <= hi; i++) chars[i - 1] = x;
          continue;
        }
        const i = V.toNum(constOf(E, bindExpr(E, c, null, loc), loc));
        chosen.push([i, i]);
        chars[i - 1] = ch(it);
      }
    }
    onceEach(E, chosen, loc);
    const n = expect.slen ?? chars.length;
    let str = '';
    for (let i = 0; i < n; i++) {
      if (chars[i] === undefined && other === null) throw new ElabError(`string aggregate: no value for character ${i + 1}`, loc);
      str += chars[i] ?? other;
    }
    return { k: 'str', value: str, t: expect.slen !== undefined ? expect : STR };
  }
  if (expect.kind === 'array' && expect.fields) {
    // record aggregate: positional and / or named (field => value, others => value)
    const F = expect.fields, slots = new Array(F.length).fill(null);
    let pos = 0;
    for (const it of e.items) {
      if (!it.choices) { if (pos < F.length) { slots[pos] = bindTo(E, it.value, F[pos].t, loc); pos++; } continue; }
      for (const ch of it.choices) {
        if (ch === 'others') { F.forEach((f, k) => { if (!slots[k]) slots[k] = bindTo(E, it.value, f.t, loc); }); continue; }
        const k = ch.op === 'ref' ? F.findIndex(f => f.name === ch.name) : -1;
        if (k < 0) throw new ElabError(`record has no field '${ch.name ?? '?'}'`, loc);
        if (slots[k] && E.lang === 'vhdl') throw new ElabError(`aggregate has two elements for field '${ch.name}'`, loc);
        slots[k] = bindTo(E, it.value, F[k].t, loc);
      }
    }
    // (a Verilog struct's, #9060: an integral member's value at its width and sign)
    const integ = t => t.kind === 'logic' || t.kind === 'int' || t.kind === 'integer';
    const fitV = (x, t) => (E.lang === 'verilog' && integ(t) && integ(x.t) && (x.t.w !== t.w || !!x.t.s !== !!t.s)
      ? (x.k === 'c' ? { k: 'c', val: V.resize(x.val, t.w, !!t.s), t } : { k: 'conv', a: x, ext: !!x.t.s, t }) : x);
    const elems = slots.map((x, k) => (x ? fitV(x, F[k].t) : { k: 'c', val: defaultValue(F[k].t, E.lang), t: F[k].t }));
    return fold({ k: 'arr', elems, t: expect });
  }
  if (expect.kind === 'array') {
    if (expect.unconstrained) return unconstrainedAggregate(E, e, expect, loc);
    const slots = new Array(expect.len).fill(null), chosen = [];
    let pos = 0;
    for (const it of e.items) {
      const val = bindTo(E, it.value, expect.elem, loc);
      if (!it.choices) {
        const idx = expect.desc ? expect.left - pos : expect.left + pos;
        pos++;
        if (idx - expect.lo >= 0 && idx - expect.lo < expect.len) slots[idx - expect.lo] = val;
        continue;
      }
      for (const ch of it.choices) {
        if (ch === 'others') { for (let k = 0; k < slots.length; k++) if (!slots[k]) slots[k] = val; }
        else if (ch.range) {
          const r = evalRange(E, ch.range, expect.ix);
          if (!r.isNull) chosen.push(spanOf(r));
          // (the array's elements only, #3555: a range past them is not walked)
          const hi = Math.min(Math.max(r.left, r.right), expect.lo + expect.len - 1);
          if (!r.isNull) for (let i = Math.max(Math.min(r.left, r.right), expect.lo); i <= hi; i++) slots[i - expect.lo] = val;
        } else {
          const i = V.toNum(constOf(E, bindExpr(E, ch, expect.ix, loc), loc)), k = i - expect.lo;
          chosen.push([i, i]);
          if (k >= 0 && k < expect.len) slots[k] = val;
        }
      }
    }
    onceEach(E, chosen, loc);
    const def = { k: 'c', val: defaultValue(expect.elem, E.lang), t: expect.elem };
    return fold({ k: 'arr', elems: slots.map(s => s || def), t: expect });
  }
  // vector aggregate
  const t = expect.unconstrained ? null : expect;
  if (!t) {
    if (e.items.every(i => !i.choices)) {
      const parts = e.items.map(i => bindExpr(E, i.value, BIT, loc));
      return fold({ k: 'cat', parts, t: vecT(parts.length) });
    }
    const own = ownVector(E, e.items, !!expect.s, loc);   // (its choices' range, #11617)
    if (!own) throw new ElabError('aggregate with others needs a constrained target', loc);
    const n = bindAggregate(E, e, own, loc);
    return { ...n, t: { ...n.t, left: own.left, right: own.right, desc: false } };
  }
  const w = t.w;
  // the bits each element gives, by bit position, [lo, hi, value] (a range of them one entry: #3555, no list of the
  // vector's bits), and the first others' value (the bits no element gives)
  const given = [], chosen = [];
  let others = null, pos = 0;
  for (const it of e.items) {
    const val = bindExpr(E, it.value, BIT, loc);
    if (!it.choices) {
      const p = bitpos(t, t.desc ? t.left - pos : t.left + pos);
      pos++;
      given.push([p, p, val]);
      continue;
    }
    for (const ch of it.choices) {
      if (ch === 'others') others ??= val;
      else if (ch.range) {
        const r = evalRange(E, ch.range);
        if (!r.isNull) { chosen.push(spanOf(r)); const a = bitpos(t, r.left), b = bitpos(t, r.right); given.push([Math.min(a, b), Math.max(a, b), val]); }
      } else { const i = V.toNum(constOf(E, bindExpr(E, ch, null, loc), loc)), p = bitpos(t, i); chosen.push([i, i]); given.push([p, p, val]); }
    }
  }
  onceEach(E, chosen, loc);
  // (a null array: no element; its choices are still bound, for their diagnostics)
  if (w === 0) return { k: 'c', val: V.mk(0, 0n, 0n, !!t.s), t: vecT(0, t.s) };
  const runs = bitRuns(given, w, others || { k: 'c', val: V.ZERO, t: BIT });
  if (runs.length === 1) return fold({ k: 'repl', count: { k: 'c', val: V.fromInt(w), t: INT }, a: runs[0][1], t: vecT(w, t.s) });
  // (a run of up to 64 bits: its bits one by one, as they were; a longer one replicated)
  const parts = runs.flatMap(([n, a]) => (n <= 64 ? new Array(n).fill(a) : [fold({ k: 'repl', count: { k: 'c', val: V.fromInt(n), t: INT }, a, t: vecT(n) })]));
  return fold({ k: 'cat', parts, t: { ...vecT(w, t.s) } });
}

// The bits of a vector aggregate, from its most significant: [n, value] for each run of n bits of one value. given:
// [lo, hi, value] by bit position (a later one over an earlier one; one outside the vector ignored), the other bits
// fill's. In the time of the elements, not the bits (#3555): the positions where a value starts or ends cut the
// vector into segments, each given the value of the last element over it (from the last, each segment once).
function bitRuns(given, w, fill) {
  const cuts = [...new Set([0, w, ...given.flatMap(([lo, hi]) => [Math.max(0, lo), Math.min(w, hi + 1)])])].filter(c => c >= 0 && c <= w).sort((a, b) => a - b);
  const seg = new Map(cuts.map((c, k) => [c, k]));
  const val = new Array(cuts.length - 1).fill(null);
  const next = cuts.map((_, k) => k);   // (the first segment from k not yet given a value: path-halving)
  const free = k => { while (next[k] !== k) { next[k] = next[next[k]]; k = next[k]; } return k; };
  for (let g = given.length - 1; g >= 0; g--) {
    const [lo, hi, v] = given[g];
    if (hi < 0 || lo >= w) continue;
    const end = seg.get(Math.min(w, hi + 1));
    for (let k = free(seg.get(Math.max(0, lo))); k < end; k = free(k)) { val[k] = v; next[k] = k + 1; }
  }
  const runs = [];
  for (let k = val.length - 1; k >= 0; k--) {
    const v = val[k] || fill, n = cuts[k + 1] - cuts[k];
    if (runs.length && runs[runs.length - 1][1] === v) runs[runs.length - 1][0] += n; else runs.push([n, v]);
  }
  return runs;
}
