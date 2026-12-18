// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Constraints' expression tree (#8689, core/rand.js): what core/rand-parse.js makes of SystemVerilog's constraint syntax
// and core/rand-solve.js solves. Values are integers (BigInts), unbounded: a + b is the sum, not its value in a's width
// (#8689: SystemVerilog's sized arithmetic is #8664's, an option of eval). A condition is true when its value is not 0;
// a division by 0 has no value (null), which meets no constraint.
//
// Expressions: { k: 'num', v } | { k: 'id', name } | { k: 'un', op, a } | { k: 'bin', op, a, b } | { k: 'cond', c, a, b }
//   | { k: 'inside', a, set: [{ lo, hi }] } (a value: lo === hi).
// Constraints (each with its source text, src): { k: 'expr', e } | { k: 'dist', e, items: [{ lo, hi, w, each }] }
//   (each: `:=`, the weight of every value of the range; else `:/`, the range's weight shared among its values)
//   | { k: 'impl', c, body: [constraints] } | { k: 'if', c, then: [constraints], else: [constraints] }
//   | { k: 'before', first: [names], then: [names] }.

const T = 1n, F = 0n;
const truth = (v) => v != null && v !== 0n;

const BIN = { __proto__: null,
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b,
  '/': (a, b) => (b === 0n ? null : a / b), '%': (a, b) => (b === 0n ? null : a % b),
  '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b,
  '<<': (a, b) => (b < 0n ? null : a << b), '>>': (a, b) => (b < 0n ? null : a >> b),
  '==': (a, b) => (a === b ? T : F), '!=': (a, b) => (a !== b ? T : F),
  '<': (a, b) => (a < b ? T : F), '<=': (a, b) => (a <= b ? T : F), '>': (a, b) => (a > b ? T : F), '>=': (a, b) => (a >= b ? T : F),
};

/** An expression's value in `env` (a Map: name -> BigInt), or null (a division by 0). */
export function evalExpr(e, env) {
  switch (e.k) {
    case 'num': return e.v;
    case 'id': {
      const v = env.get(e.name);
      if (v === undefined) throw new Error(`constraint: unknown variable '${e.name}'`);
      return v;
    }
    case 'un': {
      const a = evalExpr(e.a, env);
      if (a == null) return null;
      return e.op === '!' ? (truth(a) ? F : T) : e.op === '~' ? ~a : e.op === '-' ? -a : a;
    }
    case 'bin': {
      if (e.op === '&&') return truth(evalExpr(e.a, env)) && truth(evalExpr(e.b, env)) ? T : F;
      if (e.op === '||') return truth(evalExpr(e.a, env)) || truth(evalExpr(e.b, env)) ? T : F;
      const a = evalExpr(e.a, env), b = evalExpr(e.b, env);
      return a == null || b == null ? null : BIN[e.op](a, b);
    }
    case 'cond': return truth(evalExpr(e.c, env)) ? evalExpr(e.a, env) : evalExpr(e.b, env);
    case 'inside': {
      const a = evalExpr(e.a, env);
      if (a == null) return null;
      return e.set.some(r => { const lo = evalExpr(r.lo, env), hi = evalExpr(r.hi, env); return lo != null && hi != null && a >= lo && a <= hi; }) ? T : F;
    }
    default: throw new Error(`constraint: unknown expression ${e.k}`);
  }
}

/** Is the constraint `c` met in `env`? (solve … before: always.) */
export function holds(c, env) {
  switch (c.k) {
    case 'expr': return truth(evalExpr(c.e, env));
    case 'dist': {
      const v = evalExpr(c.e, env);
      return v != null && c.items.some(it => { const lo = evalExpr(it.lo, env), hi = evalExpr(it.hi, env); return v >= lo && v <= hi; });
    }
    case 'impl': return !truth(evalExpr(c.c, env)) || c.body.every(b => holds(b, env));
    case 'if': return (truth(evalExpr(c.c, env)) ? c.then : c.else).every(b => holds(b, env));
    case 'before': return true;
    default: throw new Error(`constraint: unknown constraint ${c.k}`);
  }
}

/** The variables an expression or a constraint reads (a Set of names). */
export function varsOf(x, out = new Set()) {
  if (!x || typeof x !== 'object') return out;
  if (Array.isArray(x)) { for (const y of x) varsOf(y, out); return out; }
  if (x.k === 'id') { out.add(x.name); return out; }
  if (x.k === 'before') { for (const n of [...x.first, ...x.then]) out.add(n); return out; }
  for (const [key, y] of Object.entries(x)) if (key !== 'src') varsOf(y, out);
  return out;
}

/**
 * A dist's weights (#8689): for its expression's value v, v's weight (a BigInt, 0 when no item holds it); every
 * weight of a `:/` range scaled by the lcm of those ranges' sizes, so that a share is a whole number.
 */
export function distWeight(c, env) {
  const v = evalExpr(c.e, env);
  if (v == null) return 0n;
  const sizes = c.items.map(it => evalExpr(it.hi, env) - evalExpr(it.lo, env) + 1n);
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  let L = 1n;
  c.items.forEach((it, i) => { if (!it.each && sizes[i] > 0n) L = (L * sizes[i]) / gcd(L, sizes[i]); });
  let w = 0n;
  c.items.forEach((it, i) => {
    const lo = evalExpr(it.lo, env), hi = evalExpr(it.hi, env);
    if (v >= lo && v <= hi) w += it.each ? it.w * L : (it.w * L) / sizes[i];
  });
  return w;
}
