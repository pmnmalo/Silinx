// VHDL-2008's ?= and ?/= in the Verilog of a VHDL unit (#12190): a '-' of a literal or of a constant matches any value, so its bits are
// left out of the comparison, (v & 4'b1100) == 4'b0100; `==` with an x is never true. What may be a '-' only as it runs (a table's row, a
// signal given one), and a literal with an X, a Z, a W or a U, have no such form: an error. Isomorphic ES module.
import { cannot, intOf } from './translate-util.js';
import { ATOM, binaryOf, bits, leaf, readAs } from './translate-verilog-width.js';

const OPERATOR = { '==': '?=', '!=': '?/=' };
const COMPARES = /^([=!]=|[<>]=?)$/;
const written = (x) => String((x.scalar ? x.ch : x.text) ?? x.bits).toUpperCase();

// the nodes of a syntax tree, but those of its comparisons, whose '-' is no value of theirs
function values(x, fn) {
  const at = [x];
  while (at.length) {
    const n = at.pop();
    if (!n || typeof n !== 'object' || (n.op === 'binary' && COMPARES.test(n.o)) || (n.op === 'apply' && n.name === 'std_match')) continue;
    if (n.op || n.kind) fn(n);
    for (const k of Object.keys(n)) if (k !== 'loc' && typeof n[k] === 'object') at.push(n[k]);
  }
}
const rootOf = (t) => { while (t && !t.name && (t.base || t.prefix)) t = t.base ?? t.prefix; return t?.name; };

// of the unit: each declaration by its scope (`of` a name's node), the constants' values, and the declarations that may hold a '-'
function dashesOf(cx) {
  if (cx.dashes) return cx.dashes;
  const scopes = new Map(), consts = new Map(), gives = [], all = [[cx.mod, null]];
  const find = (scope, name) => { for (let s = scope; s; s = s.up) if (s.own.has(name)) return s.own.get(name); return name; };
  const of = (n) => find(scopes.get(n) ?? scopes.get(cx.mod), n.name);
  while (all.length) {
    const [n, outer] = all.pop();
    if (!n || typeof n !== 'object' || scopes.has(n)) continue;
    const own = [n.params, n.ports, n.decls].filter(Array.isArray).flat().filter((d) => d?.name);
    const scope = own.length ? { up: outer, own: new Map(own.map((d) => [d.name, d])) } : outer;
    scopes.set(n, scope);
    const self = n.name && find(outer, n.name);
    if (n.kind === 'const' && n.name) consts.set(self, n.value ?? n.init);
    if (n.name && (n.kind || n.type)) for (const v of [n.value, n.init, n.default, n.kind === 'function' ? n : null]) if (v) gives.push([self, v]);
    if (n.target && n.value) gives.push([find(scope, rootOf(n.target)), n.value]);
    for (const k of Object.keys(n)) if (typeof n[k] === 'object') all.push([n[k], scope]);
  }
  const held = new Set();
  for (let size = -1; size !== held.size;) {
    size = held.size;
    for (const [d, v] of gives) if (!held.has(d)) values(v, (x) => { if (x.op === 'lit' ? written(x).includes('-') : x.name && of(x) !== d && held.has(of(x))) held.add(d); });
  }
  return (cx.dashes = { of, consts, held });
}

// the characters of a literal, a concatenation of them, one qualified or a constant of it; null: of any other value
function charsOf(cx, x, depth = 0) {
  if (x?.op === 'lit') return written(x);
  if (x?.op === 'qualified') return charsOf(cx, x.expr, depth);
  if (x?.op === 'concat') { const p = x.parts.map((y) => charsOf(cx, y, depth)); return p.includes(null) ? null : p.join(''); }
  const d = dashesOf(cx), v = x?.op === 'ref' && depth < 50 ? d.consts.get(d.of(x)) : null;
  return v ? charsOf(cx, v, depth + 1) : null;
}

/** The comparison e, ?= or ?/= of a and b (its operands' Verilog), when a '-' is in it; null: as = and /= are written. */
export function matchingV(cx, e, a, b, typeOfExpr) {
  const op = OPERATOR[e.o], sides = [e.a, e.b].map((x) => charsOf(cx, x)), truth = (v) => leaf({ c: `1'b${v === (e.o === '==') ? 1 : 0}`, p: ATOM, t: 'bool' }, bits(1), false);
  for (const [i, x] of [e.a, e.b].entries()) {
    if (sides[i] == null) {
      const { of, consts, held } = dashesOf(cx);
      values(x, (n) => {
        if (n.op === 'lit' ? !written(n).includes('-') : !n.name || !held.has(of(n))) return;
        cannot(n === x && n.op === 'ref' && consts.has(of(n)) ? `a ${op} with a constant whose '-' is not in a literal` : `a ${op} with a '-' known only as it runs`, e);
      });
    }
    else if (/[XZUW]/.test(sides[i])) cannot(`a ${op} with an X, a Z, a W or a U`, e);
  }
  if (!sides.some((s) => s?.includes('-'))) return null;
  if (sides[0] != null && sides[1] != null) {
    if (sides[0].length !== sides[1].length) cannot(`a ${op} of operands of different lengths`, e);
    const at = (s) => s.replace(/L/g, '0').replace(/H/g, '1'), [p, q] = sides.map(at);
    return truth([...p].every((c, i) => c === '-' || q[i] === '-' || c === q[i]));
  }
  const lit = sides[0] ?? sides[1], x = sides[0] == null ? a : b;
  if (/^-+$/.test(lit)) return truth(true);
  // (std_logic_vectors are as long as each other; numeric_std makes the shorter one longer)
  const ofPackage = () => typeOfExpr(cx, sides[0] == null ? e.a : e.b)?.num !== false;
  if (x.int || (x.w?.n != null ? x.w.n !== lit.length : ofPackage())) cannot(`a ${op} of operands of different lengths`, e);
  const constant = (s) => leaf({ c: `${s.length}'b${s}`, p: ATOM, t: 'vec' }, bits(s.length), null);
  return binaryOf(e.o, binaryOf('&', readAs(x, false), constant(lit.replace(/[^-]/g, '1').replace(/-/g, '0')), 'vec'), constant(lit.replace(/[-L]/g, '0').replace(/H/g, '1')), 'bool');
}

// an integer of literals and of constants, k(N - 1); null: one with a generic, a loop's parameter or a signal
function numberOf(cx, x, depth = 0) {
  const d = x?.op === 'ref' && depth < 50 ? dashesOf(cx) : null;
  if (d) return numberOf(cx, d.consts.get(d.of(x)), depth + 1);
  const sides = x?.op === 'binary' ? [x.a, x.b].map((y) => numberOf(cx, y, depth + 1)) : x?.op === 'unary' ? [numberOf(cx, x.a, depth + 1)] : [];
  if (!sides.length || sides.includes(null)) return intOf(x);
  const [a, b] = sides.map((v) => ({ op: 'int', value: String(v) }));
  return intOf({ ...x, a, ...(b && { b }) });
}

// What is read at the place i of a constant's value v, of the type R: a table's row or an aggregate's bit, its node; a literal's character, its
// text; undefined: not known here
function placeOf(cx, R, v, i) {
  const number = (x) => numberOf(cx, x), chars = charsOf(cx, v), free = R?.k === 'vec' && !R.range && chars != null;   // (free: with no bounds in its type, from 0 upwards)
  const left = free ? 0 : number(R?.range?.left);
  if (left == null || i == null) return undefined;
  const k = free || R.range.dir === 'to' ? i - left : left - i;
  if (chars != null) return chars[k];
  if (v.op !== 'aggregate') return undefined;
  const spans = (it) => it.choices.map((c) => (c === 'others' ? [-Infinity, Infinity] : c.range ? [number(c.range.left), number(c.range.right)] : [number(c), number(c)]));
  const placed = v.items.filter((it) => !it.choices), named = v.items.filter((it) => it.choices && !it.choices.includes('others'));
  if (named.some((it) => spans(it).flat().includes(null))) return undefined;
  return (placed[k] ?? named.find((it) => spans(it).some(([a, b]) => i >= Math.min(a, b) && i <= Math.max(a, b))) ?? v.items.find((it) => it.choices?.includes('others')))?.value;
}

// the first character that is neither 0, 1, L nor H of what a value is written with: its literals, an aggregate's, a constant's, whole or the
// part of it that is read; where that is not known here, a table's row k(i), any of it; null: none
function otherThanBits(cx, x, typeOfExpr, depth = 0) {
  const other = (s) => s.match(/[-XZWU]/)?.[0] ?? null, of = (y) => otherThanBits(cx, y, typeOfExpr, depth + 1);
  if (!x || depth > 50) return null;
  if (x.op === 'lit') return other(written(x));
  if (x.op === 'qualified') return of(x.expr);
  if (x.op === 'concat' || x.op === 'aggregate') { for (const y of x.parts ?? x.items.map((i) => i.value)) { const c = of(y); if (c) return c; } return null; }
  const base = x.op === 'apply' ? { op: 'ref', name: x.name, loc: x.loc } : x.op === 'index' || x.op === 'slice' ? x.base : x;
  if (base?.op !== 'ref') return x === base || x.op === 'apply' ? null : of(base);
  const { consts, of: declared } = dashesOf(cx), value = consts.get(declared(x.op === 'apply' ? x : base));
  if (!value || x === base) return of(value);
  const R = typeOfExpr(cx, base);
  if (x.op === 'slice') {
    const [l, r] = [x.left, x.right].map((y) => numberOf(cx, y)), ends = l == null || r == null ? null : [Math.min(l, r), Math.max(l, r)];
    if (!ends || ends[1] - ends[0] > 4096) return of(value);
    for (let i = ends[0]; i <= ends[1]; i++) { const p = placeOf(cx, R, value, i); if (p === undefined) return of(value); const c = typeof p === 'string' ? other(p) : of(p); if (c) return c; }
    return null;
  }
  const arg = x.op === 'index' ? x.index : x.args?.[0], p = placeOf(cx, R, value, numberOf(cx, arg?.named !== undefined ? arg.value : arg));
  return p === undefined ? of(value) : typeof p === 'string' ? other(p) : of(p);
}

/** Refuses the comparison e, of =, /=, <…, with a '-', an X, a Z, a W or a U (#12194): VHDL compares the characters as they are, `v /= "01--"`
 *  true for every v of 0 and 1, and Verilog's gives an x, taken as false. */
export function plainCompare(cx, e, typeOfExpr) {
  if (!COMPARES.test(e.o)) return;
  const c = otherThanBits(cx, e.a, typeOfExpr) ?? otherThanBits(cx, e.b, typeOfExpr), o = { '==': '=', '!=': '/=' }[e.o] ?? e.o;
  if (c) cannot(c === '-' && OPERATOR[e.o] ? `a ${o} with a '-', which only ${OPERATOR[e.o]} takes as any value,` : `a ${o} with a '${c}'`, e);
}
