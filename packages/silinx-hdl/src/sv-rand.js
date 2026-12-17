// Silinx - SystemVerilog's randomization in test benches (#8821, #8664 phase 4; IEEE 1800-2017 18): a class's rand and
// randc properties, its constraint blocks (a derived class's over its base's of the same name), obj.randomize() and
// obj.randomize() with { … }, obj.srandom(seed), on the constrained-random engine (rand.js, #8689). Loaded with the
// classes (sv-class.js), on first use.
//
// A constraint block, parsed (verilog/parser-refuse.js's constraintItem), becomes the engine's tree once, when its class
// is declared (compileCons): a random property is a variable (its name, its width and sign, randc: cyclic); anything
// else it reads (a property that is not random, a constant, a parameter; in a with block, the caller's variables too)
// is a leaf, `@k`, its value read when randomize() runs (a constant's at once). randomize() solves the object's class's
// constraints and its with block's: one solver per object, per call and per leaves' values (the engine's randc and its
// stream stay with it), seeded from the object (its number, or srandom's seed), so a run replays. When the constraints
// cannot be met, randomize() returns 0, the properties as they were, and a warning names the conflict.
import { ElabError, constOf } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, evalE, formatTime } from './interp.js';
import { randomizer } from './rand.js';
import * as V from './values.js';

const INT = { kind: 'integer', w: 32, s: true };
const BIN = new Set(['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>', '==', '!=', '<', '<=', '>', '>=', '&&', '||']);
const SAME = { '===': '==', '!==': '!=', '<<<': '<<', '>>>': '>>' };
const RANDC_BITS = 16;
// (an integral type: a vector's bits, int, integer, byte… (each a kind of its own); not a real, a string, a handle, an
// array or a record)
const integral = t => t?.w > 0 && !['real', 'str', 'class', 'null', 'queue', 'assoc', 'array'].includes(t.kind) && !t.fields && !t.elem;

/** A class's random properties ({ name, i, width, signed, cyclic }), checked: integral, randc of 16 bits at most. */
function randVars(cls) {
  const out = [];
  cls.props.forEach((p, i) => {
    const q = p.ent.qual || {};
    if (!q.rand && !q.randc) return;
    if (!integral(p.t)) throw new ElabError(`rand property '${p.name}' of class '${cls.name}': only an integral one (bit, logic, int…) is randomized`, p.loc);
    if (q.randc && p.t.w > RANDC_BITS) throw new ElabError(`randc property '${p.name}' of class '${cls.name}': at most ${RANDC_BITS} bits (${p.t.w})`, p.loc);
    out.push({ name: p.name, i, width: p.t.w, signed: !!p.t.s, cyclic: !!q.randc });
  });
  return out;
}

// the engine's tree of a constraint block's items; names resolved by `resolve` (name -> { v } a variable's name,
// { field: i } a property read, { node } a value bound elsewhere), the leaves pushed to `leaves`
function convItems(items, ctx) {
  return items.map(it => {
    const src = `${ctx.what} (line ${it.loc?.line ?? '?'})`;
    switch (it.k) {
      case 'expr': return { k: 'expr', e: conv(it.e, ctx), src };
      case 'impl': return { k: 'impl', c: conv(it.c, ctx), body: convItems(it.body, ctx), src };
      case 'if': return { k: 'if', c: conv(it.c, ctx), then: convItems(it.then, ctx), else: convItems(it.else, ctx), src };
      case 'before': {
        const names = ns => ns.map(n => { const r = ctx.resolve(n, it.loc); if (!r?.v) throw new ElabError(`solve … before names random properties: '${n}' is not one`, it.loc); return r.v; });
        return { k: 'before', first: names(it.first), then: names(it.then), src };
      }
      case 'dist': {
        const num = e => BigInt(V.toBig(constOf(ctx.E, bindExpr(ctx.E, e, null, it.loc), it.loc)));
        return { k: 'dist', e: conv(it.e, ctx), src, loc: it.loc, items: it.items.map(d => ({ lo: { k: 'num', v: num(d.lo) }, hi: { k: 'num', v: num(d.hi) }, w: num(d.w), each: d.each })) };
      }
    }
    throw new ElabError(`unsupported constraint '${it.k}'`, it.loc);
  });
}

// does expression e read a random property (or one of the object's)?
function readsObject(e, ctx) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(x => readsObject(x, ctx));
  if (e.op === 'ref' && !e.path && !e.name.includes('.')) { const r = ctx.resolve(e.name, null); if (r && (r.v || r.field != null)) return true; }
  return Object.values(e).some(x => typeof x === 'object' && readsObject(x, ctx));
}

function conv(e, ctx) {
  const loc = ctx.loc;
  if (!readsObject(e, ctx)) return leaf(bindExpr(ctx.E, e, null, loc), ctx);
  switch (e.op) {
    case 'ref': {
      const r = ctx.resolve(e.name, loc);
      if (r.v) return { k: 'id', name: r.v };
      return leaf({ field: r.field }, ctx);
    }
    case 'binary': {
      const o = SAME[e.o] ?? e.o;
      if (!BIN.has(o)) break;
      return { k: 'bin', op: o, a: conv(e.a, ctx), b: conv(e.b, ctx) };
    }
    case 'unary':
      if (!['!', '~', '-'].includes(e.o)) break;
      return { k: 'un', op: e.o, a: conv(e.a, ctx) };
    case 'cond': return { k: 'cond', c: conv(e.cond, ctx), a: conv(e.then, ctx), b: conv(e.else, ctx) };
    case 'index': {   // (a random property's bit, x[k]: (x >> k) & 1, k a constant)
      if (readsObject(e.index, ctx)) break;
      const k = BigInt(V.toBig(constOf(ctx.E, bindExpr(ctx.E, e.index, null, loc), loc)));
      return { k: 'bin', op: '&', a: { k: 'bin', op: '>>', a: conv(e.base, ctx), b: { k: 'num', v: k } }, b: { k: 'num', v: 1n } };
    }
  }
  throw new ElabError(`a constraint on a random property: '${e.op === 'binary' || e.op === 'unary' ? e.o : e.op}' is not supported (relations, arithmetic, logic, ?:, inside, a constant bit)`, loc);
}

// a value the constraint reads, not random: a constant at once, else a leaf read when randomize() runs
function leaf(x, ctx) {
  if (x.field == null) {
    try { return { k: 'num', v: BigInt(V.toBig(constOf(ctx.E, x, ctx.loc))) }; } catch (e) { if (!(e instanceof ElabError)) throw e; }
    if (!integral(x.t)) throw new ElabError('a constraint reads an integral value: not a real, a string, a handle or an array', ctx.loc);
  }
  ctx.leaves.push(x);
  return { k: 'id', name: `@${ctx.leaves.length - 1}` };
}

// a class's names: its random properties, the others (read from the object), else bound in E
const classResolve = (cls, vars) => (name) => {
  const i = cls.props.findLastIndex(p => p.name === name);
  if (i >= 0) return vars.some(v => v.i === i) ? { v: name } : { field: i };
  return null;
};

/** A class's constraint blocks compiled (cls.cons: Map name -> { tree, leaves }), its base's first, its own over them. */
export function declareConstraints(CE, cls, decls = []) {
  const vars = randVars(cls);
  cls.randVars = vars;
  cls.cons = new Map(cls.base?.cons);
  for (const d of decls) {
    if (decls.filter(x => x.name === d.name).length > 1) throw new ElabError(`constraint '${d.name}' is declared twice in class '${cls.name}'`, d.loc);
    const leaves = [], resolve = classResolve(cls, vars);
    const ctx = { E: CE, resolve: (n) => resolve(n), leaves, loc: d.loc, what: `constraint ${d.name}` };
    const tree = d.items.map(it => convItems([it], { ...ctx, loc: it.loc })[0]);
    checkDist(tree);
    cls.cons.set(d.name, { tree, leaves });
  }
}

// (the engine's rule: a dist is a constraint of its own, not inside if or ->)
function checkDist(tree, inner = false) {
  for (const c of tree) {
    if (c.k === 'dist' && inner) throw new ElabError(`a dist is a constraint of its own, not inside if or -> (${c.src})`, c.loc);
    if (c.k === 'impl') checkDist(c.body, true);
    if (c.k === 'if') checkDist([...c.then, ...c.else], true);
  }
}

/** h.randomize() [with { … }] (stmt false: a value, 1 or 0) or h.srandom(seed) (a statement) of class handle node h. */
export function randomizeNode(E, h, m, args, withC, loc, stmt) {
  const cls = h.t.cls;
  if (m === 'srandom') {
    if (!stmt) throw new ElabError('srandom(seed) is a statement: it returns nothing', loc);
    if (args.length !== 1 || withC) throw new ElabError('srandom takes one argument, the seed', loc);
    return { k: 'svtask', m, obj: h, seed: bindExpr(E, args[0], INT, loc), loc };
  }
  if (stmt) throw new ElabError("randomize() returns 1 or 0: use its value (if (!h.randomize()) …, assert (h.randomize())), or void'(h.randomize())", loc);
  if (args.length) throw new ElabError('randomize(v, …) of chosen variables is not supported: randomize() randomizes the rand properties', loc);
  let w = null;
  if (withC) {
    // (a name of the object's class first, then the caller's, IEEE 1800-2017 18.7)
    const own = classResolve(cls, cls.randVars), leaves = [];
    const ctx = { E, resolve: (n) => own(n), leaves, what: 'randomize() with', loc };
    const tree = withC.constraints.map(it => convItems([it], { ...ctx, loc: it.loc ?? loc })[0]);
    checkDist(tree);
    w = { tree, leaves };
  }
  return { k: 'svc', op: 'rnd', obj: h, with: w, site: Symbol('randomize'), where: `${loc?.file ?? ''}:${loc?.line ?? 0}:${loc?.col ?? 0}`, loc, t: INT };
}

// a leaf's value: a property of the object, or a value bound elsewhere
const leafValue = (x, o, ctx) => {
  const v = x.field != null ? o.f[x.field] : evalE(x, ctx);
  if (v.x) throw new SimError('a constraint reads a value with x or z bits');
  return BigInt(V.toBig(v));
};
function substIds(x, vals) {
  if (Array.isArray(x)) return x.map(y => substIds(y, vals));
  if (!x || typeof x !== 'object') return x;
  if (x.k === 'id' && x.name[0] === '@') return { k: 'num', v: vals[+x.name.slice(1)] };
  const out = {};
  for (const [k, v] of Object.entries(x)) out[k] = typeof v === 'object' ? substIds(v, vals) : v;
  return out;
}
const mix = (a, b) => (Math.imul(a ^ (b >>> 0), 0x9e3779b1) + 0x7f4a7c15) >>> 0;
function seedOf(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }

/** randomize()'s value: 1 when every constraint is met (the random properties written), else 0 (a warning). */
export function evalRandomize(n, ctx) {
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError('null handle: its randomize() called');
  const cls = o.cls, vars = cls.randVars ?? [];
  const parts = [...(cls.cons ?? new Map()).values(), ...(n.with ? [n.with] : [])];
  const vals = parts.map(p => p.leaves.map(x => leafValue(x, o, ctx)));
  const key = vals.map(v => v.join(',')).join('|');
  o.rnd ??= { seed: mix(o.id, 0x5eed), solvers: new Map() };
  const sk = `${cls.name}|${n.where}|${key}`;   // (each call's own seed, from where it is written)
  let r = o.rnd.solvers.get(n.site)?.get(key);
  if (!r) {
    const tree = parts.flatMap((p, k) => substIds(p.tree, vals[k]));
    try {
      r = randomizer({ vars: vars.map(v => ({ name: v.name, width: v.width, signed: v.signed, cyclic: v.cyclic })), constraints: tree, seed: mix(o.rnd.seed, seedOf(sk)) });
    } catch (e) { return failed(cls, e, ctx); }
    if (!o.rnd.solvers.has(n.site)) o.rnd.solvers.set(n.site, new Map());
    o.rnd.solvers.get(n.site).set(key, r);
  }
  let got;
  try { got = r.next(); } catch (e) { return failed(cls, e, ctx); }
  for (const v of vars) o.f[v.i] = V.fromInt(got.get(v.name), v.width, v.signed);
  return V.fromInt(1, 32, true);
}
function failed(cls, e, ctx) {
  ctx.sim?.emit({ kind: 'warning', text: `randomize() of class '${cls.name}' failed at ${formatTime(ctx.sim?.now ?? 0)}: ${e.message.replace(/^constraint: /, '')}` });
  return V.fromInt(0, 32, true);
}

/** h.srandom(seed): the object's randomization started again from seed. */
export function execSrandom(s, ctx) {
  const o = evalE(s.obj, ctx);
  if (!o.cls) throw new SimError('null handle: its srandom() called');
  o.rnd = { seed: mix(V.toNum(evalE(s.seed, ctx)) >>> 0, 0x5eed), solvers: new Map() };
}
