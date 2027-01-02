// Aggregates (#11599: out of elab-expr.js): VHDL's (…) and a Verilog assignment pattern's values bound for the type
// expected: a string's, a record's, an array's, one of an unconstrained array (its bounds from its choices), a vector's (runs of
// bits of one value). elab-expr.js binds the elements and calls this module for the aggregate (the two, and elab-call.js, only call each other).
import * as V from './values.js';
import { bitpos } from './interp.js';
import { MAX_BITS, MAX_ELEMENTS, widthMessage } from './util.js';
import { BIT, CHAR, ElabError, INT, STR, constOf, defaultValue, evalRange, fold, vecT } from './elaborate.js';
import { nest, ownVector, turnTo } from './elab-call.js';
import { bindExpr, bindTo } from './elab-expr.js';
import { concatNode, hasLength, noLength } from './elab-sign.js';
import { lengthFits } from './elab-bounds.js';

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

// VHDL-2008 (IEEE 1076-2008, 9.3.3.3; #11965): what a VHDL aggregate gives may be a part of its array, a value of the array's own type and
// not of its elements', in its place or for a range of indexes as long: (v, h), (7 downto 4 => v, others => '0'). (VHDL-93's
// refusal of it is the type check's, core/vhdl-types*.js.)
export const isPart = (E, n, t) => E.lang === 'vhdl' && (t.kind === 'array' ? n.t.kind === 'array' && nest(n.t) === nest(t) : n.t.kind === 'logic' && (n.t.w !== 1 || hasLength(n) || !!n.t.moving));
function partLength(n, loc) {
  if (n.t.moving || hasLength(n)) noLength('aggregate', loc);
  return n.t.kind === 'array' ? n.t.len : n.t.w;
}
const badLength = (n, len, loc) => { throw new ElabError(`aggregate has a part of ${n} element${n === 1 ? '' : 's'} for a range of ${len}`, loc); };
const wrongLength = (n, len, loc) => { throw new ElabError(`aggregate of ${n} element${n === 1 ? '' : 's'} for an array of ${len}`, loc); };
const onePlace = loc => { throw new ElabError('aggregate gives an array to one element: give one of its elements, as in v(0), or, in VHDL-2008, give it to a range of as many indexes, 7 downto 4 => v', loc); };
// the k-th element, from the left, of the array n
const partElem = (n, k) => {
  const { t } = n, i = t.desc ? t.left - k : t.left + k;
  return n.k === 'arr' ? n.elems[i - t.lo] : fold({ k: 'elem', base: n, index: { k: 'c', val: V.fromInt(i), t: INT }, t: t.elem });
};
// the vector n as one of the sign s
const ofSign = (n, s) => (!!n.t.s === !!s ? n : { ...n, ...(n.k === 'c' && { val: V.withSign(n.val, !!s) }), t: { ...n.t, s: !!s } });
// the array of the type t of positional elements and parts (an array's evaluated once each), as & joins them
const joined = (vals, rows, t, loc) => fold({ k: 'acat', parts: vals, rows, t, loc });

// The direction of a named aggregate with no bounds of its own is that of a part's range, whether it goes down, null with no part
// (IEEE 1076-2008, 9.3.3.3): (0 => e, 2 downto 1 => p) is (2 downto 0). part(k): whether the k-th item's value is one.
function partsDesc(E, items, part, ix) {
  for (const [k, it] of items.entries()) for (const c of it.choices ?? []) if (c.range && part(k)) return !!evalRange(E, c.range, ix).desc;
  return null;
}

// the parser's x bound as an aggregate's element or a record's field of type t, whose length is told when it is not t's (#12016)
function elementOf(E, x, t, loc) {
  const n = bindTo(E, x, t, loc);
  if (!t.unconstrained) lengthFits(E, t, n, x.loc ?? loc);
  return n;
}

// An aggregate of an unconstrained array type takes its bounds (IEEE 1076-2008 9.3.3.3, #2548): a positional one
// from the index subtype's left bound in its direction (`natural range <>`: 0 to n - 1), a named one from its
// choices, in the index subtype's direction. (Elements are stored from the low index up.)
function unconstrainedAggregate(E, e, expect, loc) {
  let desc = !!expect.idesc;
  const mk = (lo, len, elems) => fold({
    k: 'arr', elems, t: { ...expect, unconstrained: false, left: desc ? lo + len - 1 : lo, right: desc ? lo : lo + len - 1, desc, lo, len },
  });
  if (e.items.every(i => !i.choices)) {
    const elems = e.items.map(i => elementOf(E, i.value, expect.elem, loc)), lb = expect.ileft ?? 0, rows = elems.map(x => isPart(E, x, expect));
    if (rows.includes(true)) {
      const { t } = mk(0, elems.reduce((a, x, k) => a + (rows[k] ? x.t.len : 1), 0), []), lo = desc ? lb - t.len + 1 : lb;
      return joined(elems, rows, { ...t, lo, left: desc ? lb : lo, right: desc ? lo : lo + t.len - 1 }, loc);
    }
    return mk(desc ? lb - elems.length + 1 : lb, elems.length, desc ? elems.reverse() : elems);
  }
  const at = new Map(), chosen = [];
  if (e.items.some(it => !it.choices)) throw new ElabError('an aggregate mixes positional and named elements', loc);
  const vals = e.items.map(it => elementOf(E, it.value, expect.elem, loc)), parts = vals.map(n => isPart(E, n, expect));
  desc = partsDesc(E, e.items, k => parts[k], expect.ix) ?? desc;
  for (const [k, it] of e.items.entries()) {
    const val = vals[k], part = parts[k];
    for (const ch of it.choices) {
      if (part && ch === 'others') onePlace(loc);
      if (ch === 'others') throw new ElabError('aggregate with others needs a constrained target', loc);
      if (ch.range) {
        const r = evalRange(E, ch.range, expect.ix);
        if (!r.isNull && Math.abs(r.left - r.right) >= MAX_ELEMENTS) throw new ElabError(`array too large (${Math.abs(r.left - r.right) + 1} elements)`, loc);
        if (r.isNull) continue;
        chosen.push(spanOf(r));
        const [a, b] = spanOf(r);
        if (part && val.t.len !== b - a + 1) badLength(val.t.len, b - a + 1, loc);
        for (let i = a; i <= b; i++) at.set(i, part ? partElem(val, desc ? b - i : i - a) : val);
      } else { const i = V.toNum(constOf(E, bindExpr(E, ch, expect.ix, loc), loc)); if (part) onePlace(loc); chosen.push([i, i]); at.set(i, val); }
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
    const node = it => bindExpr(E, it.value, CHAR, loc), ch = n => String.fromCharCode(V.toNum(constOf(E, n, loc)) & 255);
    // (a string of its own, VHDL-2008's part: its text, of other than one character)
    const text = n => {
      const v = E.lang !== 'vhdl' ? null : n.k === 'str' ? n.value : n.k === 'strcat' && n.parts.every(p => p.k === 'str') ? n.parts.map(p => p.value).join('') : null;
      return v?.length === 1 ? null : v;
    };
    for (const it of e.items) {
      const n = node(it), own = text(n);
      if (!it.choices) { for (const x of own ?? ch(n)) chars[pos++] = x; continue; }
      for (const c of it.choices) {
        if (own !== null && !c.range) onePlace(loc);
        if (c === 'others') { other = ch(n); continue; }
        if (c.range) {
          const r = evalRange(E, c.range), hi = Math.max(r.left, r.right);
          if (r.isNull) continue;
          // (a string past MAX_BITS, 8 bits a character: #3555)
          if (8 * hi > MAX_BITS) throw new ElabError(widthMessage('the expression', 8 * hi), loc);
          const [lo] = spanOf(r), x = own ?? ch(n);
          chosen.push([lo, hi]);
          if (own !== null && own.length !== hi - lo + 1) badLength(own.length, hi - lo + 1, loc);
          for (let i = lo; i <= hi; i++) chars[i - 1] = own === null ? x : own[i - lo];
          continue;
        }
        const i = V.toNum(constOf(E, bindExpr(E, c, null, loc), loc));
        chosen.push([i, i]);
        chars[i - 1] = ch(n);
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
      if (!it.choices) { if (pos < F.length) { slots[pos] = elementOf(E, it.value, F[pos].t, loc); pos++; } continue; }
      for (const ch of it.choices) {
        if (ch === 'others') { F.forEach((f, k) => { if (!slots[k]) slots[k] = elementOf(E, it.value, f.t, loc); }); continue; }
        const k = ch.op === 'ref' ? F.findIndex(f => f.name === ch.name) : -1;
        if (k < 0) throw new ElabError(`record has no field '${ch.name ?? '?'}'`, loc);
        if (slots[k] && E.lang === 'vhdl') throw new ElabError(`aggregate has two elements for field '${ch.name}'`, loc);
        slots[k] = elementOf(E, it.value, F[k].t, loc);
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
    const slots = new Array(expect.len).fill(null), chosen = [], bound = e.items.map(it => elementOf(E, it.value, expect.elem, loc)), rows = bound.map(x => isPart(E, x, expect));
    const vals = bound.map((x, k) => (rows[k] ? turnTo(x, { ...x.t, elem: expect.elem }) : x));   // (a part's elements as the array's own)
    if (rows.includes(true) && e.items.every(it => !it.choices)) {
      const len = vals.reduce((a, x, k) => a + (rows[k] ? x.t.len : 1), 0);
      if (len !== expect.len) wrongLength(len, expect.len, loc);
      return joined(vals, rows, expect, loc);
    }
    let pos = 0;
    for (const [n, it] of e.items.entries()) {
      const val = vals[n];
      if (!it.choices) {
        const len = rows[n] ? val.t.len : 1;
        if (rows[n] && pos + len > expect.len) wrongLength(pos + len, expect.len, loc);
        for (let k = 0; k < len; k++, pos++) {
          const idx = expect.desc ? expect.left - pos : expect.left + pos;
          if (idx - expect.lo >= 0 && idx - expect.lo < expect.len) slots[idx - expect.lo] = rows[n] ? partElem(val, k) : val;
        }
        continue;
      }
      for (const ch of it.choices) {
        if (rows[n] && ch === 'others') onePlace(loc);
        if (ch === 'others') { for (let k = 0; k < slots.length; k++) if (!slots[k]) slots[k] = val; }
        else if (ch.range) {
          const r = evalRange(E, ch.range, expect.ix);
          if (!r.isNull) chosen.push(spanOf(r));
          // (the array's elements only, #3555: a range past them is not walked)
          const hi = Math.min(Math.max(r.left, r.right), expect.lo + expect.len - 1), [a, b] = spanOf(r);
          if (rows[n] && val.t.len !== (r.isNull ? 0 : b - a + 1)) badLength(val.t.len, r.isNull ? 0 : b - a + 1, loc);
          if (!r.isNull) for (let i = Math.max(a, expect.lo); i <= hi; i++) slots[i - expect.lo] = rows[n] ? partElem(val, expect.desc ? b - i : i - a) : val;
        } else {
          const i = V.toNum(constOf(E, bindExpr(E, ch, expect.ix, loc), loc)), k = i - expect.lo;
          if (rows[n]) onePlace(loc);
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
      if (parts.some(x => isPart(E, x, BIT))) return ofSign(concatNode(parts), expect.s);
      return fold({ k: 'cat', parts, t: vecT(parts.length, expect.s) });
    }
    const own = ownVector(E, e.items, !!expect.s, loc);   // (its choices' range, #11617)
    if (!own) throw new ElabError('aggregate with others needs a constrained target', loc);
    const down = partsDesc(E, e.items, k => isPart(E, bindExpr(E, e.items[k].value, BIT, loc), BIT), null), to = down ? { ...own, left: own.right, right: own.left, desc: true } : own;
    const n = bindAggregate(E, e, to, loc);
    return { ...n, t: { ...n.t, left: to.left, right: to.right, desc: !!down } };
  }
  const w = t.w;
  // the bits each element gives, by bit position, [lo, hi, value] (a range of them one entry: #3555, no list of the
  // vector's bits), and the first others' value (the bits no element gives)
  const given = [], chosen = [];
  let others = null, pos = 0;
  const vals = e.items.map(it => bindExpr(E, it.value, BIT, loc)), rows = vals.map(x => isPart(E, x, t)), whole = new Set();
  if (rows.includes(true) && e.items.every(it => !it.choices)) {
    const n = concatNode(vals);
    if (!hasLength(n) && !vals.some(x => x.t.moving) && n.t.w !== w) wrongLength(n.t.w, w, loc);
    return ofSign(n, t.s);
  }
  // (a part, at the bits lo to hi: a node of its own for each place)
  const place = (val, lo, hi) => { const n = partLength(val, loc); if (n !== hi - lo + 1) badLength(n, hi - lo + 1, loc); if (n) { const x = { ...val }; whole.add(x); given.push([lo, hi, x]); } };
  for (const [n, it] of e.items.entries()) {
    const val = vals[n];
    if (!it.choices) {
      if (rows[n]) {
        const len = partLength(val, loc);
        if (pos + len > w) wrongLength(pos + len, w, loc);
        place(val, w - pos - len, w - pos - 1);
        pos += len;
        continue;
      }
      const p = bitpos(t, t.desc ? t.left - pos : t.left + pos);
      pos++;
      given.push([p, p, val]);
      continue;
    }
    for (const ch of it.choices) {
      if (rows[n] && ch === 'others') onePlace(loc);
      if (ch === 'others') others ??= val;
      else if (ch.range) {
        const r = evalRange(E, ch.range), a = bitpos(t, r.left), b = bitpos(t, r.right), at = [Math.min(a, b), Math.max(a, b)];
        if (!r.isNull) chosen.push(spanOf(r));
        if (rows[n]) place(val, ...(r.isNull ? [0, -1] : at)); else if (!r.isNull) given.push([...at, val]);
      } else { const i = V.toNum(constOf(E, bindExpr(E, ch, null, loc), loc)), p = bitpos(t, i); if (rows[n]) onePlace(loc); chosen.push([i, i]); given.push([p, p, val]); }
    }
  }
  onceEach(E, chosen, loc);
  // (a null array: no element; its choices are still bound, for their diagnostics)
  if (w === 0) return { k: 'c', val: V.mk(0, 0n, 0n, !!t.s), t: vecT(0, t.s) };
  const runs = bitRuns(given, w, others || { k: 'c', val: V.ZERO, t: BIT });
  for (const [n, a] of runs) if (whole.has(a) && n !== a.t.w) wrongLength(a.t.w, n, loc);   // (a part past the vector's bounds)
  if (runs.length === 1 && whole.has(runs[0][1])) { const [[, x]] = runs; return !!x.t.s === !!t.s ? x : fold({ k: 'conv', a: x, ext: false, t: vecT(w, t.s) }); }
  if (runs.length === 1) return fold({ k: 'repl', count: { k: 'c', val: V.fromInt(w), t: INT }, a: runs[0][1], t: vecT(w, t.s) });
  // (a run of up to 64 bits: its bits one by one, as they were; a longer one replicated)
  const parts = runs.flatMap(([n, a]) => (whole.has(a) ? [a] : n <= 64 ? new Array(n).fill(a) : [fold({ k: 'repl', count: { k: 'c', val: V.fromInt(n), t: INT }, a, t: vecT(n) })]));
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
