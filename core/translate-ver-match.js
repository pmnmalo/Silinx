// VHDL-2008's ?= and ?/= in the Verilog of a VHDL unit (#12190): a '-' of a literal or of a constant matches any value, so its bits are
// left out of the comparison, (v & 4'b1100) == 4'b0100; `==` with an x is never true. What may be a '-' only as it runs (a table's row, a
// signal given one), and a literal with an X, a Z, a W or a U, have no such form: an error. Isomorphic ES module.
import { cannot } from './translate-util.js';
import { typeOfExpr } from './translate-ver-exprs.js';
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

// of the unit: its constants' values (null: more than one of the name), and the names that may hold a '-'
function dashesOf(cx) {
  if (cx.dashes) return cx.dashes;
  const consts = new Map(), gives = [];
  const all = [cx.mod], seen = new Set();
  while (all.length) {
    const n = all.pop();
    if (!n || typeof n !== 'object' || seen.has(n)) continue;
    seen.add(n);
    if (n.kind === 'const' && n.name) consts.set(n.name, consts.has(n.name) ? null : n.value ?? n.init);
    if (n.name && n.kind) for (const v of [n.value, n.init, n.default, n.kind === 'function' ? n : null]) if (v) gives.push([n.name, v]);
    if (n.target && n.value) gives.push([rootOf(n.target), n.value]);
    if (n.name && n.type && n.default) gives.push([n.name, n.default]);
    for (const k of Object.keys(n)) if (typeof n[k] === 'object') all.push(n[k]);
  }
  const names = new Set();
  for (let size = -1; size !== names.size;) {
    size = names.size;
    for (const [name, v] of gives) if (!names.has(name)) values(v, (x) => { if (x.op === 'lit' ? written(x).includes('-') : names.has(x.name) && x.name !== name) names.add(name); });
  }
  return (cx.dashes = { consts, names });
}

// the characters of a literal, a concatenation of them, one qualified or a constant of it; null: of any other value
function charsOf(cx, x, depth = 0) {
  if (x?.op === 'lit') return written(x);
  if (x?.op === 'qualified') return charsOf(cx, x.expr, depth);
  if (x?.op === 'concat') { const p = x.parts.map((y) => charsOf(cx, y, depth)); return p.includes(null) ? null : p.join(''); }
  const v = x?.op === 'ref' && depth < 50 ? dashesOf(cx).consts.get(x.name) : null;
  return v ? charsOf(cx, v, depth + 1) : null;
}

/** The comparison e, ?= or ?/= of a and b (its operands' Verilog), when a '-' is in it; null: as = and /= are written. */
export function matchingV(cx, e, a, b) {
  const op = OPERATOR[e.o], sides = [e.a, e.b].map((x) => charsOf(cx, x)), truth = (v) => leaf({ c: `1'b${v === (e.o === '==') ? 1 : 0}`, p: ATOM, t: 'bool' }, bits(1), false);
  for (const [i, x] of [e.a, e.b].entries()) {
    if (sides[i] == null) values(x, (n) => { if (dashesOf(cx).names.has(n.name) || (n.op === 'lit' && /-/.test(written(n)))) cannot(`a ${op} with a '-' known only as it runs`, e); });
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
