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
import { ElabError, Scope, bindLvalue, constOf } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, doAssign, evalE, exec, formatTime, runSync } from './interp.js';
import { randomizer } from './rand.js';
import * as V from './values.js';

const INT = { kind: 'integer', w: 32, s: true };
const BIN = new Set(['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>', '==', '!=', '<', '<=', '>', '>=', '&&', '||']);
const SAME = { __proto__: null, '===': '==', '!==': '!=', '<<<': '<<', '>>>': '>>' };
const RANDC_BITS = 16;
// (an integral type: a vector's bits, int, integer, byte… (each a kind of its own); not a real, a string, a handle, an
// array or a record)
const integral = t => t?.w > 0 && !['real', 'str', 'class', 'null', 'queue', 'assoc', 'array'].includes(t.kind) && !t.fields && !t.elem;

/** A class's random properties ({ name, i, width, signed, cyclic }), checked: integral, randc of 16 bits at most; a
 *  library's other ones refused when its randomize() is called (cls.randRefused: UVM's rand arrays, #8665). */
function randVars(cls, library) {
  const out = [];
  cls.props.forEach((p, i) => {
    const q = p.ent.qual || {};
    if (!q.rand && !q.randc) return;
    const no = !integral(p.t) && new ElabError(`rand property '${p.name}' of class '${cls.name}': only an integral one (bit, logic, int…) is randomized`, p.loc);
    if (no && library) { cls.randRefused ??= no; return; }
    if (no) throw no;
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
      case 'expr': return { k: 'expr', e: conv(it.e, ctx), src, ...(it.soft ? { soft: true, loc: it.loc } : {}) };
      case 'impl': return { k: 'impl', c: conv(it.c, ctx), body: convItems(it.body, ctx), src };
      case 'if': return { k: 'if', c: conv(it.c, ctx), then: convItems(it.then, ctx), else: convItems(it.else, ctx), src };
      case 'before': {
        const names = ns => ns.map(n => { const r = ctx.resolve(n, it.loc); if (!r?.v) throw new ElabError(`solve … before names random properties: '${n}' is not one`, it.loc); return r.v; });
        return { k: 'before', first: names(it.first), then: names(it.then), src };
      }
      case 'foreach': {
        // (its items for each element, made when randomize() runs, the array's size known then: checked now on element 0)
        const vars = it.vars.filter(Boolean);
        if (it.vars.length !== 1 || vars.length !== 1) throw new ElabError('foreach in a constraint runs over one dimension: foreach (a[i])', it.loc);
        const arr = bindExpr(ctx.E, it.arr, null, it.loc);
        if (arr.t.kind !== 'queue') throw new ElabError(`foreach in a constraint runs over a queue or a dynamic array: '${it.arr.name}' is not one`, it.loc);
        // (its items and their scope held by a function: a walk of the bound tree does not go into them)
        const at = { E: ctx.E, resolve: ctx.resolve, what: ctx.what, self: ctx.self };
        const node = { k: 'foreach', arr, src, each: k => eachTree(it, at, k) };
        checkDist(node.each(0).tree, true);
        return node;
      }
      case 'dist': {
        const num = e => BigInt(V.toBig(constOf(ctx.E, bindExpr(ctx.E, e, null, it.loc), it.loc)));
        return { k: 'dist', e: conv(it.e, ctx), src, loc: it.loc, items: it.items.map(d => ({ lo: { k: 'num', v: num(d.lo) }, hi: { k: 'num', v: num(d.hi) }, w: num(d.w), each: d.each })) };
      }
    }
    throw new ElabError(`unsupported constraint '${it.k}'`, it.loc);
  });
}

// does expression e read a random property (or, but random only, one of the object's)?
function readsObject(e, ctx, random = false) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(x => readsObject(x, ctx, random));
  if (e.op === 'ref' && !e.path && !e.name.includes('.')) { const r = ctx.resolve(e.name, null); if (r && (r.v || (!random && r.field != null))) return true; }
  return Object.values(e).some(x => typeof x === 'object' && readsObject(x, ctx, random));
}

// a foreach's items (it, parsed) for element k: its variable k in them, converted in ctx with leaves of their own
function eachTree(it, ctx, k) {
  const v = it.vars[0], leaves = [];
  const put = x => (Array.isArray(x) ? x.map(put) : !x || typeof x !== 'object' ? x
    : x.op === 'ref' && x.name === v && !x.path ? { op: 'int', value: String(k) } : Object.fromEntries(Object.entries(x).map(([a, y]) => [a, put(y)])));
  return { tree: convItems(put(it.body), { ...ctx, leaves, loc: it.loc }), leaves };
}
// the tree with its foreach items made for the arrays' elements now (their leaves' values put in)
function expand(tree, o, ctx) {
  return tree.flatMap(c => {
    if (c.k === 'impl') return [{ ...c, body: expand(c.body, o, ctx) }];
    if (c.k === 'if') return [{ ...c, then: expand(c.then, o, ctx), else: expand(c.else, o, ctx) }];
    if (c.k !== 'foreach') return [c];
    const n = evalE(c.arr, ctx).length;
    return Array.from({ length: n }, (_, k) => { const { tree: t, leaves } = c.each(k); return expand(substIds(t, leaves.map(x => leafValue(x, o, ctx))), o, ctx); }).flat();
  });
}
const hasForeach = tree => tree.some(c => c.k === 'foreach' || (c.k === 'impl' && hasForeach(c.body)) || (c.k === 'if' && hasForeach([...c.then, ...c.else])));

function conv(e, ctx) {
  const loc = ctx.loc;
  // (in a constraint block, what reads the object but no random property is a leaf too, this the object, #8665)
  if (!readsObject(e, ctx, !!ctx.self)) return leaf(bindExpr(ctx.E, e, null, loc), ctx);
  // (e inside {…} as the engine's inside: its bounds and its values drawn from the set; the set's items not random)
  if (e.inside && !readsObject(e.inside.items, ctx)) {
    const one = x => leaf(bindExpr(ctx.E, x, null, loc), ctx);
    return { k: 'inside', a: conv(e.inside.a, ctx), set: e.inside.items.map(it => (it.range ? { lo: one(it.range[0]), hi: one(it.range[1]) } : { lo: one(it), hi: one(it) })) };
  }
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
  const vars = randVars(cls, CE.library);
  cls.randVars = vars;
  cls.cons = new Map(cls.base?.cons);
  // (the blocks' scope: the class's, this the object randomize() solves for, #8665)
  const KE = { ...CE, sc: new Scope(CE.sc) };
  KE.sc.def('this', { kind: 'node', node: { k: 'svc', op: 'rself', t: { kind: 'class', cls, w: 0 } } });
  for (const d of decls) {
    if (decls.filter(x => x.name === d.name).length > 1) throw new ElabError(`constraint '${d.name}' is declared twice in class '${cls.name}'`, d.loc);
    const leaves = [], resolve = classResolve(cls, vars);
    const ctx = { E: KE, resolve: (n) => resolve(n), leaves, loc: d.loc, what: `constraint ${d.name}`, self: true };
    const tree = d.items.map(it => convItems([it], { ...ctx, loc: it.loc })[0]);
    checkDist(tree);
    cls.cons.set(d.name, { tree, leaves });
  }
}

// (the engine's rule: a dist is a constraint of its own, not inside if or ->; and a soft one, Silinx's)
function checkDist(tree, inner = false) {
  for (const c of tree) {
    if (c.k === 'dist' && inner) throw new ElabError(`a dist is a constraint of its own, not inside if or -> (${c.src})`, c.loc);
    if (c.soft && inner) throw new ElabError(`a soft constraint inside if or -> is not supported: write it at the block's top (${c.src})`, c.loc);
    if (c.k === 'impl') checkDist(c.body, true);
    if (c.k === 'if') checkDist([...c.then, ...c.else], true);
  }
}

// a with block's constraints compiled: names resolved by `resolve` first, then bound in E
function withTree(E, withC, resolve, loc) {
  if (!withC) return null;
  const leaves = [];
  const tree = withC.constraints.map(it => convItems([it], { E, resolve, leaves, what: 'randomize() with', loc: it.loc ?? loc })[0]);
  checkDist(tree);
  return { tree, leaves };
}
const whereOf = loc => `${loc?.file ?? ''}:${loc?.line ?? 0}:${loc?.col ?? 0}`;

/** h.randomize() [with { … }] (stmt false: a value, 1 or 0) or h.srandom(seed) (a statement) of class handle node h;
 *  hooks: Map class -> { pre, post } statements, its pre_randomize() / post_randomize() (sv-class.js's hookStmts). */
export function randomizeNode(E, h, m, args, withC, loc, stmt, hooks = null) {
  const cls = h.t.cls;
  if (m === 'srandom') {
    if (!stmt) throw new ElabError('srandom(seed) is a statement: it returns nothing', loc);
    if (args.length !== 1 || withC) throw new ElabError('srandom takes one argument, the seed', loc);
    return { k: 'svtask', m, obj: h, seed: bindExpr(E, args[0], INT, loc), loc };
  }
  if (stmt) throw new ElabError("randomize() returns 1 or 0: use its value (if (!h.randomize()) …, assert (h.randomize())), or void'(h.randomize())", loc);
  if (args.length) throw new ElabError('randomize(v, …) of chosen variables is not supported: randomize() randomizes the rand properties', loc);
  // (in the library itself, UVM's send_request for any item: refused only if it runs, #8665)
  for (let c = cls; c; c = c.base) {
    if (c.randRefused && E.library) return { k: 'svc', op: 'rnd', refused: c.randRefused.message, t: INT };
    if (c.randRefused) throw new ElabError(c.randRefused.message, loc);
  }
  // (a name of the object's class first, then the caller's, IEEE 1800-2017 18.7)
  const w = withTree(E, withC, classResolve(cls, cls.randVars), loc);
  return { k: 'svc', op: 'rnd', obj: h, with: w, hooks, site: Symbol('randomize'), where: whereOf(loc), loc, t: INT };
}

/** h.x.rand_mode(on) / h.rand_mode(on) / h.c.constraint_mode(on) / h.constraint_mode(on) (statements), h.x.rand_mode()
 *  and h.c.constraint_mode() (values, 1 or 0): member the property's or the block's name, null for all (#8821). */
export function modeNode(E, h, m, member, args, loc, stmt) {
  const cls = h.t.cls, what = m === 'rand_mode' ? 'random property' : 'constraint';
  if (member != null) {
    const ok = m === 'rand_mode' ? cls.randVars.some(v => v.name === member) : cls.cons.has(member);
    if (!ok) throw new ElabError(`'${member}' is not a ${what} of class '${cls.name}'`, loc);
  }
  if (!stmt) {
    if (member == null || args.length) throw new ElabError(`${m}() as a value is one ${what}'s: h.${m === 'rand_mode' ? 'x' : 'c'}.${m}(), 1 or 0`, loc);
    return { k: 'svc', op: 'mode', m, obj: h, member, t: INT };
  }
  if (args.length !== 1) throw new ElabError(`${m}(on) takes one argument: 0 turns it off, 1 on`, loc);
  return { k: 'svtask', m, obj: h, member, on: bindExpr(E, args[0], INT, loc), loc };
}
const modes = o => (o.rnd ??= { seed: mix(o.id, 0x5eed), solvers: new Map() });

/** h.x.rand_mode(on) / h.c.constraint_mode(on), run. */
export function execMode(s, ctx) {
  const o = evalE(s.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${s.m}() called`);
  const st = modes(o), key = s.m === 'rand_mode' ? 'randOff' : 'consOff', on = V.toNum(evalE(s.on, ctx)) !== 0;
  const all = s.m === 'rand_mode' ? o.cls.randVars.map(v => v.name) : [...o.cls.cons.keys()];
  st[key] ??= new Set();
  for (const n of s.member != null ? [s.member] : all) on ? st[key].delete(n) : st[key].add(n);
}
/** h.x.rand_mode() / h.c.constraint_mode(): 1 on, 0 off. */
function evalMode(n, ctx) {
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError(`null handle: its ${n.m}() called`);
  const off = o.rnd?.[n.m === 'rand_mode' ? 'randOff' : 'consOff'];
  return V.fromInt(off?.has(n.member) ? 0 : 1, 32, true);
}

/** std::randomize(v, …) [with { … }] (#8821, IEEE 1800-2017 18.12): the variables given, each integral, new values
 *  within the with block's constraints (a name among them a variable, any other the caller's). */
export function stdRandomizeNode(E, args, withC, loc, stmt) {
  if (stmt) throw new ElabError("std::randomize() returns 1 or 0: use its value, or void'(std::randomize(…))", loc);
  if (!args.length) throw new ElabError('std::randomize(v, …) takes the variables to randomize', loc);
  const vars = args.map(a => {
    if (a.op !== 'ref' || a.path || a.name.includes('.')) throw new ElabError('std::randomize randomizes variables: give each by its name', loc);
    const L = bindLvalue(E, a, loc), t = bindExpr(E, a, null, loc).t;
    if (!integral(t)) throw new ElabError(`std::randomize: '${a.name}' is not integral (bit, logic, int…)`, loc);
    return { name: a.name, width: t.w, signed: !!t.s, L, t };
  });
  const w = withTree(E, withC, n => (vars.some(v => v.name === n) ? { v: n } : null), loc);
  return { k: 'svc', op: 'srnd', vars, with: w, where: whereOf(loc), loc, t: INT };
}

// a leaf's value: a property of the object, or a value bound elsewhere
const leafValue = (x, o, ctx) => {
  const v = x.field != null ? o.f[x.field] : evalE(x, ctx);
  if (v.x) throw new SimError('a constraint reads a value with x or z bits');
  return BigInt(V.toBig(v));
};
// the tree with its leaves' values (`@k`) and its fixed variables' (a random property whose rand_mode is off) put in
function substIds(x, vals, fixed = new Map()) {
  if (Array.isArray(x)) return x.map(y => substIds(y, vals, fixed));
  if (!x || typeof x !== 'object') return x;
  if (x.k === 'id' && x.name[0] === '@') return { k: 'num', v: vals[+x.name.slice(1)] };
  if (x.k === 'id' && fixed.has(x.name)) return { k: 'num', v: fixed.get(x.name) };
  if (x.k === 'before') {   // (solve … before … of the variables still random)
    const keep = ns => ns.filter(n => !fixed.has(n));
    return { ...x, first: keep(x.first), then: keep(x.then) };
  }
  const out = {};
  for (const [k, v] of Object.entries(x)) out[k] = typeof v === 'object' ? substIds(v, vals, fixed) : v;
  return out;
}
const mix = (a, b) => (Math.imul(a ^ (b >>> 0), 0x9e3779b1) + 0x7f4a7c15) >>> 0;
function seedOf(s) { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; }
const dropEmpty = tree => tree.filter(c => c.k !== 'before' || (c.first.length && c.then.length));

// a solver of vars under tree: its soft constraints (IEEE 1800-2017 18.5.14) kept from the highest priority (the last)
// down, each while it can be met with the hard ones and those kept before it; a soft one that cannot is left out
function solver(vars, tree, seed) {
  const hard = tree.filter(c => !c.soft), soft = tree.filter(c => c.soft).map(({ soft: _, ...c }) => c);
  const make = cs => randomizer({ vars, constraints: dropEmpty(cs), seed });
  if (!soft.length) return make(hard);
  const meets = cs => { try { make(cs).next(); return true; } catch { return false; } };
  if (meets([...hard, ...soft])) return make([...hard, ...soft]);
  let kept = [];
  for (let i = soft.length - 1; i >= 0; i--) if (meets([...hard, soft[i], ...kept])) kept = [soft[i], ...kept];
  return make([...hard, ...kept]);
}

/** randomize()'s value: 1 when every constraint is met (the random properties written), else 0 (a warning). */
function evalRandomize(n, ctx) {
  const o = evalE(n.obj, ctx);
  if (!o.cls) throw new SimError('null handle: its randomize() called');
  const cls = o.cls, st = modes(o);
  const hook = (k) => { for (let c = cls; c; c = c.base) { const s = n.hooks?.get(c)?.[k]; if (s) return runSync(exec(s, ctx)); } };
  hook('pre');   // (pre_randomize(), the object's class's, IEEE 1800-2017 18.6.2)
  const vars = (cls.randVars ?? []).filter(v => !st.randOff?.has(v.name));
  const fixed = new Map((cls.randVars ?? []).filter(v => st.randOff?.has(v.name)).map(v => [v.name, BigInt(V.toBig(o.f[v.i]))]));
  const parts = [...(cls.cons ?? new Map())].filter(([name]) => !st.consOff?.has(name)).map(([, p]) => p).concat(n.with ? [n.with] : []);
  const was = ctx.rndSelf;
  ctx.rndSelf = o;
  let vals, trees;
  try {
    vals = parts.map(p => p.leaves.map(x => leafValue(x, o, ctx)));
    trees = parts.map(p => (hasForeach(p.tree) ? expand(p.tree, o, ctx) : p.tree));
  } finally { ctx.rndSelf = was; }
  const made = trees.map((t, k) => (t === parts[k].tree ? '' : JSON.stringify(t, (_, v) => (typeof v === 'bigint' ? `${v}` : v))));
  const key = [...vals.map(v => v.join(',')), ...made, [...fixed].join(','), [...(st.consOff ?? [])].join(',')].join('|');
  const sk = `${cls.name}|${n.where}|${key}`;   // (each call's own seed, from where it is written)
  let r = st.solvers.get(n.site)?.get(key);
  if (!r) {
    const tree = parts.flatMap((p, k) => substIds(trees[k], vals[k], fixed));
    try {
      r = solver(vars.map(v => ({ name: v.name, width: v.width, signed: v.signed, cyclic: v.cyclic })), tree, mix(st.seed, seedOf(sk)));
    } catch (e) { return failed(cls.name, e, ctx); }
    if (!st.solvers.has(n.site)) st.solvers.set(n.site, new Map());
    st.solvers.get(n.site).set(key, r);
  }
  let got;
  try { got = r.next(); } catch (e) { return failed(cls.name, e, ctx); }
  for (const v of vars) o.f[v.i] = V.fromInt(got.get(v.name), v.width, v.signed);
  hook('post');   // (post_randomize(), only when it succeeded)
  return V.fromInt(1, 32, true);
}
function failed(what, e, ctx) {
  ctx.sim?.emit({ kind: 'warning', text: `${what.startsWith('std::') ? what : `randomize() of class '${what}'`} failed at ${formatTime(ctx.sim?.now ?? 0)}: ${e.message.replace(/^constraint: /, '')}` });
  return V.fromInt(0, 32, true);
}

// std::randomize's value: the variables written, 1; else 0 and a warning
function evalStdRandomize(n, ctx) {
  const vals = n.with ? n.with.leaves.map(x => leafValue(x, null, ctx)) : [];
  const tree = n.with ? expand(n.with.tree, null, ctx) : [];
  const store = (ctx.sim ?? ctx).stdRnd ??= new Map();
  const key = `${n.where}|${vals.join(',')}${n.with && hasForeach(n.with.tree) ? `|${JSON.stringify(tree, (_, v) => (typeof v === 'bigint' ? `${v}` : v))}` : ''}`;
  let r = store.get(key);
  if (!r) {
    try { r = solver(n.vars.map(v => ({ name: v.name, width: v.width, signed: v.signed })), substIds(tree, vals), seedOf(key)); } catch (e) { return failed('std::randomize()', e, ctx); }
    store.set(key, r);
  }
  let got;
  try { got = r.next(); } catch (e) { return failed('std::randomize()', e, ctx); }
  for (const v of n.vars) doAssign({ target: v.L, value: { k: 'c', val: V.fromInt(got.get(v.name), v.width, v.signed), t: v.t }, nb: false }, ctx);
  return V.fromInt(1, 32, true);
}

/** The randomization's values: randomize(), std::randomize(), rand_mode() / constraint_mode(). */
export function evalRand(n, ctx) {
  if (n.refused) throw new SimError(n.refused);
  if (n.op === 'rnd') return evalRandomize(n, ctx);
  if (n.op === 'srnd') return evalStdRandomize(n, ctx);
  return evalMode(n, ctx);
}

/** h.srandom(seed): the object's randomization started again from seed (its rand_mode and constraint_mode kept). */
export function execSrandom(s, ctx) {
  const o = evalE(s.obj, ctx);
  if (!o.cls) throw new SimError('null handle: its srandom() called');
  const st = modes(o);
  o.rnd = { ...st, seed: mix(V.toNum(evalE(s.seed, ctx)) >>> 0, 0x5eed), solvers: new Map() };
}
