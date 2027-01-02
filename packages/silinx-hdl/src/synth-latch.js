// The variables of a combinational process that keep their value and are read in it after they are assigned (#10745):
//   if en = '1' then r := d; end if;  q <= r;
// Yosys makes r a latch, but takes what else reads r in that process from the latch's data, not from the latch (its
// proc_dlatch): q followed d. Such a variable's kept value is written in a block of its own, and the process works on a copy
// that starts at it. Here: which ones they are, by going through the process's statements, its loops of constant bounds turn
// by turn; the others are left as they are (one assigned on every path, or not read after its assignments).
import { sliceOf } from './synth-slice.js';
import * as V from './values.js';
import { bitpos, caseHit, evalE, opposed, psliceLo } from './interp.js';
import { collectRW, walk } from './bound-walk.js';
import { movesItself } from './synth-for.js';
import { leaves } from './synth-leave.js';
import { sameExpr } from './synth-verilog.js';

const MAX_STEPS = 100000, MAX_WORDS = 4096;
const all = n => (1n << BigInt(n)) - 1n;
const OPS = new Set(['+', '-', '*', '<', '<=', '>', '>=', '==', '!=']);   // (the operators of a loop's bounds whose value is worked out)
const HELD = new Set(['logic', 'int', 'bool', 'enum']);   // (the types whose value is one number)
/** Whether a Verilog expression, worked out at a greater width, has no value that its own width w does not hold: s & m, not s + 1. */
export const holds = (n, w) => {
  if (n.k === 'cond') return holds(n.a, w) && holds(n.b, w);
  if (n.k === 'un' && (n.o === '~' || n.o === '-')) return n.o === '~' && n.es && holds(n.a, w);
  // (an operation on constants, 2'd2 + 2'd3, is its value at the greater width, 5, beside its own width)
  if (n.k === 'c' && typeof n.val.v === 'bigint' && !n.val.x) { const v = V.toBig(n.val); return v === (n.val.s ? BigInt.asIntN(w, v) : BigInt.asUintN(w, v)); }
  if (n.k !== 'bin' || n.ew === undefined) return n.t.w <= w;
  if (n.o === '&' && !n.es) return holds(n.a, w) || holds(n.b, w);
  if (['&', '|', '^'].includes(n.o)) return holds(n.a, w) && holds(n.b, w);
  return (n.o === '>>>' || (!n.es && ['>>', '/', '%'].includes(n.o))) && holds(n.a, w);
};
const isVar = n => n?.k === 'sig' || n?.k === 'loc';

/** The object a target or a value is a part of: its node, a signal's or a variable's; null for others. */
const rootOf = n => { while (n?.base) n = n.base; return isVar(n) ? n : null; };
// what tells an object: its signal, or its slot of the process's frame (null: an inlined procedure's own)
const keyOf = n => (n.k === 'sig' ? n.sig : n.up == null ? n.i : null);
/** The values that the ways through value's ?: give, where one of them may be the object L itself (b <= d when g = '1' else b;): L, and
 *  the others as they are; null when none is. With no recursion, for a chain of thousands of ?: (#3375). */
function waysOf(value, L) {
  const all = [{ v: value, up: null, own: false }];
  for (const x of all) {
    const { v } = x, inner = v.k === 'cond' ? [v.a, v.b] : v.k === 'conv' && v.t.w === v.a.t.w ? [v.a] : [];
    if (sameExpr(v, L)) for (let y = x; y && !y.own; y = y.up) y.own = true;
    else for (const a of inner) all.push({ v: a, up: x, own: false });
  }
  return all[0].own ? all.filter(x => (x.own ? sameExpr(x.v, L) : x.up.own)).map(x => x.v) : null;
}

/** What the function fn, and those it calls, touch outside themselves: { writes, vars }, whether anything is written, and the slots of the
 *  process's variables that are read. */
function touchedBy(fn, seen = new Set()) {
  const out = { writes: false, vars: new Set() };
  if (!fn?.body || seen.has(fn)) return out;
  seen.add(fn);
  const outer = L => (L.k === 'cat' ? L.parts.some(outer) : (n => n && (n.k === 'sig' || n.up != null))(rootOf(L)));
  walk(fn.body, x => {
    if (x.k === 'asg' && outer(x.target)) out.writes = true;
    if (x.outTargets?.some(L => L && outer(L))) out.writes = true;
    if (x.k === 'loc' && x.up === 0) out.vars.add(x.i);
    if (x.k === 'call' || x.k === 'task') { const of = touchedBy(x.fn, seen); out.writes ||= of.writes; for (const i of of.vars) out.vars.add(i); }
    return true;
  });
  return out;
}

/** Whether the choices of the VHDL case s are shown to be all the values its expression can have (num: a constant's number, or null): an
 *  enumeration's, an integer's range or a vector's, each 0 or 1. */
function coversAll(s, num) {
  const t = s.sel.t;
  let lo = 0, hi;
  if (t.kind === 'enum') hi = t.names.length - 1;
  else if (t.kind === 'int') { if (!rootOf(s.sel) || t.rlo === undefined) return false; [lo, hi] = [t.rlo, t.rhi]; }
  else if (!(t.w < 16)) return false;
  else [lo, hi] = t.s ? [-(2 ** (t.w - 1)), 2 ** (t.w - 1) - 1] : [0, 2 ** t.w - 1];
  if (!(hi - lo < 65536)) return false;
  const given = new Set();
  for (const c of s.items.flatMap(it => it.choices)) {
    const ends = c.range ? [num(c.range.lo), num(c.range.hi)] : [num(c), num(c)];
    if (ends.includes(null)) continue;
    for (let v = Math.max(lo, Math.min(...ends)); v <= Math.min(hi, Math.max(...ends)); v++) given.add(v);
  }
  return given.size === hi - lo + 1;
}

/** Whether what the procedure fn calls names fn's own parameter q. */
function reached(fn, q, body = fn.body, seen = new Set()) {
  let is = false;
  walk(body, x => {
    if (x.k === 'loc' && x.i === q.i && x.up != null && x.up === fn.level) is = true;
    if ((x.k === 'call' || x.k === 'task') && x.fn?.body && !seen.has(x.fn)) { seen.add(x.fn); is ||= reached(fn, q, x.fn.body, seen); }
    return true;
  });
  return is;
}

/** Whether the procedure fn assigns its own parameter q, or what it calls may. */
function changes(fn, q) {
  let is = reached(fn, q);
  const hit = L => (L?.k === 'cat' ? L.parts.forEach(hit) : (n => { if (n?.k === 'loc' && n.i === q.i && n.up == null) is = true; })(rootOf(L)));
  walk(fn.body, x => { if (x.k === 'asg') hit(x.target); x.outTargets?.forEach(hit); return !is; });
  return is;
}

const parts = n => (n.t.kind === 'array' ? n.t.len : n.t.kind === 'int' ? 32 : n.t.w);   // (an array's words, a vector's bits)
/** The parts of L's object, whole those that L is, for the parts of the parameter in part[which]; not known one by one: none, or all. */
function partOf(part, which, L, root, whole) {
  if (whole !== null && part.some !== null) {
    if (isVar(L) && part.n === parts(root)) return part[which];
    const low = whole & -whole;
    if (root.t.kind === 'logic' && low && whole / low === all(part.n)) return part[which] * low;
  }
  return which === 'def' ? 0n : whole;
}

/** Where each bit comes from by copies alone, which change nothing of it: o = {1'b0, z}; … z = o[0]; (#12165). A variable whose bits come back to
 *  themselves so keeps its value: a latch, as the simulation has it, and no early read. keyIn, written: keptValues'. */
function copies(keyIn, written) {
  const from = new Map(), size = t => (t.kind === 'array' ? t.len * size(t.elem) : t.kind === 'int' ? 32 : t.w > 0 ? t.w : NaN);
  const row = n => Array.from({ length: n }, () => []);
  // each bit of n, the last first: the bits it may be a copy of; none where that is not known
  const bitsOf = (n, env) => {
    const w = size(n.t ?? {});
    if (!(w <= MAX_WORDS)) return [];
    if (isVar(n)) { const key = keyIn(n); return row(w).map((_, k) => (key === null ? [] : [bit(key, k)])); }
    if (n.k === 'conv') return bitsOf(n.a, env);
    if (n.k === 'cat') return n.parts.toReversed().flatMap(x => { const b = bitsOf(x, env), full = row(size(x.t)); return full.map((_, k) => b[k] ?? []); });
    if (n.k === 'repl') { const b = bitsOf(n.a, env); return row(w).map((_, k) => b[k % (b.length || 1)] ?? []); }
    if (n.k === 'cond') { const [a, b] = [bitsOf(n.a, env), bitsOf(n.b, env)]; return row(w).map((_, k) => [...(a[k] ?? []), ...(b[k] ?? [])]); }
    const mask = isVar(n.base) ? written(n, env) : null;
    if (!mask) return [];
    const low = mask.toString(2).length - 1 - mask.toString(2).lastIndexOf('1');   // (the first of its parts)
    return bitsOf(n.base, env).slice(low * (n.k === 'elem' ? w : 1)).slice(0, w);
  };
  const ids = new Map(), bit = (key, k) => `${typeof key === 'object' ? idOf(key) : key}.${k}`, idOf = sig => ids.get(sig) ?? ids.set(sig, `s${ids.size}`).get(sig);
  const link = (to, value) => to.forEach((ids, k) => { for (const id of ids) from.set(id, [...(from.get(id) ?? []), ...(value[k] ?? [])]); });
  const back = id => { const seen = new Set(), wait = [...(from.get(id) ?? [])]; for (let x; (x = wait.pop());) { if (x === id) return true; if (!seen.has(x)) { seen.add(x); wait.push(...(from.get(x) ?? [])); } } return false; };
  /** Whether each of the parts bits of the variable key, of the type t, keeps its value so. */
  const keeps = (key, t, bits) => { const w = t.kind === 'array' ? size(t.elem) : 1; return size(t) <= MAX_WORDS && row(size(t)).every((_, k) => !(bits >> BigInt(Math.floor(k / w)) & 1n) || back(bit(key, k))); };
  return { bitsOf, link, keeps };
}

const passed = new WeakMap();   // fn -> { its constant arguments: what each parameter gets }
/** What a call of the procedure fn assigns of its inout parameter q, consts its constant arguments (slot -> value): { n, some, def, read },
 *  its parts, those that some path and that every path assigns, and whether it is read after an assignment (#11819). None where a
 *  procedure or a function of its own reaches it by name. */
function inoutOf(fn, q, consts, follow, depth) {
  const key = follow + Array.from(consts, ([i, v]) => `${i}:${v.w}${v.s ? 's' : 'u'}${v.v}`).join();
  if (!passed.has(fn)) passed.set(fn, new Map());
  const of = passed.get(fn);
  if (!of.has(key)) of.set(key, depth > 50 || reached(fn, q) ? null : keptValues({ body: fn.body }, { later: true, follow, env: consts, depth }).of);
  return of.get(key)?.(q) ?? null;
}

/** { kept, latched } of the process p: the nodes of the variables, and of the signals assigned at once (Verilog's =), that some path
 *  leaves unassigned (latched), and those of them that are read after an assignment (kept). None where it cannot tell.
 *  A procedure's body is gone through at each call (#11841). later: the signals assigned with <= too, and what leaves early
 *  followed to where it goes on; given: those that every path assigns whole, none read before (nb: with <= alone); unread: the latched ones whose value of before nothing reads (a loop's variable);
 *  partly: those with a part that some path assigns and another does not.
 *  of(q): of a procedure's body, what its parameter q gets (inoutOf). env, depth: the constants known at its start, the calls around it.
 *  early: those read before every path has assigned them; through: those given whole, from what they were.
 *  tell: the reads before an assignment are told (readsBefore).
 *  follow: false, what follows a return, an exit or a next is on some paths alone, as Yosys sees the flags they are written with. */
function keptValues(p, { later = false, follow = later, env: known = new Map(), depth = 0, tell = false } = {}) {
  const none = { kept: [], latched: [], unread: [], blocking: [], partly: [], early: [], through: [], given: [], reads: [], of: null };
  const objects = new Map(), risky = new Set(), early = new Set(), fed = new Set(), some = new Map();   // (some: the parts of each that some path assigns; early: read before any is on every path)
  let steps = 0, lost = false, call = null, calls = 0, nested = 0;   // (call: the procedure's call whose body is gone through, its variables apart)
  const named = new Set(), how = new Map();   // (named: read by a function by their names; how: each one's assignments, <= or =)
  let unsure = false, backs = [], loops = [];   // (unsure: given is not told; the states at the call's returns; the loops around, each { label, exits, nexts })
  const slot = i => (call === null ? i : `${call}:${i}`);
  const keyIn = n => (n.k === 'sig' || call === null ? keyOf(n) : n.up == null ? slot(n.i) : n.up === 0 ? n.i : null);
  const track = n => {
    const key = keyIn(n);
    if (key === null || !(parts(n) > 0) || (n.t.kind === 'array' && n.t.len > MAX_WORDS)) return null;
    if (!objects.has(key)) objects.set(key, { node: n, full: all(parts(n)) });
    return key;
  };

  // the state: what every path so far has assigned of each object (def), those some path has (set), and the loops' variables
  // (a state that has left, dead: no statement after it is reached)
  const meet = (st, ways) => { const on = ways.filter(w => !w.dead); st.dead = !on.length; if (on.length) join(st, on); };
  const leave = (st, to) => { to.push(copy(st)); st.dead = true; };
  const copy = st => ({ def: new Map(st.def), set: new Set(st.set), env: st.env });
  const join = (st, ways) => {
    for (const w of ways) for (const k of w.set) st.set.add(k);
    for (const k of st.set) st.def.set(k, ways.reduce((m, w) => m & (w.def.get(k) ?? 0n), -1n));
  };

  // the value of a constant expression, of one of the loops' variables too, as the simulator works it out: at its width, with its
  // sign (#11871); null for others
  const valueOf = (n, env) => {
    const known = v => (v == null || v.x || typeof v.v !== 'bigint' || v.real !== undefined ? null : v);
    if (n.k === 'c') return known(n.val);
    if (isVar(n)) return env.get(keyIn(n)) ?? null;
    if (n.k !== 'conv' && !(n.k === 'bin' && OPS.has(n.o))) return null;
    const a = valueOf(n.a, env), b = n.k === 'conv' ? a : a && valueOf(n.b, env), c = (x, val) => ({ k: 'c', t: x.t, val });
    return b && known(evalE({ ...n, a: c(n.a, a), ...(n.k === 'bin' ? { b: c(n.b, b) } : {}) }, { frame: [], sim: null, probe: true, hardware: true }));
  };
  const num = (n, env) => { const v = valueOf(n, env); return v && V.toNum(v); };
  /** The value v as an object of the type t holds it: cut to its width, with its sign; null for an array's, a real's or a string's. */
  const heldIn = (t, v) => (v && t.w > 0 && HELD.has(t.kind) ? V.resize(v, t.w, !!t.s) : null);

  // (reads: each read of a part that some path has not assigned yet, with its statement, #12165; a part not known: of an object with none assigned)
  // (under: the conditions around it; gave: each assignment's, as if (c) x = a; … if (c) y = x; reads what it gave)
  const reads = [], picked = new Map(), under = [], gave = new Map();
  // (a variable given to a narrower object of the type t: its first bits alone are read)
  const cut = (n, t) => { if (n?.k === 'cond') { cut(n.a, t); cut(n.b, t); } else if (isVar(n) && n.t.kind !== 'array' && t?.w < parts(n)) picked.set(n, all(t.w)); };
  const place = (x, st) => {
    if (x.base && isVar(x.base)) picked.set(x.base, written(x, st.env));
    if (x.k === 'conv') cut(x.a, x.t);
    const key = isVar(x) ? track(x) : null;
    if (key === null || typeof key === 'string' || st.env.has(key)) return;   // (a call's own variable starts afresh, or as its argument)
    const def = st.def.get(key) ?? 0n, bits = picked.has(x) ? picked.get(x) ?? (def ? 0n : 1n) : objects.get(key).full;
    if (!(bits & ~def) || gave.get(key)?.some(g => !(bits & ~def & ~g.bits) && g.all.every(c => under.some(u => sameExpr(u, c))))) return;
    reads.push({ key, node: x, loc: at?.loc, bits: picked.get(x) ?? objects.get(key).full & ~def });
  };
  let at = null;
  const readEarly = (key, st) => { if (key !== null && !st.def.get(key)) early.add(key); };
  const read = (n, st) => walk(n, x => {
    if (!later && x.k === 'call' && x.fn?.body) for (const s of collectRW(x.fn.body).reads) if (st.set.has(s)) lost = true;   // (read by name in a function's text)
    if (tell) place(x, st);
    const key = isVar(x) ? keyIn(x) : null;
    if (key !== null && st.set.has(key) && st.def.get(key) !== objects.get(key).full) risky.add(key);
    readEarly(key, st);
    if (follow && x.k === 'call' && x.fn?.body) {   // (a function that writes something outside it: not followed)
      const of = touchedBy(x.fn);
      if (of.writes || x.outTargets?.some(Boolean)) unsure = true;
      for (const s of [...collectRW(x.fn.body).reads, ...of.vars]) named.add(s);
    }
    return true;
  });

  // the parts of its object a target writes: null when they are not known
  const written = (L, env) => {
    const b = L.base;
    if (isVar(L)) return all(parts(L));
    if (!isVar(b)) return null;
    if (L.k === 'elem') { const i = num(L.index, env); return i === null || i < b.t.lo || i >= b.t.lo + b.t.len ? null : 1n << BigInt(i - b.t.lo); }
    if (b.t.kind !== 'logic') return null;
    const at = (lo, w) => (lo < 0 || lo + w > b.t.w ? null : all(w) << BigInt(lo));
    if (L.k === 'bit') { const i = num(L.index, env); return i === null ? null : at(bitpos(b.t, i), 1); }
    if (L.k === 'slice') return at(L.lo, L.t.w);
    if (L.k === 'pslice') { const i = num(L.start, env); return i === null ? null : at(psliceLo(b.t, i, L.t.w, L.dir), L.t.w); }
    if (L.k !== 'dslice') return null;
    const [l, r] = [num(L.left, env), num(L.right, env)];
    if (l === null || r === null) return null;
    const [x, y] = [bitpos(b.t, l), bitpos(b.t, r)];
    return x < y ? 0n : at(y, x - y + 1);
  };
  // (part: what an inout parameter gives of L, inoutOf's)
  const write = (L, st, part = null, nb = false) => {
    if (L.k === 'cat') { for (const x of L.parts) write(x, st, part && { n: 0, some: null, def: 0n, read: part.read }, nb); return; }
    for (let x = L; x.base; x = x.base) for (const i of [x.index, x.left, x.right, x.start]) if (i) read(i, st);
    const root = rootOf(L), key = root && track(root);
    if (key == null) return;
    if (st.env.has(key)) unsure = true;   // (a loop's variable, or an argument, taken as constant: it is not)
    const whole = written(L, st.env), known = part ? partOf(part, 'def', L, root, whole) : whole;
    if (part?.read && st.def.get(key) !== objects.get(key).full) { risky.add(key); readEarly(key, st); }   // (given whole before the call: what the procedure reads is that)
    st.set.add(key);
    if (under.length) gave.set(key, [...(gave.get(key) ?? []), { all: [...under], bits: known ?? 0n }]);
    how.set(key, (how.has(key) ? how.get(key) === nb : true) ? nb : null);
    some.set(key, (some.get(key) ?? 0n) | ((part ? partOf(part, 'some', L, root, whole) : known) ?? objects.get(key).full));
    st.def.set(key, (st.def.get(key) ?? 0n) | (known ?? 0n));
  };

  // what the call s gives back: an out parameter whole (what no path assigns starts at its type's first value, synth-leave.js), an inout
  // one, which is its actual itself in the text, what the procedure's paths assign, and so a static Verilog task's output (#11819)
  const got = (s, k, st) => {
    const consts = new Map(s.fn.params.flatMap((x, i) => { const v = x.alias || x.dir !== 'in' || !s.args[i] || changes(s.fn, x) ? null : heldIn(x.t, valueOf(s.args[i], st.env)); return v === null ? [] : [[x.i, v]]; }));
    return inoutOf(s.fn, s.fn.params[k], consts, follow, depth + 1);
  };
  const giveBack = (s, st) => s.outTargets?.forEach((L, k) => {
    const q = s.fn?.params[k];
    if (!L) return;
    if (!s.fn?.body || !(q.dir === 'inout' || s.fn.static)) { write(L, st); return; }
    const of = got(s, k, st), full = of && of.def === all(of.n);
    if (of && !of.some) { if (of.read) read(L, st); return; }   // (one the procedure only reads, #11912)
    // (an array turned round is a copy, given back whole, #10271)
    if (q.t.kind === 'array' && opposed(q.t, L.t)) { write(L, st); return; }
    write(L, st, full && !of.read ? null : of ?? { n: 0, some: null, def: 0n, read: true });
  });

  // (a value that reads its target before every path has assigned it: some of its bits may keep theirs, q = c ? d : {q[1], a};)
  const fedBack = (v, L, st) => {
    const root = rootOf(L), key = root && track(root);
    if (key != null && st.def.get(key) !== objects.get(key).full) walk(v, x => { if (isVar(x) && keyIn(x) === key) fed.add(key); return true; });
  };

  const run = (s, st) => {
    if (!s || lost) return;
    if (++steps > MAX_STEPS) { lost = true; return; }
    if (s.loc && s.k !== 'blk') at = s;
    switch (s.k) {
      case 'blk': {
        for (let i = 0; i < s.stmts.length; i++) {
          run(s.stmts[i], st);
          if (st.dead) return;
          if (follow) continue;
          if (i === s.stmts.length - 1 || !leaves(s.stmts[i]).size) continue;
          const rest = copy(st);   // (after a return or an exit: on some paths)
          run({ k: 'blk', stmts: s.stmts.slice(i + 1) }, rest);
          return meet(st, [copy(st), rest]);
        }
        return;
      }
      case 'asg': {
        const { target: L, value: v } = s;
        if (s.nb && !later) return read(v, st);
        if (sameExpr(v, L)) return;
        const ways = later ? waysOf(v, L) : null;
        if (ways) return meet(st, ways.map(value => { const way = copy(st); run({ ...s, value }, way); return way; }));
        if (v.k === 'cond' && (sameExpr(v.a, L) || sameExpr(v.b, L))) {   // (x := v when c else x)
          read(v.c, st);
          const way = copy(st);
          run({ ...s, value: sameExpr(v.b, L) ? v.a : v.b }, way);
          return meet(st, [copy(st), way]);
        }
        fedBack(v, L, st);
        cut(v, L.t);
        read(v, st);
        if (tell) held.link(held.bitsOf(L, st.env), held.bitsOf(v, st.env));
        return write(L, st, null, !!s.nb);
      }
      case 'if': {
        const ways = [], from = copy(st);
        for (; s?.k === 'if'; s = s.else) {
          read(s.c, from);
          const c = num(s.c, st.env);
          if (c === 0) continue;
          const way = copy(from);
          under.push(s.c);
          run(s.then, way);
          under.pop();
          ways.push(way);
          if (c !== null) return meet(st, ways);
        }
        const way = copy(from);
        run(s, way);
        return meet(st, [...ways, way]);
      }
      case 'case': {
        read(s.sel, st);
        for (const it of s.items) read(it.choices, st);
        const ways = s.items.map(it => { const way = copy(st); run(it.body, way); return way; });
        // (VHDL's choices are all the values; Verilog's, when every one is there)
        // (a choice counts as the value of the selector it matches: 4 is none of two bits', #11874)
        // (counted at the width the selector is worked out at, where s + 1 goes past its own, #11881)
        const w = s.ss === undefined || holds(s.sel, s.sel.t.w) ? s.sel.t.w : s.sel.ew, given = new Set();
        if (s.ss !== undefined && w < 16) for (const c of s.items.flatMap(it => it.choices)) {
          const val = valueOf(c, new Map()), at = val && V.mk(w, val.v, 0n, !!s.sel.t.s);
          if (!val || caseHit(s, at, { k: 'c', val }, {})) given.add(at && at.v);
        }
        const every = s.ss === undefined ? !follow || coversAll(s, c => num(c, new Map())) : (!follow && (s.q === 'unique' || s.q === 'priority')) || (w < 16 && !given.has(null) && given.size === 2 ** w);
        if (s.def || !every) { const way = copy(st); run(s.def, way); ways.push(way); }
        return ways.length ? meet(st, ways) : undefined;
      }
      case 'forrange': {
        read([s.from, s.to], st);
        const a = num(s.from, st.env), b = num(s.to, st.env), by = s.down ? -1 : 1;
        const turns = function* () { for (let i = a; s.down ? i >= b : i <= b; i += by) yield V.fromInt(i, s.varT.w, s.varT.s); };
        return loop(s, st, slot(s.var), a === null || b === null ? null : turns());
      }
      case 'for': {
        run(s.init, st);
        const L = s.init?.k === 'asg' && isVar(s.init.target) ? keyIn(s.init.target) : null, T = s.init?.target?.t, a = L === null ? null : heldIn(T, valueOf(s.init.value, st.env));
        const next = i => new Map([...st.env, [L, i]]), step = s.step?.k === 'asg' && isVar(s.step.target) && keyIn(s.step.target) === L ? s.step.value : null;
        const after = i => heldIn(T, valueOf(step, next(i))), known = a !== null && step && !movesItself(s) && num(s.cond, next(a)) !== null && after(a) !== null;
        const turns = function* () { for (let i = a; i !== null && num(s.cond, next(i)) && steps <= MAX_STEPS; i = after(i)) { steps++; yield i; } };
        read(s.cond, st);
        loop(s, st, L, known ? turns() : null, a !== null && !!num(s.cond, next(a)));
        return read([s.cond, s.step], st);
      }
      case 'task': {
        // (a variable given as an inout is read where the procedure reads it: giveBack)
        s.args.forEach((a, k) => { if (a && s.fn?.params?.[k]) cut(a, s.fn.params[k].t); if (a && !(isVar(a) && s.fn?.body && s.fn.params[k]?.dir === 'inout')) read(a, st); });
        return s.fn?.body ? through(s, st) : giveBack(s, st);
      }
      case 'ret': read(s, st); if (follow) leave(st, backs); return;
      case 'exit': case 'next': {
        read(s, st);
        if (!follow || (s.c && num(s.c, st.env) === 0)) return;
        const lp = loops.findLast(x => !s.label || x.label === s.label);
        if (!lp) { unsure = true; return; }
        const way = copy(st);
        leave(way, s.k === 'exit' ? lp.exits : lp.nexts);
        if (!s.c || num(s.c, st.env) !== null) st.dead = true;
        return;
      }
      case 'while': case 'repeat': case 'forever': case 'disable': case 'dowhile': unsure = true; return read(s, st);   // (not followed)
      default: return read(s, st);
    }
  };
  // (a procedure's call: its body, its constant arguments known there; then the variables it gives back)
  const through = (s, st) => {
    if (nested >= 50) { lost = true; return; }   // (one that calls itself)
    nested++;
    const from = call, env = st.env, outer = [backs, loops], given = s.fn.params.map((q, k) => (q.alias || q.dir !== 'in' || !s.args[k] || changes(s.fn, q) ? null : heldIn(q.t, valueOf(s.args[k], env))));
    const theirs = tell ? s.fn.params.map((q, k) => [s.args[k], s.outTargets?.[k]].map(a => (a ? held.bitsOf(a, env) : []))) : [];
    call = calls++;
    theirs.forEach(([into, back], k) => { const q = s.fn.params[k], own = held.bitsOf({ k: 'loc', i: q.i, t: q.t }, env); held.link(own, into); held.link(back, own); });
    st.env = new Map([...env, ...s.fn.params.flatMap((q, k) => (given[k] == null ? [] : [[slot(q.i), given[k]]]))]);
    [backs, loops] = [[], []];
    run(s.fn.body, st);
    meet(st, [...(st.dead ? [] : [copy(st)]), ...backs]);
    [backs, loops] = outer;
    call = from;
    nested--;
    st.env = env;
    giveBack(s, st);
  };
  // (a loop whose exits and nexts are followed; of unknown turns: none, or some, what one assigns kept by the next)
  const around = (s, st, key, turns, first) => {
    const lp = { label: s.label, exits: [], nexts: [] }, env = st.env;
    loops.push(lp);
    const once = env => { const way = { ...copy(st), env }; run(s.body, way); const ways = [way, ...lp.nexts]; lp.nexts = []; return ways; };
    if (turns) for (const i of turns) { if (lost || st.dead) break; meet(st, once(new Map([...env, [key, i]]))); }
    else {
      if (first) meet(st, once(env));
      for (let k = 0; k < 2 && !st.dead; k++) meet(st, [copy(st), ...once(env)]);
    }
    loops.pop();
    meet(st, [...(st.dead ? [] : [copy(st)]), ...lp.exits]);
  };
  // (turns: the values of its variable, one by one; null: not known, some turns or none; first: there is one at least.
  //  One that is left early is on some paths, its first turn too: Yosys sees a latch under the exit's flag, and what reads it needs its output)
  const loop = (s, st, key, turns, first = false) => {
    if (follow) return around(s, st, key, turns, first);
    const left = leaves(s.body).size > 0;
    if (!turns) {
      if (first && !left) run(s.body, st);
      for (let k = 0; k < 2; k++) { const way = copy(st); run(s.body, way); join(st, [copy(st), way]); }   // (twice: what a turn assigns, the next one reads)
      return;
    }
    const env = st.env;
    for (const i of turns) {
      if (lost) return;
      const way = { ...copy(st), env: new Map([...env, [key, i]]) };
      run(s.body, way);
      join(st, left ? [copy(st), way] : [way]);
    }
  };

  const end = { def: new Map(), set: new Set(), env: known }, held = copies(keyIn, written);
  run(p.body, end);
  if (follow) meet(end, [...(end.dead ? [] : [copy(end)]), ...backs]);
  if (lost) return none;
  const set = [...end.set].filter(k => typeof k !== 'string'), whole = k => end.def.get(k) === objects.get(k).full,
    own = k => early.has(k) && whole(k) && objects.get(k).node.k === 'loc',   // (a variable given whole, but from what it was: w := v; v := w;)
    latched = set.filter(k => own(k) || !whole(k)), nodes = ks => ks.map(k => objects.get(k).node);   // (not a call's own variables)
  const late = k => end.set.has(k) && whole(k) && how.get(k) === false;   // (assigned at once, on every path)
  return { kept: nodes(latched.filter(k => own(k) || risky.has(k))), latched: nodes(latched), unread: nodes(latched.filter(k => !early.has(k) && !risky.has(k))), blocking: nodes(set.filter(k => objects.get(k).node.k === 'sig')),
    partly: nodes(set.filter(k => (some.get(k) ?? 0n) & ~end.def.get(k))), early: nodes(set.filter(k => fed.has(k) || early.has(k))), through: nodes(set.filter(own)),
    given: unsure ? [] : set.filter(k => whole(k) && how.get(k) != null && (how.get(k) || !(early.has(k) || risky.has(k) || named.has(k)))).map(k => ({ node: objects.get(k).node, nb: how.get(k) })),
    reads: unsure ? [] : reads.filter(r => late(r.key) && !held.keeps(r.key, objects.get(r.key).node.t, r.bits)),
    of: q => ({ n: parts({ t: q.t }), some: some.get(q.i) ?? 0n, def: end.def.get(q.i) ?? 0n, read: risky.has(q.i) || early.has(q.i) }) };
}

/** The variables (and the signals assigned at once, Verilog's =) that the combinational process p reads before it assigns them, on every path after
 *  (#12165): [{ name, loc }], the first read of each, its statement's place. The simulation reads what the run before left; the circuit,
 *  which keeps nothing, what is assigned after. One that some path leaves unassigned is a latch, not one of these. */
export function readsBefore(p) {
  const first = new Map();
  for (const r of keptValues(p, { later: true, tell: true }).reads) if (!first.has(r.key)) first.set(r.key, { name: (r.node.sig?.name ?? r.node.name).split('.').pop(), loc: r.loc });
  return [...first.values()];
}

/** What is said of one, in Check Syntax (core/lint-early-read.js) and in synthesis, in both languages. */
export const earlyReadText = name => `Variable <${name}> is read before it is assigned in a combinational block: the simulation reads the value of the block's run before, the circuit the one assigned after`;

/** The early reads of a design's combinational processes procs, each told to say(text, statement) (#12165). */
export function sayEarlyReads(procs, say) {
  const clocked = p => { let is = (p.triggers ?? []).some(t => t.edge === 'pos' || t.edge === 'neg'); walk(p.body, x => { if (x.k === 'edge' || x.k === 'event') is = true; return !is; }); return is; };
  for (const p of procs) if (p.kind === 'process' && p.body && p.mode !== 'initial' && p.mode !== 'loop' && !clocked(p)) for (const r of readsBefore(p)) say(earlyReadText(r.name), { loc: r.loc ?? p.loc });
}

/** What the combinational process p keeps in latches, with a part that some path assigns and another does not: { signals, slots }, its
 *  signals and its variables' slots (follow: as keptValues). */
export function latchedOf(p, follow = true) {
  const { partly } = keptValues(p, { later: true, follow });
  return { signals: partly.filter(n => n.k === 'sig').map(n => n.sig), slots: new Set(partly.filter(n => n.k === 'loc').map(n => n.i)) };
}

/** The slots of the variables own (nodes of the subprogram fn's body) that it assigns and whose value of before the call one may read (#11907); its
 *  result (a node too) is read where it ends (#12099). Where it cannot tell: a task's all, a function's none. */
export function readBefore(fn, own) {
  const { of } = keptValues({ body: { k: 'blk', stmts: [fn.body, ...own.filter(n => n.i === fn.retSlot).map(c => ({ k: 'assert', c }))] } }, { later: true });
  return own.filter(n => (of ? of(n).read && of(n).some : !fn.retT)).map(n => n.i);
}

/** comb(p, ctx) of the module's writer: the body of a combinational process p. With a variable that keeps its value and is
 *  read after it is assigned, the process works on a copy of it that starts at the kept value, which a block of its own
 *  writes (ctx.keptBlocks): the same statements, what else they assign in names nothing reads. */
export const mountKept = ({ blockOf, isMem, localName, sigName, stmt, uniq, wiredDrv, wOf }) => function comb(p, ctx) {
  const { kept: some, latched, unread, blocking, through } = keptValues(p);
  const behind = text => {   // (its latches': those that may be, one bit too)
    const { partly, early } = keptValues(p, { later: true, follow: false });
    const name = n => (n.k !== 'sig' ? ctx.locals.get(n.i)?.name : wiredDrv.has(n.sig) ? null : sigName.get(n.sig));
    return shielded(text, [...new Set([...partly, ...early].map(name))].filter(Boolean));
  };
  // what leaves early is written with flags (synth-leave.js), and Yosys does not see that they cover every case: it warned of a latch
  // of what is assigned on every path, and took it away later (#11774). Such an object starts at no value (x): never the one it has
  const starting = text => {
    if (kept.length === some.length && !ctx.flags.some(f => text.includes(`${f} = 1;`))) return text;   // (one no longer kept: under a flag never set too)
    const start = ({ node: n, nb }) => {
      if (n.k === 'sig' ? wiredDrv.has(n.sig) || !sigName.has(n.sig) : !ctx.locals.has(n.i)) return '';
      const name = n.k === 'sig' ? sigName.get(n.sig) : ctx.locals.get(n.i).name, names = isMem(n.t) ? Array.from({ length: n.t.len }, (_, k) => `${name}[${k}]`) : [name];
      return names.map(x => `    ${x} ${nb ? '<=' : '='} {${wOf(isMem(n.t) ? n.t.elem : n.t)}{1'bx}};\n`).join('');
    };
    const { given } = keptValues(p, { later: true }), hidden = given.length ? latchedOf(p, false) : null;
    return given.filter(({ node: n }) => (n.k === 'sig' ? hidden.signals.includes(n.sig) : hidden.slots.has(n.i))).map(start).join('') + text;
  };
  // (one that every path is shown to assign, a loop's exit after it, keeps nothing: no block of its own, which would write it too)
  const whole = new Set(some.length ? keptValues(p, { later: true }).given.map(({ node: n }) => n.sig ?? n.i) : []), kept = some.filter(n => !whole.has(n.sig ?? n.i));
  if (!kept.length || blocking.some(n => wiredDrv.has(n.sig))) return starting(behind(stmt(p.body, ctx, '    ', 'proc')));
  const own = n => (n.k === 'sig' ? sigName.get(n.sig) : localName(ctx, n.i, n.t));
  const names = new Map(latched.map(n => [n, own(n)]));
  const starts = (to, from, t) => {
    const of = k => (from === null ? '0' : `${from}${k}`);
    return isMem(t) ? Array.from({ length: t.len }, (_, k) => `    ${to}[${k}] = ${of(`[${k}]`)};\n`).join('') : `    ${to} = ${of('')};\n`;
  };
  // the statements with the objects `as` (node -> its name there) in place of their own
  const write = (c, as) => {
    const was = new Map();
    for (const [n, x] of as) {
      if (n.k === 'sig') { was.set(n.sig, sigName.get(n.sig)); sigName.set(n.sig, x); } else c.locals.set(n.i, { name: x, t: n.t });
    }
    try { return stmt(p.body, c, '    ', 'proc'); } finally { for (const [sg, x] of was) sigName.set(sg, x); }
  };
  const declare = (c, n, name) => { (c.extraLocals ||= []).push({ name, t: n.t }); return name; };
  const plain = name => name.replace(/^\\|\s$/g, '').replace(/[^\w$]/g, '_');   // (of an escaped name)
  ctx.keptBlocks = kept.map(r => {
    const c = { proc: p, keeps: true, locals: new Map(), fn: null, base: uniq(`${ctx.base}k`), flags: [] }, as = new Map([[r, names.get(r)]]);
    let pre = '';
    for (const n of [...latched, ...blocking.filter(b => !latched.includes(b))]) {
      if (n === r) continue;
      as.set(n, declare(c, n, uniq(`${c.base}_${plain(own(n))}`)));
      if (names.has(n)) pre += starts(as.get(n), unread.includes(n) ? null : names.get(n), n.t);   // (at 0: Yosys would see a latch of one whose value is read)
    }
    const text = sliceOf(pre + shielded(write(c, as), through.includes(r) ? [] : [names.get(r)]), names.get(r));   // (what goes through a copy comes back as it is, for the latch to be seen; what r does not need left out, #11928)
    for (const n of as.keys()) if (n.k === 'loc') c.locals.delete(n.i);
    return blockOf(p, c, 'always @*', text, `: the value ${names.get(r).trim()} keeps`);
  });
  const as = new Map(kept.map(n => [n, declare(ctx, n, uniq(`${plain(names.get(n))}_now`))]));
  const text = [...as].map(([n, x]) => starts(x, names.get(n), n.t)).join('') + starting(behind(write(ctx, as)));
  for (const n of kept) if (n.k === 'loc') ctx.locals.set(n.i, { name: names.get(n), t: n.t });   // (declared with its initial value)
  return text;
};

const NAMES = /(?<![\w$'\\.])(?:\\\S+|[A-Za-z_][\w$]*)(?!\s*[('])/g, ASSIGNED = /^( *)([^=;\n]+?)( <?= )([^;]+);$/gm;
const NAMED = /(?<![\w$'\\.])(?:\\\S|[A-Za-z_])/;   // (a value with a name in it: not a constant, cast or not)
// a name of an expression with its indexes: not a call, a cast, nor a literal's digits
const OPERAND = /(?<![\w$'\\.])(?:\\\S+ |[A-Za-z_][\w$]*)(?:\[(?:[^[\]]|\[(?:[^[\]]|\[[^[\]]*\])*\])*\])*(?![\w$]|\s*[('])/g;
/** The text of a combinational block, what its latches (names, as written there) are given behind a double inversion. Yosys's
 *  proc_dlatch takes a constant among the multiplexers of a latch's data for its set or reset, and takes it away from them: also from
 *  what else reads them (#11855). It goes through multiplexers alone, and its later passes take the inversions away. A variable that
 *  carries a latch's value and gives it back is part of the latch: what it is given is hidden, its own name never, for Yosys to see the
 *  latch. (A constant given to such a variable is not hidden: what else reads the variable may lose it.) */
function shielded(text, names) {
  if (!names.length) return text;
  const named = x => [...x.matchAll(NAMES)].map(m => m[0].trim()), whole = x => x.split('(').length === x.split(')').length;   // (not an if's a <= b)
  const lines = [...text.matchAll(ASSIGNED)].filter(m => whole(m[2])).map(([, , target, , value]) => ({ to: named(target), reads: named(value) }));
  const from = new Map(), into = new Map(), link = (m, a, b) => (m.get(a) ?? m.set(a, new Set()).get(a)).add(b);
  for (const { to, reads } of lines) for (const t of to) for (const r of reads) { link(from, t, r); link(into, r, t); }
  const reach = (m, x) => { const seen = new Set([x]); for (const y of seen) for (const z of m.get(y) ?? []) seen.add(z); return seen; };
  // (each latch, and what carries its value and comes back to it, a copy that a call works on too, #11893: o = {1'b0, z}; … z = o[0];)
  const same = new Set();
  for (const n of names.map(x => x.trim())) { const back = reach(from, n); for (const x of reach(into, n)) if (back.has(x)) same.add(x); }
  return text.replace(ASSIGNED, (all, ind, target, op, value) => {
    if (!whole(target) || !named(target).some(x => same.has(x)) || !NAMED.test(value)) return all;
    // (a value that names the latch itself, z <= v when c else z: its other operands one by one, for the latch to be seen)
    const own = x => named(x).some(y => same.has(y));
    return `${ind}${target}${op}${own(value) ? value.replace(OPERAND, x => (own(x) ? x : `~(~${x})`)) : `~(~(${value}))`};`;
  });
}
