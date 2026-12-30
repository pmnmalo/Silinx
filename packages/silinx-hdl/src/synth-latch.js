// The variables of a combinational process that keep their value and are read in it after they are assigned (#10745):
//   if en = '1' then r := d; end if;  q <= r;
// Yosys makes r a latch, but takes what else reads r in that process from the latch's data, not from the latch (its
// proc_dlatch): q followed d. Such a variable's kept value is written in a block of its own, and the process works on a copy
// that starts at it. Here: which ones they are, by going through the process's statements, its loops of constant bounds turn
// by turn; the others are left as they are (one assigned on every path, or not read after its assignments).
import * as V from './values.js';
import { bitpos, caseHit, evalE, psliceLo } from './interp.js';
import { collectRW, walk } from './bound-walk.js';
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
/** Whether the value v may be the object L itself: b <= d when g = '1' else b; */
const keepsIn = (v, L) => sameExpr(v, L) || (v.k === 'conv' && v.t.w === v.a.t.w && keepsIn(v.a, L)) || (v.k === 'cond' && (keepsIn(v.a, L) || keepsIn(v.b, L)));

/** { kept, latched } of the process p: the nodes of the variables, and of the signals assigned at once (Verilog's =), that some path
 *  leaves unassigned (latched), and those of them that are read after an assignment (kept). None where it cannot tell.
 *  later: the signals assigned with <= too, and what a procedure's body assigns, gone through at each call; partly: those with a part that some path assigns and another does not. */
function keptValues(p, { later = false } = {}) {
  const none = { kept: [], latched: [], blocking: [], partly: [] };
  const parts = n => (n.t.kind === 'array' ? n.t.len : n.t.kind === 'int' ? 32 : n.t.w);   // (an array's words, a vector's bits)
  const objects = new Map(), risky = new Set(), some = new Map();   // (some: the parts of each that some path assigns)
  let steps = 0, lost = false, call = null, calls = 0, nested = 0;   // (call: the procedure's call whose body is gone through, its variables apart)
  const slot = i => (call === null ? i : `${call}:${i}`);
  const keyIn = n => (n.k === 'sig' || call === null ? keyOf(n) : n.up == null ? slot(n.i) : n.up === 0 ? n.i : null);
  const track = n => {
    const key = keyIn(n);
    if (key === null || !(parts(n) > 0) || (n.t.kind === 'array' && n.t.len > MAX_WORDS)) return null;
    if (!objects.has(key)) objects.set(key, { node: n, full: all(parts(n)) });
    return key;
  };

  // the state: what every path so far has assigned of each object (def), those some path has (set), and the loops' variables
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

  const read = (n, st) => walk(n, x => {
    if (!later && x.k === 'call' && x.fn?.body) for (const s of collectRW(x.fn.body).reads) if (st.set.has(s)) lost = true;   // (read by name in a function's text)
    const key = isVar(x) ? keyIn(x) : null;
    if (key !== null && st.set.has(key) && st.def.get(key) !== objects.get(key).full) risky.add(key);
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
  const write = (L, st) => {
    if (L.k === 'cat') { for (const x of L.parts) write(x, st); return; }
    for (let x = L; x.base; x = x.base) for (const i of [x.index, x.left, x.right, x.start]) if (i) read(i, st);
    const root = rootOf(L), key = root && track(root);
    if (key == null) return;
    const known = written(L, st.env);
    st.set.add(key);
    some.set(key, (some.get(key) ?? 0n) | (known ?? objects.get(key).full));
    st.def.set(key, (st.def.get(key) ?? 0n) | (known ?? 0n));
  };

  const run = (s, st) => {
    if (!s || lost) return;
    if (++steps > MAX_STEPS) { lost = true; return; }
    switch (s.k) {
      case 'blk': {
        for (let i = 0; i < s.stmts.length; i++) {
          run(s.stmts[i], st);
          if (i === s.stmts.length - 1 || !leaves(s.stmts[i]).size) continue;
          const rest = copy(st);   // (after a return or an exit: on some paths)
          run({ k: 'blk', stmts: s.stmts.slice(i + 1) }, rest);
          return join(st, [copy(st), rest]);
        }
        return;
      }
      case 'asg': {
        const { target: L, value: v } = s;
        if (s.nb && !later) return read(v, st);
        if (sameExpr(v, L)) return;
        if (later && keepsIn(v, L)) {
          if (v.k === 'conv') return run({ ...s, value: v.a }, st);
          return join(st, [v.a, v.b].map(value => { const way = copy(st); run({ ...s, value }, way); return way; }));
        }
        if (v.k === 'cond' && (sameExpr(v.a, L) || sameExpr(v.b, L))) {   // (x := v when c else x)
          read(v.c, st);
          const way = copy(st);
          run({ ...s, value: sameExpr(v.b, L) ? v.a : v.b }, way);
          return join(st, [copy(st), way]);
        }
        read(v, st);
        return write(L, st);
      }
      case 'if': {
        const ways = [], from = copy(st);
        for (; s?.k === 'if'; s = s.else) {
          read(s.c, from);
          const c = num(s.c, st.env);
          if (c === 0) continue;
          const way = copy(from);
          run(s.then, way);
          ways.push(way);
          if (c !== null) return join(st, ways);
        }
        const way = copy(from);
        run(s, way);
        return join(st, [...ways, way]);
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
        const every = s.ss === undefined || s.q === 'unique' || s.q === 'priority' || (w < 16 && !given.has(null) && given.size === 2 ** w);
        if (s.def || !every) { const way = copy(st); run(s.def, way); ways.push(way); }
        return ways.length ? join(st, ways) : undefined;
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
        const after = i => heldIn(T, valueOf(step, next(i))), known = a !== null && step && num(s.cond, next(a)) !== null && after(a) !== null;
        const turns = function* () { for (let i = a; i !== null && num(s.cond, next(i)) && steps <= MAX_STEPS; i = after(i)) { steps++; yield i; } };
        read(s.cond, st);
        loop(s, st, L, known ? turns() : null);
        return read([s.cond, s.step], st);
      }
      case 'task': {
        for (const a of s.args) if (a) read(a, st);
        if (later && s.fn?.body) return through(s, st);
        const rw = s.fn?.body ? collectRW(s.fn.body) : null;
        // (a signal this process assigns, in its body; and the process's own variables: assigned or not, and read)
        if (rw) for (const k of [...rw.reads, ...rw.writes]) if (objects.has(k)) lost = true;
        if (rw) walk(s.fn.body, x => {
          const key = x.k === 'loc' && x.up === 0 ? track({ ...x, up: null }) : null;
          if (key !== null) { st.set.add(key); st.def.set(key, st.def.get(key) ?? 0n); risky.add(key); }
          return true;
        });
        for (const L of s.outTargets ?? []) if (L) write(L, st);
        return;
      }
      default: return read(s, st);
    }
  };
  // (a procedure's call: its body, its constant arguments known there; then the variables it gives back)
  const through = (s, st) => {
    if (nested >= 50) { lost = true; return; }   // (one that calls itself)
    nested++;
    const from = call, env = st.env, given = s.fn.params.map((q, k) => (q.alias || q.dir !== 'in' || !s.args[k] ? null : heldIn(q.t, valueOf(s.args[k], env))));
    call = calls++;
    st.env = new Map([...env, ...s.fn.params.flatMap((q, k) => (given[k] == null ? [] : [[slot(q.i), given[k]]]))]);
    run(s.fn.body, st);
    call = from;
    nested--;
    st.env = env;
    for (const L of s.outTargets ?? []) if (L) write(L, st);
  };
  // (turns: the values of its variable, one by one; null: not known, some turns or none)
  const loop = (s, st, key, turns) => {
    const left = leaves(s.body).size > 0;
    if (!turns) {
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

  const end = { def: new Map(), set: new Set(), env: new Map() };
  run(p.body, end);
  if (lost) return none;
  const latched = [...end.set].filter(k => end.def.get(k) !== objects.get(k).full), nodes = ks => ks.map(k => objects.get(k).node);
  return { kept: nodes(latched.filter(k => risky.has(k))), latched: nodes(latched), blocking: nodes([...end.set].filter(k => objects.get(k).node.k === 'sig')),
    partly: nodes([...end.set].filter(k => typeof k !== 'string' && (some.get(k) ?? 0n) & ~end.def.get(k))) };
}

/** What the combinational process p keeps in latches, with a part that some path assigns and another does not: { signals, slots }, its
 *  signals and its variables' slots. */
export function latchedOf(p) {
  const { partly } = keptValues(p, { later: true });
  return { signals: partly.filter(n => n.k === 'sig').map(n => n.sig), slots: new Set(partly.filter(n => n.k === 'loc').map(n => n.i)) };
}

/** comb(p, ctx) of the module's writer: the body of a combinational process p. With a variable that keeps its value and is
 *  read after it is assigned, the process works on a copy of it that starts at the kept value, which a block of its own
 *  writes (ctx.keptBlocks): the same statements, what else they assign in names nothing reads. */
export const mountKept = ({ blockOf, isMem, localName, sigName, stmt, uniq, wiredDrv }) => function comb(p, ctx) {
  const { kept, latched, blocking } = keptValues(p);
  if (!kept.length || blocking.some(n => wiredDrv.has(n.sig))) return stmt(p.body, ctx, '    ', 'proc');
  const own = n => (n.k === 'sig' ? sigName.get(n.sig) : localName(ctx, n.i, n.t));
  const names = new Map(latched.map(n => [n, own(n)]));
  const starts = (to, from, t) => (isMem(t) ? Array.from({ length: t.len }, (_, k) => `    ${to}[${k}] = ${from}[${k}];\n`).join('') : `    ${to} = ${from};\n`);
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
      if (names.has(n)) pre += starts(as.get(n), names.get(n), n.t);
    }
    const text = pre + write(c, as);
    for (const n of as.keys()) if (n.k === 'loc') c.locals.delete(n.i);
    return blockOf(p, c, 'always @*', text, `: the value ${names.get(r).trim()} keeps`);
  });
  const as = new Map(kept.map(n => [n, declare(ctx, n, uniq(`${plain(names.get(n))}_now`))]));
  const text = [...as].map(([n, x]) => starts(x, names.get(n), n.t)).join('') + write(ctx, as);
  for (const n of kept) if (n.k === 'loc') ctx.locals.set(n.i, { name: names.get(n), t: n.t });   // (declared with its initial value)
  return text;
};
