// Silinx HLS (#2249): the memory of a partitioned array (core/c-partition.js) each access of a pipelined loop is in, proved
// when the loop is made, its inner loops of constant count unrolled: then a loop as a matrix product's reads its row and its
// column in one state, a memory each, as Vitis HLS's. An index is taken as a sum of variables times constants and a
// constant, an inner loop's counter its value in each iteration:
//   complete          the index a constant
//   cyclic factor=N   every variable's factor a multiple of N: the constant modulo N
//   block of S        the index's range within one block: the accesses every iteration makes are inside the array (one
//                     outside it has no meaning in C), so A[0 * 16 + j] and A[15 * 16 + j] of A[256] say 0 <= j < 16; the
//                     variables of the index written nowhere in the loop
// One access not proved, or proved outside the array, and the loop is made as before (null): an access a state. A proved
// one is replaced by the access of its memory, so what follows (core/c-pipe-sched.js) sees plain memories.
// A memory of wide words (core/c-reshape.js's, #2454) the same: every variable's factor a multiple of the word's N elements
// proves the element's slice, so an iteration's accesses to one word are one access (core/c-agg-mem.js holds the word).
// Isomorphic ES module: no DOM and no Node APIs.
//
//   bankProofMethods: SeqFlow's (core/c-fsmd.js)
//     bankLoop(s)   the loop s with its partitioned arrays' accesses each on its memory, the inner loops with one unrolled
//                   (those, bankInner's, for the report); or null
//     bankGain(s)   whether an iteration of it all at once takes fewer states than its inner loop's accesses one by one
import { loopPragma } from './c-pragma.js';
import { INT } from './c-types.js';

// (the statements an unrolled body may have: above it the loop is made as before, a state an access)
const MAX_COPIES = 1024;

const isLoop = (s) => s && (s.kind === 'for' || s.kind === 'while' || s.kind === 'do');
const kids = (x) => Object.entries(x).filter(([k]) => k !== 'loc' && k !== 'type').map(([, v]) => v);
const walk = (x, f) => {
  if (!x || typeof x !== 'object') return;
  if (Array.isArray(x)) { x.forEach((y) => walk(y, f)); return; }
  if (f(x) !== false) kids(x).forEach((v) => walk(v, f));
};
const map = (x, f) => {
  if (!x || typeof x !== 'object') return x;
  if (Array.isArray(x)) return x.map((y) => map(y, f));
  const made = f(x);
  if (made !== undefined) return made;
  const y = { ...x };
  for (const [k, v] of Object.entries(x)) if (k !== 'loc' && k !== 'type') y[k] = map(v, f);
  return y;
};
const num = (v, loc) => ({ kind: 'num', value: BigInt(v), text: String(v), loc });
const bin = (op, l, r, loc) => ({ kind: 'binary', op, l, r, loc });
const target = (n) => (n.kind === 'assign' ? n.l : n.kind === 'postfix' || (n.kind === 'unary' && ['++', '--', '&'].includes(n.op)) ? n.e : null);
/** The variables a statement writes (or whose address it takes), an array's by its name; null: a call may write any. */
function writes(x) {
  const out = new Set();
  let any = false;
  walk(x, (n) => {
    if (n.kind === 'call') any = true;
    if (n.kind === 'decl') for (const v of n.vars) out.add(v.name);
    let t = target(n);
    while (t && t.kind !== 'id') t = t.e;
    if (t) out.add(t.name);
  });
  return any ? null : out;
}

/** A memory of words of several elements each (a reshaped array, a struct's member array): its elements a word, or 0. */
const wordOf = (slot) => (slot?.kind === 'mem' && slot.group && slot.field?.k > 1 && !slot.field.block ? slot.field.k : 0);
const apart = (slot) => !!slot?.banks || wordOf(slot) > 0;
/** Nested blocks made one list (each local has a name of its own by now), so that a word is held across them. */
const flat = (x) => (x?.kind === 'block' ? { ...x, items: x.items.flatMap((y) => { const z = flat(y); return z?.kind === 'block' ? z.items : [z]; }) } : x);

export const bankProofMethods = {
  /** An array of several memories, or of wide words, named in x (an access already proved apart). */
  hasBanks(x) { let hit = false; walk(x, (n) => { if (n.kind === 'index' && n.word) { hit ||= this.hasBanks(n.i); return false; } if (n.kind === 'id' && apart(this.slots.get(n.name))) hit = true; return !hit; }); return hit; },
  /** An index as { c, terms: Map variable -> factor, u: a constant in it may be unsigned }, else null. Its arithmetic is exact
   *  (C's signed overflow has no meaning, a narrower variable is an int in it), or modulo 2^32 with an unsigned constant. */
  linear(e) {
    if (e.kind === 'paren') return this.linear(e.e);
    const k = this.constOf(e, INT);
    if (k !== null && k !== undefined) {
      let u = false;
      walk(e, (n) => { if (n.kind === 'num' ? n.unsigned || BigInt(n.value) >= 1n << 31n : !['binary', 'paren', 'unary'].includes(n.kind)) u = true; });
      return { c: Number(k), terms: new Map(), u };
    }
    if (e.kind === 'id') {
      const t = this.slots.get(e.name)?.t;
      return t && !t.fx && !t.fl && (t.s || t.w < 32) ? { c: 0, terms: new Map([[e.name, 1]]) } : null;
    }
    if (e.kind !== 'binary' || !['+', '-', '*'].includes(e.op)) return null;
    const a = this.linear(e.l), b = this.linear(e.r);
    if (!a || !b) return null;
    const u = !!(a.u || b.u);   // (an unsigned constant: arithmetic modulo 2^32, not exact)
    const scale = (x, by) => ({ u, c: x.c * by, terms: new Map([...x.terms].map(([n, f]) => [n, f * by])) });
    if (e.op === '*') return !a.terms.size ? scale(b, a.c) : !b.terms.size ? scale(a, b.c) : null;
    const r = e.op === '-' ? scale(b, -1) : b, terms = new Map(a.terms);
    for (const [n, f] of r.terms) terms.set(n, (terms.get(n) ?? 0) + f);
    for (const [n, f] of terms) if (!f) terms.delete(n);
    return { u, c: a.c + r.c, terms };
  },
  /** The values of a loop's counter, an iteration each, when its body does not write it; else null (`more`: nor may it wrap in as
   *  many iterations past the last). */
  counterValues(l, more = 0) {
    const n = this.tripOf(l), st = l.step;
    const v = l.init?.kind === 'decl' && l.init.vars.length === 1 ? { name: l.init.vars[0].name, e: l.init.vars[0].init }
      : l.init?.kind === 'expr' && l.init.e.kind === 'assign' && l.init.e.op === '=' && l.init.e.l.kind === 'id' ? { name: l.init.e.l.name, e: l.init.e.r } : null;
    if (!v?.e || !st || n === null) return null;
    const t = this.slots.get(v.name)?.t;
    const from = this.constOf(v.e, INT), t1 = target(st);
    if (!t || t.fx || t.fl || !(t.s || t.w < 32) || from === null || from === undefined || t1?.kind !== 'id' || t1.name !== v.name) return null;
    const by = st.kind === 'assign' ? (['+=', '-='].includes(st.op) ? this.constOf(st.r, INT) : null) : 1n;
    if (by === null || by === undefined || writes(l.body)?.has(v.name) !== false) return null;
    const d = Number(by) * (st.op === '-=' || st.op === '--' ? -1 : 1);
    const last = Number(from) + d * (n + more), half = 2 ** (t.w - (t.s ? 1 : 0));
    if (Math.max(Number(from), last) >= half || Math.min(Number(from), last) < (t.s ? -half : 0)) return null;   // (a counter that wraps)
    return { name: v.name, at: Array.from({ length: n }, (_, k) => Number(from) + d * k) };
  },
  /** The body with its inner loops' iterations one after the other, their counters' values in the indices of the partitioned
   *  arrays; null when it is too long, or a loop's count is no constant. */
  bankCopies(x, loops, room = { left: MAX_COPIES }) {
    let ok = true, hasGoto = false;
    walk(x, (n) => { if (n.kind === 'goto') hasGoto = true; });
    const inIndex = (y, v, k) => map(y, (n) => (n.kind === 'index' && n.e.kind === 'id' && apart(this.slots.get(n.e.name))
      ? map(n, (m) => (m.kind === 'id' && m.name === v ? num(k, m.loc) : undefined)) : undefined));
    const go = (y) => map(y, (l) => {
      if (l.kind === 'label' && !hasGoto) return go(isLoop(l.stmt) ? { ...l.stmt, label: l.name } : l.stmt);   // (a loop's name: the report's)
      if (!isLoop(l) || !this.hasBanks(l)) return undefined;
      const n = l.kind === 'for' ? this.tripOf(l) : null;
      if (n === null || (room.left -= n) < 0 || !ok) { ok = false; return l; }
      loops.set(`${l.loc.line}:${l.loc.col}`, l);
      const cv = this.counterValues(l), step = l.step ? [{ kind: 'expr', e: l.step, loc: l.loc }] : [];
      const items = l.init ? [l.init] : [];
      for (let k = 0; k < n && ok; k++) items.push(go(cv ? inIndex(l.body, cv.name, cv.at[k]) : l.body), ...step);
      return { kind: 'block', items, loc: l.loc };
    });
    const made = go(x);
    return ok ? made : null;
  },
  /** The dimension's index of an access of a partitioned array, and the variables' sum it is of (its key). */
  bankIndex(n) {
    const mem = this.slots.get(n.e.name), x = mem.banks ? (n.idx ?? [n.i])[mem.plan.d] : n.i, lin = this.linear(x);
    return { mem, lin, key: lin && `${mem.name}:${[...lin.terms].sort(([a], [b]) => (a < b ? -1 : 1)).map(([v, f]) => `${f}*${v}`).join('+')}` };
  },
  /** The constants' least and most, for each sum of variables, of the accesses every iteration of the body makes. */
  bankRanges(body) {
    const out = new Map();
    let jump = false;
    walk(body, (n) => { if (['break', 'continue', 'return', 'goto'].includes(n.kind)) jump = true; });
    if (jump) return out;
    const see = (n) => {
      if (['if', 'cond', 'switch', 'call', 'sizeof'].includes(n.kind) || isLoop(n) || (n.kind === 'unary' && n.op === '&') || (n.kind === 'binary' && (n.op === '&&' || n.op === '||'))) return false;
      if (n.kind === 'index' && n.e.kind === 'id' && apart(this.slots.get(n.e.name))) {
        const { lin, key } = this.bankIndex(n);
        if (lin) { const r = out.get(key); out.set(key, r ? [Math.min(r[0], lin.c), Math.max(r[1], lin.c)] : [lin.c, lin.c]); }
      }
      return true;
    };
    walk(body, see);
    return out;
  },
  /** The access n of its memory, proved; else null. */
  provenBank(n, ranges, written) {
    const { mem, lin, key } = this.bankIndex(n);
    if (!lin) return null;
    const N = wordOf(mem) || mem.plan.N, loc = n.loc, at = (c) => ((c % N) + N) % N;
    const sum = (terms, c) => {
      let e = null;
      for (const [v, f] of terms) { const id = { kind: 'id', name: v, loc }, t = f === 1 ? id : bin('*', id, num(f, loc), loc); e = e ? bin('+', e, t, loc) : t; }
      return !e ? num(c, loc) : c ? bin('+', e, num(c, loc), loc) : e;
    };
    const whole = [...lin.terms.values()].every((f) => f % N === 0) && (!lin.terms.size || !lin.u || (N & (N - 1)) === 0);
    const over = () => sum([...lin.terms].map(([v, f]) => [v, f / N]), Math.floor(lin.c / N));
    // (a wide word's element: word * N + slice, as core/c-agg-mem.js's wordIndex takes it)
    if (!mem.banks) return whole && (lin.terms.size || lin.c >= 0) ? { ...n, i: bin('+', bin('*', over(), num(N, loc), loc), num(at(lin.c), loc), loc), word: true } : null;
    const { type, d, size, ds } = mem.plan;
    let bank = null, rest = null;
    if (type === 'complete') { if (!lin.terms.size) { bank = lin.c; rest = num(0, loc); } }
    else if (type === 'cyclic') {
      if (whole) {
        bank = !lin.terms.size && lin.c < 0 ? -1 : at(lin.c);
        rest = over();
      }
    } else {
      const r = !lin.terms.size ? [0, 0] : [...lin.terms.keys()].every((v) => written && !written.has(v)) && ranges.has(key) ? [-ranges.get(key)[0], ds[d] - 1 - ranges.get(key)[1]] : null;
      if (r) {
        const lo = Math.floor((r[0] + lin.c) / size), hi = Math.floor((r[1] + lin.c) / size);
        if (r[0] <= r[1] && lo === hi) { bank = lo; rest = sum(lin.terms, lin.c - lo * size); }
      }
    }
    if (bank === null || bank < 0 || bank >= N) return null;
    const idx = (n.idx ?? [n.i]).map((x, k) => (k === d ? rest : x));
    let i = null;
    ds.forEach((len, k) => {
      const of = k === d ? size : len, zero = idx[k].kind === 'num' && idx[k].value === 0n;
      i = i === null || (i.kind === 'num' && i.value === 0n) ? idx[k] : zero ? bin('*', i, num(of, loc), loc) : bin('+', of === 1 ? i : bin('*', i, num(of, loc), loc), idx[k], loc);
    });
    return { kind: 'index', e: { kind: 'id', name: mem.banks[bank], loc: n.e.loc }, i, loc };
  },
  bankLoop(s) {
    if (!this.hasBanks(s.body) || s.kind === 'do' || this.hasBanks(s.cond) || this.hasBanks(s.step)) return null;
    const memo = (this.bankLoops ||= new Map());
    if (memo.has(s)) return memo.get(s);
    const loops = new Map();
    let body = this.flatJump(s.body) ? null : this.bankCopies(s.body, loops);
    if (body) {
      const ranges = this.bankRanges(body), written = writes(body);
      let ok = true;
      const go = (y) => map(y, (n) => {
        if (n.kind !== 'index' || n.e.kind !== 'id' || !apart(this.slots.get(n.e.name))) return undefined;
        const one = this.provenBank(n, ranges, written);
        if (!one) { ok = false; return n; }
        return { ...one, i: go(one.i) };
      });
      const made = go(body);
      let words = false;
      walk(made, (n) => { words ||= !!n.word; });
      body = !ok || this.hasBanks(made) ? null : words ? flat(made) : made;
    }
    const out = body && { ...s, body };
    memo.set(s, out);
    if (out) (this.bankInner ||= new Map()).set(out, [...loops.values()]);
    return out;
  },
  /** The loop as bankLoop makes it, when a pipeline of stages can be made of it (core/c-pipe-sched.js); else null. */
  bankPiped(s) {
    if (this.banksApart === false || this.hasFifo(s)) return null;   // (more multipliers than the device's: core/c-schedule.js)
    if (this.banksApart === 'pragma' && !loopPragma(s, 'PIPELINE')) return null;   // (only those pipelined by their pragma, #2454)
    const b = this.bankLoop(s);
    return b && !this.pipeFullWhy(b, false, true) && !this.pipeBodyWhy(b) ? b : null;
  },
  /** Whether its iterations unrolled gain: the accesses of its busiest memory, each index once, fewer than its inner loops'
   *  iterations (else the inner loop pipelined alone is as fast, with one copy of its operations). */
  bankGain(s) {
    const b = this.bankPiped(s), at = new Map();
    if (!b) return false;
    const text = (x) => (x.kind === 'id' ? x.name : x.kind === 'num' ? String(x.value) : `(${x.kind} ${x.op ?? ''} ${kids(x).filter((y) => y && typeof y === 'object').map(text).join(' ')})`);
    walk(b.body, (n) => { if (this.isMem(n)) at.set(n.e.name, (at.get(n.e.name) || new Set()).add(text(n.word ? n.i.l : n.i))); });
    let trips = 0;
    for (const l of this.bankInner.get(b)) trips += this.tripOf(l);
    return Math.max(0, ...[...at.values()].map((x) => x.size)) < trips;
  },
};
