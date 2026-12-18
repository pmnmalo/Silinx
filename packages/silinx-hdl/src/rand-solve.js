// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The constraints' solver (#8689, core/rand.js), with SystemVerilog's meaning (IEEE 1800 §18.5): every constraint met;
// a dist's values as likely as their weights; solve … before …: the first variables' values drawn as if alone (each
// as likely), then the others'; randc: a variable's values each once before any repeats.
//
// The variables are solved in groups: those a constraint ties together. A group whose values are few (EXACT: 2^20
// combinations at most) is solved exactly: its solutions listed once, each draw one of them, uniform (or by its dist
// weights), as the standard asks. A larger group is searched: each variable drawn in turn within the bounds its own
// constraints give (a dist's values by weight), the constraints met checked as soon as their variables have values,
// a variable drawn again or the whole group started again when one fails: near uniform (solved: 'search'). A group of
// one variable is exact either way (uniform draws, those that fail its constraints drawn again).
import { evalExpr, holds, varsOf, distWeight } from './rand-expr.js';

const EXACT = 1n << 20n, TRIES = 64, RESTARTS = 200, RANDC_BITS = 16;

export function solver(vars, tree, streamOf) {
  const byName = new Map(vars.map(v => [v.name, v]));
  for (const c of tree) {
    for (const n of varsOf(c)) if (!byName.has(n)) throw new Error(`constraint: unknown variable '${n}' in "${c.src}"`);
    const nested = (cs) => cs.some(x => x.k === 'dist' || (x.k === 'impl' && nested(x.body)) || (x.k === 'if' && nested([...x.then, ...x.else])));
    if ((c.k === 'impl' && nested(c.body)) || (c.k === 'if' && nested([...c.then, ...c.else]))) throw new Error(`constraint: a dist is a constraint of its own, not inside if or -> ("${c.src}")`);
  }
  for (const v of vars) if (v.cyclic && v.width > RANDC_BITS) throw new Error(`randc ${v.name}: at most ${RANDC_BITS} bits (${v.width})`);
  // (the groups: union-find over the variables each constraint reads; solve … before … ties none)
  const up = new Map(vars.map(v => [v.name, v.name]));
  const find = (n) => (up.get(n) === n ? n : find(up.get(n)));
  for (const c of tree) {
    if (c.k === 'before') continue;
    const ns = [...varsOf(c)];
    for (const n of ns.slice(1)) up.set(find(n), find(ns[0]));
  }
  const groups = new Map();
  for (const v of vars) {
    const g = groups.get(find(v.name)) ?? { vars: [], cons: [] };
    g.vars.push(v);
    groups.set(find(v.name), g);
  }
  for (const c of tree) {
    const ns = [...varsOf(c)];
    if (c.k === 'before') { for (const g of groups.values()) if (ns.some(n => g.vars.some(v => v.name === n))) g.cons.push(c); continue; }
    if (ns.length) groups.get(find(ns[0])).cons.push(c);
    else if (!holds(c, new Map())) throw new Error(`constraint: "${c.src}" is never met`);
  }
  const solvers = [...groups.values()].map((g) => {
    const size = g.vars.reduce((n, v) => n * (v.domain[1] - v.domain[0] + 1n), 1n), rnd = streamOf(g.vars.map(v => v.name).join(','));
    return g.vars.length > 1 && size <= EXACT ? exact(g, size, rnd) : search(g, rnd);
  });
  return {
    get solved() { return solvers.every(s => s.exact) ? 'exact' : 'search'; },
    next() {
      const env = new Map();
      for (const s of solvers) s.draw(env);
      return env;
    },
  };
}

// the order of a group's draws: randc first, then solve … before …'s first variables, then the others
function firsts(g) {
  const first = new Set(g.cons.filter(c => c.k === 'before').flatMap(c => c.first));
  return g.vars.filter(v => v.cyclic).concat(g.vars.filter(v => !v.cyclic && first.has(v.name)));
}

// randc: a permutation of `values`, drawn again when it is used up
function cycler(values, rnd) {
  let left = [];
  return {
    next(ok = () => true) {
      for (let pass = 0; pass < 2; pass++) {
        if (!left.length) {
          left = values.slice();
          for (let i = left.length - 1; i > 0; i--) { const j = Number(rnd.below(BigInt(i + 1))); [left[i], left[j]] = [left[j], left[i]]; }
        }
        const i = left.findIndex(ok);
        if (i >= 0) return left.splice(i, 1)[0];
        left = [];
      }
      return null;
    },
  };
}

function exact(g, size, rnd) {
  const cons = g.cons.filter(c => c.k !== 'before'), dists = cons.filter(c => c.k === 'dist'), names = g.vars.map(v => v.name);
  const list = (cs) => {
    const sols = [], weights = [], env = new Map();
    for (let i = 0n; i < size; i++) {
      let r = i;
      for (const v of g.vars) { const n = v.domain[1] - v.domain[0] + 1n; env.set(v.name, v.domain[0] + (r % n)); r /= n; }
      if (!cs.every(c => holds(c, env))) continue;
      let w = 1n;
      for (const d of dists) w *= distWeight(d, env);
      if (w === 0n) continue;
      sols.push(names.map(n => env.get(n)));
      weights.push(w);
    }
    return { sols, weights };
  };
  const { sols, weights } = list(cons);
  if (!sols.length) throw new Error(conflict(g, cons, (cs) => list(cs).sols.length > 0));
  const order = firsts(g).map(v => names.indexOf(v.name));
  const cyc = new Map(order.filter(i => g.vars[i].cyclic).map(i => [i, cycler([...new Set(sols.map(s => s[i]))], rnd)]));
  const pick = (idx) => idx[rnd.pick(idx.map(j => weights[j]))];
  return {
    exact: true,
    draw(env) {
      let idx = sols.map((_, j) => j);
      for (const i of order) {   // (each first variable's value: as likely as any other it can take, or by its own dist, #8825)
        const vals = [...new Set(idx.map(j => sols[j][i]))];
        const own = dists.filter(d => { const vs = varsOf(d); return vs.size === 1 && vs.has(names[i]); });
        const w = vals.map(x => own.reduce((p, d) => p * distWeight(d, new Map([[names[i], x]])), 1n));
        const v = cyc.has(i) ? cyc.get(i).next(x => vals.includes(x)) : vals[rnd.pick(w)];
        idx = idx.filter(j => sols[j][i] === v);
      }
      const s = sols[pick(idx)];
      names.forEach((n, i) => env.set(n, s[i]));
    },
  };
}

// a variable's bounds and values from its own constraints (`v op number`, `number op v`, `v inside {numbers}`, a dist)
function bounds(v, cons) {
  let [lo, hi] = v.domain;
  const isV = (e) => e.k === 'id' && e.name === v.name, num = (e) => (varsOf(e).size ? null : evalExpr(e, new Map()));
  let dist = null, inset = null;
  for (const c of cons) {
    if (c.k === 'dist' && isV(c.e)) { dist = c; continue; }
    // (v inside {numbers}: its bounds, and its values drawn from the set, each as likely, as a dist of := 1, #8827)
    if (c.k === 'expr' && c.e.k === 'inside' && isV(c.e.a)) {
      const set = c.e.set.map(r => ({ lo: num(r.lo), hi: num(r.hi) }));
      if (set.some(r => r.lo == null || r.hi == null)) continue;
      const live = set.filter(r => r.lo <= r.hi);
      if (!live.length) { lo = hi + 1n; continue; }
      const min = live.reduce((m, r) => (r.lo < m ? r.lo : m), live[0].lo), max = live.reduce((m, r) => (r.hi > m ? r.hi : m), live[0].hi);
      lo = lo > min ? lo : min; hi = hi < max ? hi : max;
      inset = { k: 'dist', items: live.map(r => ({ lo: { k: 'num', v: r.lo }, hi: { k: 'num', v: r.hi }, w: 1n, each: true })) };
      continue;
    }
    if (c.k !== 'expr' || c.e.k !== 'bin') continue;
    const { op, a, b } = c.e;
    const [x, k, rel] = isV(a) && num(b) != null ? [a, num(b), op] : isV(b) && num(a) != null ? [b, num(a), { '<': '>', '<=': '>=', '>': '<', '>=': '<=' }[op] ?? op] : [];
    if (!x) continue;
    if (rel === '==') { lo = lo > k ? lo : k; hi = hi < k ? hi : k; }
    if (rel === '<') hi = hi < k - 1n ? hi : k - 1n;
    if (rel === '<=') hi = hi < k ? hi : k;
    if (rel === '>') lo = lo > k + 1n ? lo : k + 1n;
    if (rel === '>=') lo = lo > k ? lo : k;
  }
  return { lo, hi, dist: dist ?? inset };
}

function search(g, rnd) {
  const cons = g.cons.filter(c => c.k !== 'before'), order = [...firsts(g)];
  for (const v of g.vars) if (!order.includes(v)) order.push(v);
  const own = new Map(order.map(v => [v.name, cons.filter(c => { const ns = varsOf(c); return ns.size === 1 && ns.has(v.name); })]));
  const b = new Map(order.map(v => [v.name, bounds(v, own.get(v.name))]));
  for (const v of order) {
    const { lo, hi } = b.get(v.name), fits = (cs) => { const r = bounds(v, cs); return r.lo <= r.hi; };
    if (lo > hi) throw new Error(conflict({ vars: [v] }, own.get(v.name), fits));
  }
  const cyc = new Map(order.filter(v => v.cyclic).map(v => { const { lo, hi } = b.get(v.name), vals = []; for (let x = lo; x <= hi; x++) vals.push(x); return [v.name, cycler(vals, rnd)]; }));
  // (the constraints to check once each variable has its value: those all of whose variables have theirs then)
  const at = new Map(order.map((v, i) => [v.name, i]));
  const due = new Map(order.map((v, i) => [v.name, cons.filter(c => { const ns = varsOf(c); return ns.has(v.name) && [...ns].every(n => at.get(n) <= i); })]));
  // (v's bounds once the variables drawn before it have their values: each relation due at v whose sides are linear in v,
  // v's coefficient ±1, solved for v; == fixes it)
  const rels = new Map(order.map(v => [v.name, cons.filter(c => c.k === 'expr' && c.e.k === 'bin' && REL[c.e.op] && varsOf(c).has(v.name))]));
  const narrow = (v, env) => {
    let { lo, hi } = b.get(v.name);
    const range = (n) => (env.has(n) && at.get(n) < at.get(v.name) ? [env.get(n), env.get(n)] : [b.get(n).lo, b.get(n).hi]);
    for (const c of rels.get(v.name)) {
      const r = linear(c.e, v.name, range);
      if (!r) continue;
      const [op, kLo, kHi] = r;   // (v op k, k in [kLo, kHi])
      if (op === '==') { lo = lo > kLo ? lo : kLo; hi = hi < kHi ? hi : kHi; }
      if (op === '<' || op === '<=') { const m = op === '<' ? kHi - 1n : kHi; hi = hi < m ? hi : m; }
      if (op === '>' || op === '>=') { const m = op === '>' ? kLo + 1n : kLo; lo = lo > m ? lo : m; }
    }
    return [lo, hi];
  };
  const one = (v, lo, hi) => {
    const { dist } = b.get(v.name);
    if (!dist) return lo + rnd.below(hi - lo + 1n);
    const env = new Map(), items = dist.items.map(it => ({ lo: evalExpr(it.lo, env), hi: evalExpr(it.hi, env), it }));
    const it = items[rnd.pick(items.map(({ lo: a, hi: z, it: x }) => (x.each ? x.w * (z - a + 1n) : x.w)))];
    return it.lo + rnd.below(it.hi - it.lo + 1n);
  };
  return {
    exact: g.vars.length === 1,
    draw(env) {
      for (let restart = 0; restart < RESTARTS; restart++) {
        let ok = true;
        for (const v of order) {
          const [lo, hi] = narrow(v, env);
          if (lo > hi) { ok = false; break; }
          let tries = 0, set = false;
          for (; tries < TRIES && !set; tries++) {
            const x = cyc.has(v.name) ? cyc.get(v.name).next() : one(v, lo, hi);
            env.set(v.name, x);
            set = due.get(v.name).every(c => holds(c, env));
          }
          if (!set) { ok = false; break; }
        }
        if (ok) return;
      }
      throw new Error(`constraint: no values of ${g.vars.map(v => v.name).join(', ')} found that meet ${names(cons)} (${RESTARTS} attempts: they may conflict)`);
    },
  };
}

const REL = { __proto__: null, '==': '==', '<': '>', '<=': '>=', '>': '<', '>=': '<=' };

// `e` (a relation of v and other variables, each in the range `range(name)` gives: [lo, hi], a value when lo === hi) as
// [op, kLo, kHi]: v op k for some k in [kLo, kHi]; null when v is not on it once with a coefficient ±1 through + and -,
// or another variable is not through + and - either
function linear(e, name, range) {
  // (a side as [c, lo, hi]: c·v + [lo, hi])
  const lin = (x) => {
    if (x.k === 'id') { if (x.name === name) return [1n, 0n, 0n]; const [lo, hi] = range(x.name); return [0n, lo, hi]; }
    if (x.k === 'num') return [0n, x.v, x.v];
    if (x.k === 'un' && x.op === '-') { const a = lin(x.a); return a && [-a[0], -a[2], -a[1]]; }
    if (x.k !== 'bin' || (x.op !== '+' && x.op !== '-')) {
      if (varsOf(x).size) return null;
      const v = evalExpr(x, new Map());
      return v == null ? null : [0n, v, v];
    }
    const a = lin(x.a), b = lin(x.b);
    if (!a || !b) return null;
    return x.op === '+' ? [a[0] + b[0], a[1] + b[1], a[2] + b[2]] : [a[0] - b[0], a[1] - b[2], a[2] - b[1]];
  };
  const a = lin(e.a), b = lin(e.b);
  if (!a || !b) return null;
  const c = a[0] - b[0], kLo = b[1] - a[2], kHi = b[2] - a[1];   // (c·v op [kLo, kHi])
  if (c === 1n) return [e.op, kLo, kHi];
  if (c === -1n) return [REL[e.op], -kHi, -kLo];
  return null;
}

// the message of constraints that cannot all be met: the fewest of them that conflict (each left out in turn, kept
// out when the rest still cannot be met), named by their source
function conflict(g, cons, solvable) {
  let core = cons.slice();
  if (cons.length <= 8) for (const c of cons) { const rest = core.filter(x => x !== c); if (!solvable(rest)) core = rest; }
  return `constraint: ${g.vars.map(v => v.name).join(', ')}: ${names(core)} cannot all be met`;
}
// (constraints' sources, each once: a block's items share their block's)
const names = (cs) => [...new Set(cs.map(c => `"${c.src}"`))].join(', ');
