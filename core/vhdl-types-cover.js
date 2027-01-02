// A VHDL case whose choices miss values of its expression, with no others (#11789): IEEE 1076-1993, 8.8 wants each value of the
// expression's subtype, or of its type when it is no object's name, in a choice; ISE's XST stops at one that is not.
//
//   uncovered(pass, s, set, scope) -> { few: ['"10"', '4 to 5', 'red'], count, logic } or null
//     few: the values missing, when they are MAX_NAMED or fewer, integers in ranges; [] when they are more (count: how many,
//     null when that is not known); logic: those of std_logic with a character other than 0 and 1 are missing too
//
// Nothing is said when it is not known: a type, a bound or a value that is a generic's, unless the choices are too few whatever
// they are; a VHDL-2008 case? and a case … generate. Isomorphic.
import { boundsOf, declaration, declared, valueOf } from './vhdl-types-width.js';

const MAX_NAMED = 4, MAX_LISTED = 1024;
const INT = [-(2 ** 31), 2 ** 31 - 1], NAMED = { natural: [0, INT[1]], positive: [1, INT[1]] };
const bare = e => (e?.k === 'paren' ? bare(e.e) : e);

/** The literal that a choice is of, through the constants: its node, or null. */
function literal(pass, e, scope, depth = 0) {
  const x = bare(e);
  if (!x || depth > 50) return null;
  if (x.k === 'qual') return literal(pass, x.e, scope, depth + 1);
  if (x.k === 'char' || x.k === 'str' || x.k === 'bits') return x;
  if (x.k !== 'id' && x.k !== 'sel') return null;
  const d = declaration(pass, x, scope);
  if (d?.d === 'lit') return { k: 'lit', v: d.name };
  return d?.node?.k === 'obj' && d.node.cls === 'constant' && d.node.init ? literal(pass, d.node.init, d.at, depth + 1) : null;
}

/** The range that a subtype indication, or the type or subtype of a name, gives its values: { r, at }; {} for the whole type; null, not known. */
function rangeOf(pass, sub, at, depth = 0) {
  if (!sub || depth > 50) return null;
  if (sub.k === 'sub') return sub.r ? { r: sub.r, at } : rangeOf(pass, sub.mark, at, depth + 1);
  const d = declaration(pass, sub, at);
  if (d?.d !== 'type') return null;
  if (d.at === pass.standard.scope && NAMED[d.node?.name]) return { of: NAMED[d.node.name] };
  return d.node?.k === 'subtype' ? rangeOf(pass, d.node.sub, d.at, depth + 1) : wholeOf(pass, d.t);
}
const wholeOf = (pass, t) => (t?.def?.node.k === 'range' && t !== pass.standard.integer ? { r: t.def.node.r, at: t.def.at } : {});

/** The range of the case's expression e: a loop's parameter's own, a named object's subtype's, else its type's whole. */
function expressionRange(pass, e, scope, t) {
  const x = bare(e);
  if (x.k === 'qual') return rangeOf(pass, x.p, scope);
  const d = x.k === 'id' ? declaration(pass, x, scope) : null;
  if (d?.over) return { r: d.over, at: d.in };
  const own = declared(pass, x, scope);
  return own?.sub ? rangeOf(pass, own.sub, own.at) : d?.d === 'obj' ? null : wholeOf(pass, t);
}

const order = ([a, b], dir) => (dir === 'downto' ? [b, a] : [a, b]);

/** The parts of [lo, hi] that none of the ranges covers. */
function gaps([lo, hi], ranges) {
  const out = [];
  let at = lo;
  for (const [a, b] of ranges.filter(([a, b]) => a <= b).sort((x, y) => x[0] - y[0])) {
    if (b < at) continue;
    if (a > hi) break;
    if (a > at) out.push([at, a - 1]);
    at = b + 1;
  }
  if (at <= hi) out.push([at, hi]);
  return out;
}
const some = (names, count) => ({ few: count <= MAX_NAMED ? names : [], count, logic: false });

function integers(pass, s, choices, scope, t) {
  const over = expressionRange(pass, s.e, scope, t);
  if (!over) return null;
  const numbers = (r, at) => { const b = boundsOf(pass, r, at); return b?.left.n == null || b.right.n == null ? null : order([b.left.n, b.right.n], b.dir); };
  const whole = over.of ?? (over.r ? numbers(over.r, over.at) : INT);
  const own = choices.map(c => { if (pass.isRange(c, scope)) return numbers(c, scope); const { n } = valueOf(pass, c, scope); return n == null ? null : [n, n]; });
  if (!whole || own.includes(null)) return null;
  const left = gaps(whole, own), count = left.reduce((n, [a, b]) => n + b - a + 1, 0);
  // (named: few ranges, none of them an end of integer's own)
  const named = left.length <= MAX_NAMED && left.every(r => !r.some(x => INT.includes(x)));
  return count ? { few: named ? left.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`)) : [], count: count > 1e6 ? null : count, logic: false } : null;
}

function enumeration(pass, s, choices, scope, t) {
  const all = [...t.lits], over = expressionRange(pass, s.e, scope, t);
  if (!over) return null;
  const at = (e, sc) => all.indexOf((({ k, v }) => (k === 'char' ? `'${v}'` : k === 'lit' ? v : ''))(literal(pass, e, sc) ?? {}));
  const span = (r, sc) => {
    let x = r;
    if (x?.k === 'sub' || x?.k === 'id' || x?.k === 'sel') { const g = rangeOf(pass, x, sc); if (!g) return null; if (!g.r) return [0, all.length - 1]; x = g.r; sc = g.at; }
    if (x?.k !== 'range') return null;
    const b = [at(x.l, sc), at(x.r, sc)];
    return b.includes(-1) ? null : order(b, x.dir);
  };
  const whole = over.r ? span(over.r, over.at) : [0, all.length - 1];
  const own = choices.map(c => { if (pass.isRange(c, scope)) return span(c, scope); const n = at(c, scope); return n < 0 ? null : [n, n]; });
  if (!whole || own.includes(null)) return null;
  const left = gaps(whole, own).flatMap(([a, b]) => all.slice(a, b + 1));
  if (!left.length) return null;
  const binary = left.filter(l => !t.logic || l === "'0'" || l === "'1'");
  // (std_logic's others, all seven or some of them: said as one)
  return { ...some(binary, binary.length), logic: binary.length < left.length };
}

function vectors(pass, choices, scope, elem) {
  const lits = choices.map(c => literal(pass, c, scope)), w = lits.find(l => l?.k === 'str' || l?.k === 'bits')?.v.length;
  const base = elem.lits.size, taken = new Set(lits.map((l, k) => (l ? l.v.toUpperCase() : `?${k}`)));
  // (a width not known: one element at least)
  if (taken.size >= base ** (w ?? 1)) return null;
  const known = w != null && lits.every(Boolean), two = elem.logic || elem.lits.has("'0'") && base === 2;
  if (!known || !two || 2 ** w > MAX_LISTED) return { few: [], count: null, logic: false };
  const left = Array.from({ length: 2 ** w }, (_, n) => n.toString(2).padStart(w, '0')).filter(v => !taken.has(v));
  return { ...some(left.map(v => `"${v}"`), left.length), logic: !!elem.logic };
}

export function uncovered(pass, s, set, scope) {
  const choices = s.alts.flatMap(a => a.ch), [t, ...more] = set;
  if (s.matching || s.generate || more.length || !t || choices.some(c => c.k === 'others')) return null;
  if (t.kind === 'int' || t.kind === 'uint') return integers(pass, s, choices, scope, t);
  if (t.kind === 'enum') return enumeration(pass, s, choices, scope, t);
  if (t.kind === 'array' && t.elem?.kind === 'enum') return vectors(pass, choices, scope, t.elem);
  return null;
}
