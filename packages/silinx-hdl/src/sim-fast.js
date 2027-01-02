// Silinx simulator - the VHDL processes on plain numbers (#10578). The interpreter (interp.js) makes a four-state value for
// every operand; on a long bench nearly every bit is known, and most runs of a process end with the values it began with.
// fastOf(p) turns a process that waits on its signals into closures that work on JavaScript numbers, and its run is all or
// nothing: whatever is not the plain case (an unknown, weak or '-' bit read, an index or a value out of range, an overflow,
// a division by 0, an assertion that fails, a report, a statement not covered here) sets `bad`; the run is then undone
// (what it assigned is only queued, its variables a copy) and the interpreter makes it from its start. So the rules for
// unknown values and every message are the interpreter's alone. No code is generated: a page's policy lets none be evaluated.
//
// An expression is { f (its value), w, s }: the width and sign the interpreter's value would have, and the number that value
// stands for (negative when s and its top bit is 1). At most 32 bits; wider ones are left to the interpreter.
import * as V from './values.js';

class Unfit extends Error {}
class TooBig extends Unfit {}   // (of the whole process, not of a statement alone)
const no = why => { throw new Unfit(why); };
const RET = 1, EXIT = 2, NEXT = 3;
// The closures of the functions a process calls: a function's are made again for each call in it, so that those of functions that call
// functions grow by powers. More than this and the process is the interpreter's. (The largest process of the examples and the test designs
// has 447 closures in all, its own statements' too, which only grow with its text; one takes about 1 us to make.)
const CLOSURES = 5000;
// How deep expressions and statements may nest, a function's in its call's too: a chain a + a + a … nests once a term, so that one of
// thousands would overflow the stack, here and in its run (#11920). Past it the statement is the interpreter's (the process, in a
// function), which goes along a chain in a loop. (The stack it needs is under 150 KB, less than the parser takes for 100 nested
// statements; the examples nest 16 levels.)
const DEEP = 100;
const LOOPS = 100_000;   // (a run with more turns of its loops than this: the interpreter's, with its limit and its deadline)

// What a bound node of each kind may have for its closure to be the whole of it. Any other field that is set is one this module does not
// know (a check, another rule for some values): the node is left to the interpreter. A field the interpreter begins to read is so never
// passed over here; it is added below once its closure does the same, or when it matters only to what is not the plain case.
const KNOWN = new Map(Object.entries({
  c: 'val t name strText src ofInt turn bare', sig: 'sig t name', loc: 'i t name loop fk up', bit: 'base index t chk own name', elem: 'base index t chk name',
  slice: 'base lo t name', dslice: 'base left right t dir dyn name', un: 'o a t ew es fp keep bare', bin: 'o a b t ew es fp vh meta exact cut ov sc moved dz cw match fill vs bare',
  cond: 'c a b t vh ew', cat: 'parts t bare', repl: 'count a t', conv: 'a ext t known strong arith sres round rtoi', call: 'fn args t outTargets',
  edge: 'sig pos t index bit', event: 'sig t index bit',
  null: 'loc', blk: 'stmts loc', asg: 'target value nb delay delayUnit reject intra gate nbl loc vh mech rng', if: 'c then else q loc',
  case: 'sel items def variant exact q ss loc', forrange: 'var varT from to body loc file down label', exit: 'c label loc', next: 'c label loc',
  ret: 'value loc', assert: 'c msg sev loc',
}).map(([k, f]) => [k, new Set(['k', ...f.split(' ')])]));
// one more closure (C.size: one count for the process, shared by all its functions)
function count(C) { if (C.fn && ++C.size.n > CLOSURES) throw new TooBig('functions'); }
// f(n, C, x) one level deeper
function deeper(f, n, C, x) {
  if (C.size.deep >= DEEP) throw new (C.fn ? TooBig : Unfit)('nested too deep');
  C.size.deep++;
  try { return f(n, C, x); } finally { C.size.deep--; }
}
function plain(n) {
  const fields = KNOWN.get(n.k) ?? no(n.k);
  for (const f in n) if (!fields.has(f) && n[f] != null && n[f] !== false) no(`${n.k} with ${f}`);
}

let bad = false;         // the run going on is not the plain case
let sim = null, rt = null;
let ret = 0;             // the value a function returns
let turns = 0;           // the turns of its loops
const fail = () => { bad = true; return 0; };

const mask = w => (w >= 32 ? 0xFFFFFFFF : 2 ** w - 1);
// the number of the w low bits of x (|x| < 2**53), signed or not
const wrap = (w, s) => { const k = 32 - w; return s ? (k ? x => (x << k) >> k : x => x | 0) : (k ? x => (x & mask(w)) >>> 0 : x => x >>> 0); };
const scalar = t => t && ['logic', 'int', 'enum', 'bool'].includes(t.kind) && t.w > 0 && t.w <= 32;
const numOf = v => (v.x || v.h || v.d || v.v === undefined ? NaN : Number(v.s ? BigInt.asIntN(v.w, v.v) : v.v));
// a constant table's numbers: made once, whatever the number of places that read it, in all the processes (#11923)
const tables = new WeakMap();
const numbersOf = table => { let N = tables.get(table); if (!N) tables.set(table, N = table.map(numOf)); return N; };
// a value as one of width w and sign s: extended by its own sign, as V.resize does, then taken with sign s
function fit(e, w, s) {
  if (e.w === w && e.s === s) return e;
  if (w > 32 && !(e.s === s && w >= e.w)) no('wide');
  if (e.s === s && w >= e.w) return { f: e.f, w, s, v: e.v };
  const g = wrap(Math.min(w, 32), s), f = e.f;
  return e.v !== undefined ? konst(g(e.v), w, s) : { f: () => g(f()), w, s };
}
const as = (e, s) => fit(e, e.w, s);                  // V.withSign
const fitOp = (e, w, s) => fit(as(e, s), w, s);
const bits = e => as(e, false);
const konst = (v, w, s) => ({ f: () => v, w, s, v });

// ---- signals: the number of a signal's value, kept until its value is another
function read(sig) {
  const v = sig.val;
  if (sig.fv !== v) { sig.fv = v; sig.fn = numOf(v); }
  const n = sig.fn;
  if (n !== n) return fail();
  return n;
}
// the four-state value of number n: small ones made once
const made = new Map();
function maker(w, s) {
  if (w === 1 && !s) return n => (n ? V.ONE : V.ZERO);
  const key = w * 2 + s;
  let small = made.get(key);
  if (!small) made.set(key, small = []);
  const m = mask(w), mk = n => ({ w, v: BigInt(s ? (n & m) >>> 0 : n), x: 0n, s });
  return n => (n >= 0 && n < 256 ? small[n] ??= mk(n) : mk(n));
}

// ---- expressions
const inScope = (n, C) => { if (n.fk || n.up != null) no('outer variable'); return C; };
// an array: { f: () => its elements }
const exA = (n, C) => deeper(array, n, C);
function array(n, C) {
  count(C);
  plain(n);
  switch (n.k) {
    case 'c': if (!Array.isArray(n.val)) no('array'); return { f: () => n.val, of: n.val };
    case 'sig': if (!Array.isArray(n.sig.val) || V.isSvType(n.sig.t)) no('array'); { const g = n.sig; return { f: () => g.val, of: g.val }; }
    case 'elem': {
      const a = exA(n.base, C), i = ex(n.index, C), lo = n.base.t.lo;
      if (!Array.isArray(a.of[0])) no('array');
      return { f: () => { const A = a.f(), k = i.f() - lo; return A[k] ?? (fail(), a.of[0]); }, of: a.of[0] };
    }
    default: return no(`array ${n.k}`);
  }
}
function place(t, i) { const r = t.right; return t.desc ? k => i(k) - r : k => r - i(k); }

const ex = (n, C) => deeper(value, n, C);
function value(n, C) {
  count(C);
  plain(n);
  switch (n.k) {
    case 'c': {
      if (n.val?.w === undefined || n.val.real !== undefined || n.val.w > 32 || !n.val.w) no('constant');
      const v = numOf(n.val);
      return v !== v ? { f: fail, w: n.val.w, s: !!n.val.s } : konst(v, n.val.w, !!n.val.s);
    }
    case 'sig': {
      const g = n.sig, v0 = g.val;
      if (!scalar(g.t) || v0?.w === undefined || v0.real !== undefined) no('signal');
      const e = { f: () => read(g), w: g.t.w, s: !!v0.s };
      return n.t !== g.t && n.t.kind === 'logic' ? as(e, !!n.t.s) : e;
    }
    case 'loc': {
      inScope(n, C);
      const v0 = C.inits[n.i], i = n.i, S = C.S;
      if (v0?.w === undefined || v0.real !== undefined || v0.w > 32 || !v0.w) no('variable');
      return { f: () => { const x = S.v[i]; return x !== x ? fail() : x; }, w: v0.w, s: !!v0.s };
    }
    case 'bit': {
      const b = bits(ex(n.base, C)), i = ex(n.index, C), w = b.w, bf = b.f;
      if (i.v !== undefined) { const p = place(n.base.t, x => x)(i.v); return p < 0 || p >= w ? { f: fail, w: 1, s: false } : { f: () => (bf() >>> p) & 1, w: 1, s: false }; }
      const p = place(n.base.t, i.f);
      return { f: () => { const k = p(); return k >= 0 && k < w ? (bf() >>> k) & 1 : fail(); }, w: 1, s: false };
    }
    case 'elem': {
      const a = exA(n.base, C), i = ex(n.index, C), lo = n.base.t.lo, e0 = a.of[0], af = a.f, xf = i.f;
      if (e0?.w === undefined || e0.real !== undefined) no('element');
      // (a record's member: its own width)
      const own = n.base.t.fields ? a.of[i.v - lo] : e0;
      if (!own || own.w === undefined || own.w > 32 || !own.w) no('element');
      if (n.base.k === 'c') { const N = numbersOf(n.base.val); return { f: () => { const x = N[xf() - lo]; return x === x && x !== undefined ? x : fail(); }, w: own.w, s: !!own.s }; }
      return { f: () => { const v = af()[xf() - lo]; if (v === undefined) return fail(); const x = numOf(v); return x === x ? x : fail(); }, w: own.w, s: !!own.s };
    }
    case 'slice': {
      const b = bits(ex(n.base, C)), { lo } = n, w = n.t.w, m = mask(w), bf = b.f;
      if (lo < 0 || lo + w > b.w) return { f: fail, w, s: !!n.t.s };
      return as({ f: () => ((bf() >>> lo) & m) >>> 0, w, s: false }, !!n.t.s);
    }
    case 'dslice': {
      if (n.dyn) no('width');
      const b = bits(ex(n.base, C)), l = place(n.base.t, ex(n.left, C).f), r = place(n.base.t, ex(n.right, C).f), w = n.t.w, m = mask(w), bf = b.f, { desc } = n.base.t;
      const hi = desc ? l : r, lo = desc ? r : l;
      return as({ f: () => { const h = hi(), k = lo(); return h - k + 1 !== w || k < 0 || h >= b.w ? fail() : ((bf() >>> k) & m) >>> 0; }, w, s: false }, !!n.t.s);
    }
    case 'un': return unary(n, C);
    case 'bin': return binary(n, C);
    case 'cond': {
      if (!n.vh) no('?:');
      const c = ex(n.c, C).f, w = n.ew || n.t.w, s = !!n.t.s, a = fit(ex(n.a, C), w, s).f, b = fit(ex(n.b, C), w, s).f;
      return { f: () => (c() ? a() : b()), w, s };
    }
    case 'cat': {
      const parts = n.parts.map(p => { const e = ex(p, C); return bits(fit(e, p.t.w, e.s)); }), w = parts.reduce((a, p) => a + p.w, 0);
      if (w > 32 || !w) no('wide');
      const F = parts.map(p => p.f), K = parts.map(p => 2 ** p.w), N = F.length;
      const f = N === 2 ? () => F[0]() * K[1] + F[1]() : () => { let v = 0; for (let i = 0; i < N; i++) v = v * K[i] + F[i](); return v; };
      return as({ f, w, s: false }, !!n.t.s);
    }
    case 'repl': {
      const c = ex(n.count, C).v, e = ex(n.a, C), a = bits(fit(e, n.a.t.w, e.s)), K = 2 ** a.w, f = a.f;
      if (!(c > 0) || c * a.w > 32) no('repeat');
      return as({ f: () => { const x = f(); let v = 0; for (let i = 0; i < c; i++) v = v * K + x; return v; }, w: c * a.w, s: false }, !!n.t.s);
    }
    case 'conv': {
      if (!scalar(n.t) || n.round || n.rtoi) no('conversion');
      const a = ex(n.a, C), w = n.t.w, s = !!n.t.s;
      if (n.sres && w < a.w) {   // (numeric_std's resize of a signed: its sign bit and its low bits)
        const f = bits(a).f, top = a.w - 1, m = mask(w - 1), g = wrap(w, true);
        return { f: () => { const x = f(); return g((((x >>> top) & 1) * 2 ** (w - 1)) + (w > 1 ? x & m : 0)); }, w, s: true };
      }
      return as(fit(as(a, !!n.ext), w, !!n.ext), s);
    }
    case 'call': return call(n, C);
    case 'edge': case 'event': {
      const g = n.sig;
      if (n.index || n.bit || g.t.w !== 1) no('edge of a bit');
      if (n.k === 'event') return { f: () => (g.evStamp === sim.stamp ? 1 : 0), w: 1, s: false };
      const to = n.pos ? 1n : 0n;
      return { f: () => (g.evStamp === sim.stamp && g.val.v === to && !g.val.x && g.prev && g.prev.v !== to && !g.prev.x ? 1 : 0), w: 1, s: false };
    }
    default: return no(n.k);
  }
}

function unary(n, C) {
  const a = ex(n.a, C), w = n.ew || n.t.w, s = !!(n.es ?? n.t.s);
  if (n.fp || w > 32) no('operator');
  const g = wrap(w, s);
  switch (n.o) {
    case '~': { const f = fitOp(a, w, s).f; return { f: () => g(~f()), w, s }; }
    case '-': { const f = as(a, s).f; return { f: () => g(-f()), w, s }; }
    case '!': { const f = a.f; return { f: () => (f() ? 0 : 1), w: 1, s: false }; }
    case 'abs': { const f = a.f, h = wrap(w, !!n.t.s); return { f: () => h(Math.abs(f())), w, s: !!n.t.s }; }
    case '&': case '~&': { const f = bits(a).f, m = mask(a.w), y = n.o === '&' ? 1 : 0; return { f: () => (f() === m ? y : 1 - y), w: 1, s: false }; }
    case '|': case '~|': { const f = a.f, y = n.o === '|' ? 1 : 0; return { f: () => (f() ? y : 1 - y), w: 1, s: false }; }
    case '^': case '~^': { const f = bits(a).f, y = n.o === '^' ? 0 : 1; return { f: () => { let x = f(); x ^= x >>> 16; x ^= x >>> 8; x ^= x >>> 4; x ^= x >>> 2; x ^= x >>> 1; return (x & 1) ^ y; }, w: 1, s: false }; }
    default: return no(n.o);
  }
}

function binary(n, C) {
  const o = n.o;
  if (n.fp || o === '**') no(o);
  let a = ex(n.a, C), b = ex(n.b, C);
  const x = a.f, y = b.f, bool = f => ({ f, w: 1, s: false });
  if (o === '&&' || (n.sc && o === '&')) return bool(() => (x() && y() ? 1 : 0));
  if (o === '||' || (n.sc && o === '|')) return bool(() => (x() || y() ? 1 : 0));
  if (n.sc && o === 'nand') return bool(() => (x() && y() ? 0 : 1));
  if (n.sc && o === 'nor') return bool(() => (x() || y() ? 0 : 1));
  const w = n.ew || n.t.w, s = !!(n.es ?? n.t.s);
  switch (o) {
    case '==': case '!=': case '===': case '!==': case '<': case '<=': case '>': case '>=': {
      if (n.match === 'std' && (a.w !== b.w || !a.w)) return konst(0, 1, false);
      const os = !!(n.a.t.s && n.b.t.s), A = as(a, os), B = as(b, os), p = A.f, q = B.f, k = B.v;
      if (o === '==' || o === '===') return bool(k !== undefined ? () => (p() === k ? 1 : 0) : () => (p() === q() ? 1 : 0));
      if (o === '!=' || o === '!==') return bool(() => (p() === q() ? 0 : 1));
      if (o === '<') return bool(() => (p() < q() ? 1 : 0));
      if (o === '<=') return bool(() => (p() <= q() ? 1 : 0));
      if (o === '>') return bool(() => (p() > q() ? 1 : 0));
      return bool(() => (p() >= q() ? 1 : 0));
    }
    case '<<': case '<<<': case '>>': case '>>>': {
      if (n.fill || w > 32 || (n.moved && a.w !== w)) no(o);
      a = fitOp(a, w, s);
      const left = o[0] === '<', f = left || o === '>>' || !s ? bits(a).f : a.f, k = (n.vs ? b : bits(b)).f, g = wrap(w, s), far = left || o === '>>' || !s ? 0 : null;
      return { f: () => { const c = k(), v = f(); if (c < 0) return fail(); if (c >= w) return far ?? (v < 0 ? -1 : 0); return g(left ? v << c : far === 0 ? v >>> c : v >> c); }, w, s };
    }
  }
  if (w > 32) no('wide');
  a = as(a, s); b = as(b, s);
  const g = wrap(w, s);
  const p = a.f, q = b.f, k = b.v;
  // (VHDL's INTEGER: past its range, the interpreter's warning)
  const over = n.ov ? v => (v > 2147483647 || v < -2147483648 ? fail() : v) : g;
  switch (o) {
    case '+': return { f: k !== undefined ? () => over(p() + k) : () => over(p() + q()), w, s };
    case '-': return { f: k !== undefined ? () => over(p() - k) : () => over(p() - q()), w, s };
    // (a product past 2**53 is not exact: its low bits by Math.imul)
    case '*': return { f: n.ov ? () => over(p() * q()) : () => g(Math.imul(p(), q())), w, s };
    case '/': case '%': case 'rem': case 'mod': {
      const A = fit(a, w, s).f, B = fit(b, w, s).f;
      return { f: () => {
        const u = A(), v = B();
        if (!v) return fail();
        if (o === '/') return g(Math.trunc(u / v));
        const r = u % v;
        return g((o === 'mod' && r && (r < 0) !== (v < 0) ? r + v : r) + 0);
      }, w, s };
    }
  }
  const A = fit(a, w, s).f, B = fit(b, w, s).f;
  switch (o) {
    case '&': return { f: () => g(A() & B()), w, s };
    case '|': return { f: () => g(A() | B()), w, s };
    case '^': return { f: () => g(A() ^ B()), w, s };
    case '~^': return { f: () => g(~(A() ^ B())), w, s };
    case 'nand': return { f: () => g(~(A() & B())), w, s };
    case 'nor': return { f: () => g(~(A() | B())), w, s };
    default: return no(o);
  }
}

// a function: its body's closures made for each call, its variables its own
function call(n, C) {
  const fn = n.fn;
  if (n.outTargets || fn.static || fn.level || fn.retSlot != null || C.calls.includes(fn) || C.calls.length > 8) no('function');
  if (!scalar(fn.retT)) no('function');
  const inits = fn.frameInit(), S = { v: [] }, I = inits.map(v => (v?.w === undefined ? NaN : numOf(v)));
  const D = { inits: inits.slice(), S, calls: [...C.calls, fn], fn, size: C.size };
  const args = n.args.map((a, k) => { const p = fn.params[k]; if (!p || !scalar(p.t)) no('argument'); D.inits[p.i] = V.mk(p.t.w, 0n, 0n, p.t.s); return [p.i, fit(ex(a, C), p.t.w, !!p.t.s).f]; });
  const body = stmt(fn.body, D, true), N = I.length;
  return { f: () => {
    const v = S.v;
    // (the arguments first: one may call this function too)
    if (args.length === 1) { const x = args[0][1](); for (let i = 0; i < N; i++) v[i] = I[i]; v[args[0][0]] = x; }
    else { const X = args.map(a => a[1]()); for (let i = 0; i < N; i++) v[i] = I[i]; args.forEach((a, k) => { v[a[0]] = X[k]; }); }
    if (bad) return 0;
    return body() === RET ? ret : fail();
  }, w: fn.retT.w, s: !!fn.retT.s };
}

// ---- statements: a closure that returns 0, or how it left (RET, EXIT, NEXT)
// strict: a statement not covered makes the whole unfit (a function's); else the run that comes to it is the interpreter's
function stmt(s, C, strict = false) {
  try { return deeper(stmt1, s, C, strict); } catch (e) {
    if (!(e instanceof Unfit) || strict || e instanceof TooBig) throw e;
    C.lost.push(`${s.k}: ${e.message}`);
    return () => { bad = true; return RET; };
  }
}
function stmt1(s, C, strict) {
  count(C);
  plain(s);
  const sub = x => stmt(x, C, strict);
  switch (s.k) {
    case 'null': return () => 0;
    case 'blk': {
      const L = s.stmts.map(sub), N = L.length;
      if (N === 1) return L[0];
      return () => { for (let i = 0; i < N; i++) { const r = L[i](); if (r) return r; } return 0; };
    }
    case 'asg': return assign(s, C);
    case 'if': {
      // (an elsif chain, thousands of them, #2577: in a loop, as the interpreter's)
      const conds = [], bodies = [];
      let e = s;
      for (; e?.k === 'if'; e = e.else) { plain(e); if (e.q) no('unique'); conds.push(ex(e.c, C).f); bodies.push(sub(e.then)); }
      const last = e ? sub(e) : null, N = conds.length;
      if (N === 1) { const [c] = conds, [a] = bodies; return () => { const v = c(); if (bad) return RET; return v ? a() : last ? last() : 0; }; }
      return () => {
        for (let i = 0; i < N; i++) { const v = conds[i](); if (bad) return RET; if (v) return bodies[i](); }
        return last ? last() : 0;
      };
    }
    case 'case': return choose(s, C, sub);
    case 'forrange': {
      const from = ex(s.from, C).f, to = ex(s.to, C).f, body = sub(s.body), S = C.S, i = s.var, d = s.down ? -1 : 1;
      if (s.varT.w !== 32) no('loop');
      return () => {
        const a = from(), b = to();
        if (bad) return RET;
        for (let k = a; d > 0 ? k <= b : k >= b; k += d) {
          if (++turns > LOOPS) { bad = true; return RET; }
          S.v[i] = k;
          const r = body();
          if (bad) return RET;
          if (r === EXIT) break;
          if (r === RET) return r;
        }
        return 0;
      };
    }
    case 'exit': case 'next': {
      if (s.label) no('label');
      const c = s.c ? ex(s.c, C).f : null, r = s.k === 'exit' ? EXIT : NEXT;
      return () => (!c || c() ? r : 0);
    }
    case 'ret': {
      if (!C.fn || !s.value) no('return');
      const f = fit(ex(s.value, C), C.fn.retT.w, !!C.fn.retT.s).f;
      return () => { ret = f(); return RET; };
    }
    case 'assert': { const c = ex(s.c, C).f; return () => { if (!c()) bad = true; return bad ? RET : 0; }; }
    default: return no(s.k);
  }
}

function choose(s, C, sub) {
  if (s.q || s.ss !== undefined || s.variant !== 'case') no('case');
  const sel = ex(s.sel, C), at = new Map(), ranges = [];
  const L = s.items.map((it, i) => {
    for (const ch of it.choices) {
      if (ch.range) {
        const t = !!s.sel.t.s, a = ex(ch.range.lo, C).v, b = ex(ch.range.hi, C).v;
        if (a === undefined || b === undefined || sel.s !== t) no('range');
        ranges.push([Math.min(a, b), Math.max(a, b), i]);
      } else {
        if (ch.k !== 'c' || ch.val.w !== sel.w || ch.val.d || ch.val.h) no('choice');
        if (ch.val.x) continue;   // (an unknown one: never a known value's)
        const v = as(ex(ch, C), sel.s).v;
        if (ranges.some(r => v >= r[0] && v <= r[1])) no('choices in order');
        if (!at.has(v)) at.set(v, i);
      }
    }
    return sub(it.body);
  });
  const def = s.def ? sub(s.def) : () => 0, f = sel.f;
  const small = !ranges.length && !sel.s && sel.w <= 8 ? Array.from({ length: 2 ** sel.w }, (_, v) => (at.has(v) ? L[at.get(v)] : def)) : null;
  if (small) return () => { const v = f(); return bad ? RET : small[v](); };
  return () => {
    const v = f();
    if (bad) return RET;
    let i = at.get(v);
    if (i === undefined) for (const r of ranges) if (v >= r[0] && v <= r[1]) { i = r[2]; break; }
    return i === undefined ? def() : L[i]();
  };
}

function assign(s, C) {
  const L0 = s.target;
  plain(L0); if (L0.base) plain(L0.base);
  if (s.delay || s.reject || s.intra || s.gate || s.nbl) no('delay');
  const L = s.target, loc = s.loc, here = C.fn ? null : C.at;
  // a signal's whole value copied from a signal, an array's element or a constant, whatever its bits
  if (s.nb && L.k === 'sig' && scalar(L.sig.t) && !s.rng) {
    const from = kept(s.value, C);
    if (from) {
      const e = ex(s.value, C), g = L.sig, wr = whole(L), w = g.t.w, sg = !!g.val.s, num = fit(e, w, sg).f, put = queue(g, wr, maker(w, sg), C);
      return () => {
        here.loc = loc;
        const v = from();
        if (v && v.w === w && (v.x || v.h || v.d)) { sim.nba(wr, V.withSign(v, sg), true); return 0; }
        put(num());
        return bad ? RET : 0;
      };
    }
  }
  const e = ex(s.value, C), v = e.f, lo = s.rng ? s.rng[0] : -Infinity, hi = s.rng ? s.rng[1] : Infinity;
  const val = s.rng ? () => { const x = v(); return x < lo || x > hi ? fail() : x; } : v;
  if (!s.nb) {
    const [n, part] = L.k === 'loc' ? [L, null] : (L.k === 'bit' || L.k === 'slice') && L.base.k === 'loc' ? [L.base, L] : no('target');
    inScope(n, C);
    const v0 = C.inits[n.i], S = C.S, i = n.i, { w } = v0 ?? {}, sg = !!v0?.s;
    if (!scalar(n.t) || !w || w > 32) no('variable');
    const at = () => { if (here) here.loc = loc; };
    if (!part) { const f = fit({ ...e, f: val, v: undefined }, w, sg).f; return () => { at(); const x = f(); if (bad) return RET; S.v[i] = x; return 0; }; }
    const p = bitsAt(part, C), f = bits(fit({ ...e, f: val, v: undefined }, p.w, e.s)).f, g = wrap(w, sg), m = mask(p.w);
    return () => {
      at();
      const x = f(), k = p.f(), o = S.v[i];
      if (bad || o !== o || k < 0 || k + p.w > w) { bad = true; return RET; }
      S.v[i] = g((o & ~(m << k)) | (x << k));
      return 0;
    };
  }
  if (L.k === 'sig') {
    const g = L.sig, w = g.t.w, sg = !!g.val?.s;
    if (!scalar(g.t) || g.val?.w === undefined) no('signal');
    const f = fit({ ...e, f: val, v: undefined }, w, sg).f, put = queue(g, whole(L), maker(w, sg), C);
    return () => { here.loc = loc; const x = f(); if (bad) return RET; put(x); return 0; };
  }
  if ((L.k === 'bit' || L.k === 'slice') && L.base.k === 'sig' && scalar(L.base.sig.t)) {
    const g = L.base.sig, W = g.t.w, p = bitsAt(L, C), f = bits(fit({ ...e, f: val, v: undefined }, p.w, e.s)).f, make = maker(p.w, false), B = whole(L.base), D = driver(g, C), m = mask(p.w);
    const at = [];   // (the writes, one a place)
    return () => {
      here.loc = loc;
      const x = f(), k = p.f();
      if (bad || k < 0 || k + p.w > W) { bad = true; return RET; }
      if (idleBits(g, D, k, m, x)) sim.idleDelta = true;
      else sim.nba(at[k] ??= { ...B, lo: k, w: p.w, whole: false, sub: false, bitsOf: null, part: true }, make(x), true);
      return 0;
    };
  }
  if (L.k === 'elem' && L.base.k === 'sig' && Array.isArray(L.base.sig.val) && scalar(L.t) && !L.base.t.fields) {
    const g = L.base.sig, e0 = g.val[0];
    if (e0?.w === undefined || e0.w > 32) no('element');
    const xf = ex(L.index, C).f, base = L.base.t.lo, N = g.val.length, w = e0.w, sg = !!e0.s, f = fit({ ...e, f: val, v: undefined }, w, sg).f, make = maker(w, sg), B = whole(L.base);
    return () => {
      here.loc = loc;
      const x = f(), k = xf() - base;
      if (bad || k < 0 || k >= N) { bad = true; return RET; }
      sim.nba({ ...B, elem: k, grow: null, lo: 0, w, whole: false, sub: false }, make(x), true);
      return 0;
    };
  }
  return no('target');
}
// what a plain copy's value is, as a four-state value (undefined: outside its array), or null
function kept(n, C) {
  if (n.k === 'c' && n.val?.w) return () => n.val;
  if (n.k === 'sig' && scalar(n.sig.t)) return () => n.sig.val;
  if (n.k !== 'elem' || !scalar(n.t)) return null;
  const a = exA(n.base, C).f, i = ex(n.index, C).f, lo = n.base.t.lo;
  return () => a()[i() - lo];
}
const whole = L => ({ sig: L.sig, elem: null, lo: 0, w: L.t.w, whole: true });
// where a bit or a slice with constant bounds of a vector is: { f: () => its lowest bit, w }
function bitsAt(L, C) {
  if (L.k === 'slice') { const { lo } = L; return { f: () => lo, w: L.t.w }; }
  return { f: place(L.base.t, ex(L.index, C).f), w: 1 };
}
// this process's driver of signal g: { n, m (its driver's value as a number and the bits of
// it assigned; of a signal of several drivers), of and M (the value n is of, and its bits) }
function driver(g, C) {
  let d = C.drivers.get(g);
  if (!d) C.drivers.set(g, d = { n: NaN, m: 0, of: null, M: null });
  return d;
}
// whether bits k up of signal g (m: as many ones), of D its driver, are x with no assignment of it waiting (a
// signal's change is made at its last one, sim-drivers.js): the same value again changes nothing but its delta cycle (sim.idleDelta)
function idleBits(g, D, k, m, x) {
  if (g.queued === sim.nbaQ) return false;
  let n;
  if (g.res) {
    const d = g.res.get(rt.p.id);
    if (!d || g.bidir) return false;
    if (D.of !== d.val || D.M !== d.m) { D.of = d.val; D.M = d.m; D.n = d.val.h || d.val.d ? NaN : numOf(d.val.x ? V.mk(d.val.w, d.val.v, d.val.x & d.m) : d.val); D.m = Number(d.m); }
    if (((D.m >>> k) & m) >>> 0 !== m) return false;
    n = D.n;
  } else {
    const v = g.val;
    if (g.fv !== v) { g.fv = v; g.fn = numOf(v); }
    n = g.fn;
  }
  return n === n && ((n >>> k) & m) >>> 0 === x;
}
// number n assigned to the whole of signal g at the delta's end
function queue(g, wr, make, C) {
  if (g.res) {
    const D = driver(g, C), m = mask(g.t.w);
    return n => {
      if (idleBits(g, D, 0, m, (n & m) >>> 0)) { sim.idleDelta = true; return; }
      sim.nba(wr, make(n), true);
    };
  }
  return n => {
    if (g.queued !== sim.nbaQ) {
      const v = g.val;
      if (g.fv !== v) { g.fv = v; g.fn = numOf(v); }
      if (g.fn === n) { sim.idleDelta = true; return; }
    }
    sim.nba(wr, make(n), true);
  };
}

/** The process p's run on plain numbers (its simulator's signals at their start): { run(sim, rt), lost } (lost: the statements
 *  left to the interpreter), or null when p is not a VHDL process that waits on its signals, nothing of it would gain, or the
 *  functions it calls are more closures than CLOSURES. */
export function fastOf(p) {
  if (p.lang !== 'vhdl' || (p.mode !== 'sens' && p.mode !== 'comb') || !p.triggers?.length || !p.body) return null;
  const C = { inits: p.frameInit ? p.frameInit() : [], S: { v: [] }, calls: [], fn: null, at: { loc: null }, lost: [], drivers: new Map(), size: { n: 0, deep: 0 } };
  let body;
  try { body = stmt(p.body, C); } catch (e) { if (e instanceof Unfit) return null; throw e; }
  if (C.lost.length && p.body.k === 'asg') return null;
  return new Fast(C, body);
}

class Fast {
  constructor(C, body) {
    this.S = C.S; this.at = C.at; this.lost = C.lost; this.body = body;
    this.n = C.inits.length; this.kept = null;   // (the variables' numbers after the last run; null: the frame has them)
    this.runs = 0; this.back = 0; this.rest = 0;   // (its runs, those the interpreter made again, those left to it)
    this.made = 0;   // (all the runs it made, for the tests)
  }

  /** One run of process r on simulator m; false: undone, the interpreter's to make. */
  run(m, r) {
    if (m.drvTx.has(r.p)) return false;   // (its assignments with a delay, which another of the same signal replaces: sim-drivers.js)
    // (undone more than half the times: left to the interpreter for a while)
    if (this.rest) { this.rest--; return false; }
    if (this.back > 64 && this.back * 2 > this.runs) { this.runs = this.back = 0; this.rest = 1000; return false; }
    const { n, S } = this, frame = r.ctx.frame, q = m.nbaQ, q0 = q.length, idle0 = m.idleDelta;
    if (n) {
      if (!this.kept) this.kept = frame.map(v => (v?.w === undefined || v.w > 32 ? NaN : numOf(v)));
      const v = S.v, k = this.kept;
      for (let i = 0; i < n; i++) v[i] = k[i];
    }
    sim = m; rt = r; bad = false; turns = 0;
    this.at.loc = r.ctx.loc;
    this.runs++;
    this.body();
    if (bad) { this.back++; q.length = q0; m.idleDelta = idle0; this.settle(r); return false; }
    if (n) { const v = S.v; S.v = this.kept; this.kept = v; }
    r.ctx.loc = this.at.loc;
    this.made++;
    return true;
  }

  /** The variables' numbers written in process r's frame, which the interpreter and the debugger read. */
  settle(r) {
    if (!this.kept) return;
    const { frame } = r.ctx;
    this.kept.forEach((x, i) => {
      const v = frame[i];
      if (x === x && numOf(v) !== x) frame[i] = { w: v.w, v: BigInt.asUintN(v.w, BigInt(x)), x: 0n, s: v.s };
    });
    this.kept = null;
  }
}
