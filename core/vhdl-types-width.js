// The length of a VHDL expression and its bounds (#9759), for core/vhdl-types-of.js: from what its names are declared with,
// and for an operator or a call from the overload it is (numeric_std's sum is as long as its longest operand,
// std_logic_arith's sum of an unsigned and a signed one bit more; IEEE 1076.3 and Synopsys's packages).
//
// A length, or a bound: { n, e }: n the number, null when it is not a constant (a generic's); e then an expression of the
// pass's form that gives it (core/vhdl-types-expr.js), null when there is none to write. Isomorphic.
import { ANY, isVector, unify } from './vhdl-types-ops.js';

/** A chain's operands before its last one, as one expression (its first alone when there is one operator). */
export function before(e) {
  return e.ops.length === 1 ? e.first : (e.before ||= { ...e, before: null, ops: e.ops.slice(0, -1) });
}

const known = n => ({ n, e: null });
const NONE = { n: null, e: null };
const node = (k, more) => ({ k, line: 0, col: 0, ...more });
const int = v => node('int', { v });
let others = 0;
/** An expression's text in one form: two lengths written the same are the same. */
function textOf(e) {
  switch (e?.k) {
    case 'int': return String(e.v);
    case 'id': return e.n;
    case 'paren': return textOf(e.e);
    case 'sel': return `${textOf(e.p)}.${e.n}`;
    case 'call': return `${textOf(e.p)}(${e.args.map(a => textOf(a.e)).join(',')})`;
    case 'attr': return `${textOf(e.p)}'${e.a}`;
    case 'un': return `(${e.o} ${textOf(e.e)})`;
    case 'chain': return `(${textOf(e.first)}${e.ops.map(o => ` ${o.o} ${textOf(o.e)}`).join('')})`;
    default: return `?${++others}`;   // (never the same as another)
  }
}
const same = (a, b) => (a.n != null || b.n != null ? a.n === b.n && a.n != null : !!a.e && !!b.e && textOf(a.e) === textOf(b.e));
const written = x => (x.n != null ? int(x.n) : x.e);
/** x + y, x - y of two lengths, a constant beside a generic's added to the constant there. */
function plus(x, y, o = '+') {
  if (x.n != null && y.n != null) return known(o === '+' ? x.n + y.n : x.n - y.n);
  if (y.n === 0) return x;
  if (o === '+' && x.n != null) return plus(y, x);
  if (o === '-' && same(x, y)) return known(0);
  const c = x.e?.k === 'chain' && x.e.ops.length === 1 && x.e.ops[0].e.k === 'int' && ['+', '-'].includes(x.e.ops[0].o) ? x.e : null;
  if (c && y.n != null) {
    const n = (c.ops[0].o === '+' ? 1 : -1) * Number(c.ops[0].e.v) + (o === '+' ? y.n : -y.n);
    return n ? { n: null, e: node('chain', { first: c.first, ops: [{ o: n < 0 ? '-' : '+', e: int(Math.abs(n)) }] }) } : { n: null, e: c.first };
  }
  const a = written(x), b = written(y);
  return a && b ? { n: null, e: node('chain', { first: a, ops: [{ o, e: b }] }) } : NONE;
}
const longest = (x, y) => (same(x, y) ? x : x.n != null && y.n != null ? known(Math.max(x.n, y.n)) : NONE);

/** An integer expression's value: a number, or what gives it (a generic, a loop's parameter, a call). */
export function valueOf(pass, e, scope, depth = 0) {
  if (!e || depth > 200) return NONE;
  const of = x => valueOf(pass, x, scope, depth + 1);
  const self = { n: null, e };
  switch (e.k) {
    case 'int': return known(Number(e.v));
    case 'paren': return of(e.e);
    case 'id': case 'sel': {
      const d = declaration(pass, e, scope);
      // (a constant's own value; not a generic's default, which an instance may change)
      if (d?.node?.k === 'obj' && d.node.cls === 'constant' && 'shared' in d.node && d.node.init) {
        const v = valueOf(pass, d.node.init, d.at, depth + 1);
        if (v.n != null) return v;
      }
      return self;
    }
    case 'un': { const x = of(e.e); return x.n == null ? self : e.o === '-' ? known(-x.n) : e.o === '+' ? x : e.o === 'abs' ? known(Math.abs(x.n)) : self; }
    case 'chain': {
      let l = of(e.first);
      for (const { o, e: r0 } of e.ops) {
        const r = of(r0);
        if (o === '+' || o === '-') l = plus(l, r, o);
        else if (l.n == null || r.n == null) return self;
        else l = known(o === '*' ? l.n * r.n : o === '/' ? Math.trunc(l.n / r.n) : o === '**' ? l.n ** r.n : o === 'rem' ? l.n % r.n : o === 'mod' ? l.n - r.n * Math.floor(l.n / r.n) : NaN);
      }
      return l.n != null && !Number.isSafeInteger(l.n) ? self : l;
    }
    case 'attr': {
      if (!['length', 'left', 'right', 'high', 'low'].includes(e.a) || e.args.length) return self;
      const r = boundsOfName(pass, e.p, scope);
      if (!r) return self;
      const up = r.dir === 'to';
      const x = { length: () => lengthOf(r), left: () => r.left, right: () => r.right, high: () => (up ? r.right : r.left), low: () => (up ? r.left : r.right) }[e.a]();
      return x.n != null || x.e ? x : self;
    }
    default: return self;
  }
}
/** The declaration a name alone is (an object's, a type's), or null. */
export function declaration(pass, e, scope) {
  if (e.k === 'id') return scope.lookup(e.n)[0] || null;
  if (e.k !== 'sel') return null;
  const p = pass.den(e.p, scope);
  return p.pkg ? p.pkg.names.get(e.n)?.[0] || null : null;
}

const lengthOf = ({ left, dir, right }) => {
  const n = plus(dir === 'to' ? plus(right, left, '-') : plus(left, right, '-'), known(1));
  return n.n != null && n.n < 0 ? known(0) : n;   // (a null range)
};

/** A range's bounds: l downto r, x'range, a subtype's; null when it gives none. */
export function boundsOf(pass, r, scope) {
  if (r?.k === 'paren') return boundsOf(pass, r.e, scope);
  if (r?.k === 'range') return { left: valueOf(pass, r.l, scope), dir: r.dir, right: valueOf(pass, r.r, scope) };
  if (r?.k === 'attr' && (r.a === 'range' || r.a === 'reverse_range') && !r.args.length) {
    const b = boundsOfName(pass, r.p, scope);
    return b && r.a === 'reverse_range' ? { left: b.right, dir: b.dir === 'to' ? 'downto' : 'to', right: b.left } : b;
  }
  if (r?.k === 'sub') return r.r ? boundsOf(pass, r.r, scope) : boundsOf(pass, r.mark, scope);
  if (r?.k === 'id' || r?.k === 'sel') { const d = declaration(pass, r, scope); return d?.d === 'type' && d.node?.sub ? boundsOf(pass, d.node.sub, d.at) : null; }
  return null;
}
/** The bounds of the arrays a subtype indication makes, its first index's; null of an unconstrained one. */
export function subtypeBounds(pass, sub, scope) {
  if (sub?.k !== 'sub') return null;
  if (sub.con.length) return sub.con[0].e ? boundsOf(pass, sub.con[0].e, scope) : null;
  return markBounds(pass, sub.mark, scope);
}
export function markBounds(pass, mark, scope) {
  const d = declaration(pass, mark, scope);
  if (d?.d !== 'type') return null;
  if (d.node?.k === 'subtype') return subtypeBounds(pass, d.node.sub, d.at);
  return typeBounds(pass, d.t);
}
// (array (0 to 7) of …: the type's own; natural range <>: none)
const typeBounds = (pass, t) => (t?.def?.node.k === 'array' && t.def.node.index[0]?.r?.k !== 'any' ? boundsOf(pass, t.def.node.index[0], t.def.at) : null);

/** The subtype an element or a field of type t is declared with: { sub, at }. */
export const elementOf = t => (t?.def?.node.k === 'array' ? { sub: t.def.node.elem, at: t.def.at } : null);
export function fieldOf(t, name) {
  const f = t?.def?.node.k === 'record' ? t.def.node.fields.find(x => x.name === name) : null;
  return f ? { sub: f.sub, at: t.def.at } : null;
}
/** What a name is declared with: { sub, at }, an index's and a field's the element's; { bounds } of a slice, or null. */
export function declared(pass, e, scope) {
  if (e.k === 'paren') return declared(pass, e.e, scope);
  if (e.k === 'id' || e.k === 'sel') {
    const d = declaration(pass, e, scope);
    if (d?.node?.k === 'obj') return { sub: d.node.sub, at: d.at, init: d.node.init, cls: d.node.cls };
    if (e.k === 'id') return null;
    const [t, ...more] = pass.value(e.p, scope);
    return more.length ? null : fieldOf(t?.kind === 'access' ? t.to : t, e.n);
  }
  if (e.k !== 'call' || !pass.den(e.p, scope).value) return null;
  const [t, ...more] = pass.value(e.p, scope);
  if (more.length || t?.kind !== 'array') return null;
  const [a] = e.args;
  if (a?.e && pass.isRange(a.e, scope)) return { bounds: boundsOf(pass, a.e, scope) };
  return elementOf(t);
}
/** A name's bounds, an object's or a type's. */
export function boundsOfName(pass, e, scope) {
  if (pass.den(e, scope).type) return markBounds(pass, e, scope);
  const d = declared(pass, e, scope);
  if (!d) return null;
  if (d.bounds !== undefined) return d.bounds;
  const b = subtypeBounds(pass, d.sub, d.at);
  // (constant c : unsigned := …: its value's length; its index then starts at 0, to)
  if (b || d.cls !== 'constant' || !d.init) return b;
  const t = pass.declarer.sub(d.sub, d.at);
  if (!isVector(t)) return null;
  const w = length(pass, d.init, d.at, t);
  return w.n == null && !w.e ? null : { left: known(0), dir: 'to', right: plus(w, known(1), '-') };
}

// an operator of a package, by the lengths of its operands ({ w, vec }: a vector's, else an integer's or a std_logic's)
const SUM = new Set(['+', '-']), LEFT = new Set(['sll', 'srl', 'sla', 'sra', 'rol', 'ror']), LOGICAL = new Set(['and', 'or', 'xor', 'xnor', 'nand', 'nor']);
function operatorLength(o, pkg, params, [l, r]) {
  if (!r) return l;
  const [a, b] = params.map(isVector);
  if (LEFT.has(o)) return l;
  if (LOGICAL.has(o)) return a ? l : r;
  // (an integer beside a vector takes its length; a std_logic of the same: extended to it)
  if (o === '*') return a && b ? plus(plus(l, r), known(pkg === 'ieee.std_logic_arith' && params[0] !== params[1] ? 1 : 0)) : plus(a ? l : r, a ? l : r);
  if (o === '/') return a ? l : r;
  if (o === 'mod' || o === 'rem') return b ? r : l;
  if (!SUM.has(o)) return NONE;
  if (!a || !b) return a ? l : r;
  // (std_logic_arith's unsigned and signed: the unsigned one's 0 sign bit first)
  const extra = k => known(pkg === 'ieee.std_logic_arith' && params[0] !== params[1] && params[k].name === 'unsigned' ? 1 : 0);
  return longest(plus(l, extra(0)), plus(r, extra(1)));
}
const STANDARD = /^ieee\./;
// the arguments that give a standard package's function its length: a number of bits, or a vector as long
const SIZE = new Set(['size', 'new_size']), LIKE = 'size_res';
function callLength(pass, e, scope, o) {
  const pairs = o.pairs.map(([p, a]) => ({ name: p.name, t: p.t, e: a.e }));
  const arg = n => pairs.find(p => p.name === n && p.e);
  if (!STANDARD.test(o.pkg || '')) {
    // (a function of the design: its result's own subtype, when it needs none of its parameters)
    const b = subtypeBounds(pass, o.node?.ret, o.at), w = b ? lengthOf(b) : NONE;
    return w.n != null ? w : NONE;
  }
  const size = pairs.find(p => SIZE.has(p.name) && p.e);
  if (size) return valueOf(pass, size.e, scope);
  const like = arg(LIKE) || pairs.find(p => isVector(p.t) && p.e);
  if (!like) return NONE;
  const w = length(pass, like.e, scope, like.t);
  const other = (o.name === 'minimum' || o.name === 'maximum') && pairs.find(p => p !== like && p.e && isVector(p.t));
  return other ? longest(w, length(pass, other.e, scope, other.t)) : w;
}

/** The length of e, of the array type t. */
function length(pass, e, scope, t) {
  if (!isVector(t)) return t.elem ? NONE : known(1);
  switch (e.k) {
    case 'paren': return length(pass, e.e, scope, t);
    case 'str': case 'bits': return known(e.v.length);
    case 'agg': return aggregateLength(pass, e, scope, t);
    case 'qual': {
      const b = markBounds(pass, e.p, scope);
      return b ? lengthOf(b) : length(pass, e.e, scope, t);
    }
    case 'chain': if (e.ops.at(-1).o === '&') return joined(pass, e, scope, t);
      return operation(pass, e, scope, t, [before(e), e.ops.at(-1).e]);
    case 'un': return operation(pass, e, scope, t, [e.e]);
    case 'attr': return ['delayed', 'last_value', 'driving_value'].includes(e.a) ? length(pass, e.p, scope, t) : NONE;
    case 'id': case 'sel': case 'call': break;
    default: return NONE;
  }
  if (e.k === 'call') {
    const { type } = pass.den(e.p, scope);
    if (type) {   // (a conversion)
      const b = markBounds(pass, e.p, scope), a = e.args[0]?.e;
      if (b) return lengthOf(b);
      const from = a && pass.resolver.type(a, scope);
      return from && isVector(from) ? length(pass, a, scope, from) : NONE;
    }
  }
  const b = boundsOfName(pass, e, scope);
  if (b) return lengthOf(b);
  const o = pass.resolver.overload(e, scope, t);
  if (o?.pairs) return callLength(pass, e, scope, o);
  // (a function's parameter with no constraint: as long as its argument)
  return e.k === 'id' && declaration(pass, e, scope)?.d === 'obj' ? { n: null, e: node('attr', { p: e, a: 'length', args: [] }) } : NONE;
}
function operation(pass, e, scope, t, operands) {
  const o = pass.resolver.overload(e, scope, t);
  if (!o) return NONE;
  const ws = operands.map((x, k) => (isVector(o.params[k] || ANY) ? length(pass, x, scope, o.params[k]) : NONE));
  if (o.predefined || STANDARD.test(o.pkg || '')) return operatorLength(o.name, o.pkg, o.params, ws);
  return callLength(pass, e, scope, { ...o, pairs: [] });   // (an operator the design declares)
}
/** a & b & …: an element counts one, an array its length. */
function joined(pass, e, scope, t) {
  let sum = known(0);
  for (const x of [e.first, ...e.ops.map(o => o.e)]) {
    const set = pass.value(x, scope);
    const whole = set.some(a => unify(a, t)), element = set.some(a => unify(a, t.elem));
    // (either: an aggregate; not said)
    if (whole === element) return NONE;
    sum = plus(sum, element ? known(1) : length(pass, x, scope, t));
    if (sum.n == null && !sum.e) return NONE;
  }
  return sum;
}
function aggregateLength(pass, e, scope, t) {
  if (e.items.every(i => !i.ch)) {
    // (VHDL-2008: an array of the type among the elements, its length)
    let sum = known(0);
    for (const i of e.items) sum = plus(sum, pass.std === '2008' && !pass.value(i.e, scope).some(a => unify(a, t.elem)) ? length(pass, i.e, scope, t) : known(1));
    return sum;
  }
  let lo = Infinity, hi = -Infinity;
  for (const c of e.items.flatMap(i => i.ch || [{ k: 'others' }])) {
    if (c.k === 'others') return NONE;   // (its place's)
    const b = pass.isRange(c, scope) ? boundsOf(pass, c, scope) : null;
    const [x, y] = b ? [b.left.n, b.right.n] : [valueOf(pass, c, scope).n, valueOf(pass, c, scope).n];
    if (x == null || y == null) return NONE;
    lo = Math.min(lo, x, y); hi = Math.max(hi, x, y);
  }
  return known(hi - lo + 1);
}

/** The width of e, of type t, and its bounds: { width, range }, each null when it is not known. */
export function widthOf(pass, e, scope, t) {
  if (t.kind === 'enum') return { width: t.logic || t === pass.standard.bit ? known(1) : null, range: null };
  if (t.kind !== 'array') return { width: null, range: null };
  const range = boundsOfName(pass, e.k === 'paren' ? e.e : e, scope);
  const w = range ? lengthOf(range) : length(pass, e, scope, t);
  return { width: w.n != null || w.e ? w : null, range };
}
