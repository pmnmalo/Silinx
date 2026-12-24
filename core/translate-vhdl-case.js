// Silinx - a Verilog case with an item that VHDL has no choice for (#9982, core/translate-to-vhdl.js): one that is not a
// constant (the one-hot case (1'b1), sel[0]: …) or, of a casez or casex, one with don't-care bits; and one on a condition
// (case (&a), #10254). The conditions of an
// if / elsif chain, in the items' order: the selector and the item compared at the width and the sign of all of the case's
// expressions (IEEE 1364-2005 9.5), bit by bit as === does: vectors as std_logic_vectors, whose = tells an x from a 0.
// Isomorphic ES module.
import { cannot, walk } from './translate-util.js';
import { bitOf, bitString, compareH, exprH, ownType, PREC, signedType, toBool, toNum, toSlv, valueAt, wrap } from './translate-vhdl-expr.js';

const TRUE = { always: true };
const isRef = (cx, n) => n.op === 'ref' && ['signal', 'port', 'var', 'loop'].includes(cx.type(n.name)?.kind);
/** The declaration of a constant of the module (null: of none). */
const constDecl = (cx, name) => [...(cx.mod.params || []).filter(p => p.local), ...(cx.mod.decls || []).filter(x => x.kind === 'const')].find(x => x.name === name);
/** A constant's value: a literal's, or that of the localparam it names. */
export function constantOf(cx, c, k) {
  if (c.op !== 'ref') return exprH(cx, c, k.w, k);
  const d = constDecl(cx, c.name), T = cx.type(c.name);
  const e = d?.default ?? d?.value;
  if (!e || (e.op !== 'int' && e.op !== 'lit')) return { t: 'name' };
  const own = T.t === 'int' ? { w: 32, s: true } : { w: T.w, s: signedType(T) };
  const v = own.w == null ? null : valueAt(exprH(cx, e, own.w, own), own);
  return v == null ? { t: 'name' } : { t: 'int', v };
}

/** The first name of an item that is no constant of VHDL's: a signal's, a variable's, a loop's (null: none). */
function notConstant(cx, c) {
  let name = null;
  walk(c, n => { if (name == null && isRef(cx, n)) name = n.name; });
  return name;
}
// a literal's bits, those of the localparam that names one, or of a concatenation of them (null: another expression)
function literalOf(cx, c) {
  if (c.op === 'lit') return { bits: c.bits.toLowerCase().replace(/\?/g, 'z'), unsized: c.sized === false, s: !!c.signed };
  if (c.op === 'ref') {
    const d = constDecl(cx, c.name), e = d?.default ?? d?.value, T = cx.type(c.name);
    if (e?.op !== 'lit') return null;
    const own = literalOf(cx, e), w = T?.w ?? own.bits.length;
    return { bits: extended(own, w, own.s), s: signedType(T) };
  }
  if (c.op === 'concat') {
    const parts = c.parts.map(p => literalOf(cx, p));
    return parts.every(Boolean) ? { bits: parts.map(p => p.bits).join(''), s: false } : null;
  }
  return null;
}
// (an unsized literal's x or z goes up to any width; a sized one is extended with its sign's, or with 0)
const extended = ({ bits, unsized }, w, s) => (bits.length >= w ? bits.slice(bits.length - w) : bits.padStart(w, s || unsized && /^[xz]/.test(bits) ? bits[0] : '0'));
/** Whether an item has don't-care bits: z (?) of a casez, x too of a casex. */
function hasWild(cx, c, variant) {
  let wild = false;
  const look = e => walk(e, n => {
    if (n.op === 'lit' && (variant === 'casex' ? /[xz?]/i : /[z?]/i).test(n.bits)) wild = true;
    else if (n.op === 'ref' && !wild) { const d = constDecl(cx, n.name), v = d?.default ?? d?.value; if (v?.op === 'lit') look(v); }
  });
  if (variant === 'casez' || variant === 'casex') look(c);
  return wild;
}
// a constant's bits at the case's width, '-' its don't-cares (null: not a constant, or not one worked out here)
export function patternOf(cx, c, k, variant) {
  if (notConstant(cx, c) != null) return null;
  const l = literalOf(cx, c);
  if (l && /[xz]/.test(l.bits)) {
    const bits = extended(l, k.w, k.s);
    return variant === 'casex' ? bits.replace(/[xz]/g, '-') : variant === 'casez' ? bits.replace(/z/g, '-') : bits;   // (a plain case: compared as they are)
  }
  if (hasWild(cx, c, variant)) return cannot(`a ${variant} item with don't-care bits inside an expression`, c);
  const v = valueAt(constantOf(cx, c, k), k);
  return v == null ? null : BigInt.asUintN(k.w, v).toString(2).padStart(k.w, '0');
}

export const literal = bits => ({ c: bitString(bits), p: PREC.atom, t: 'lit', bits, w: bits.length });
/** A constant's bits at the case's width cut to the n of a value (signed: the bits above them its sign's, else 0): null
 *  when the value never has them. */
export function lowPattern(bits, n, signed) {
  const above = bits.slice(0, bits.length - n), low = bits.slice(bits.length - n);
  if (!signed || !above) return /[^0-]/.test(above) ? null : low;
  const sign = new Set([...above, low[0]].filter(b => b !== '-'));
  return sign.size > 1 ? null : ([...sign][0] ?? '-') + low.slice(1);
}

const eq = (a, b) => ({ c: `${wrap(a, PREC.rel + 1)} = ${b}`, p: PREC.rel, t: 'bool' });
// (made of bits and literals only, its type is not known from the other side when that is a literal, or is so made too)
const typed = r => (r.open ? { ...r, c: `std_logic_vector'(${r.c})`, p: PREC.atom, open: false } : r);
/** The condition of a value r of the case's context k equal to a constant's bits (named: the constant's name, of r's own
 *  type and width): null when none of its values is, TRUE when they all are. */
function equalsBits(r, bits, k, named) {
  if (r.t === 'int') { // (an integer: 32 bits, signed)
    if (/[^01]/.test(bits)) return cannot("an integer compared with don't-care or unknown bits");
    const v = BigInt(`0b${bits}`), i = BigInt.asIntN(32, v);
    return (k.s ? BigInt.asIntN(k.w, v) === i : v === BigInt.asUintN(32, v)) ? eq(r, String(i)) : null;
  }
  const n = r.t === 'bool' || r.t === 'sl' ? 1 : r.w == null ? cannot('a case on a vector of a width not known') : Math.min(r.w, k.w);
  const low = lowPattern(bits, n, r.t === 'sgn' || (r.t === 'slv' && !!r.s));
  if (low == null) return null;
  if (/^-+$/.test(low)) return TRUE;
  if (r.t === 'bool') return low === '1' ? r : low === '0' ? { c: `not ${wrap(r, PREC.misc + 1)}`, p: PREC.misc, t: 'bool' } : null;
  if (r.t === 'sl') return eq(r, `'${low.toUpperCase()}'`);
  if (!low.includes('-')) return eq(typed(toSlv(r, n)), named && named.w === n ? named.c : bitString(low));
  // (the bits compared: a part of a named vector; else the others masked, 0 and '0' is '0' whatever the bit)
  const care = /^-*([^-]+)-*$/.exec(low);
  if (care && r.name && r.end != null) {
    const lo = n - low.indexOf(care[1]) - care[1].length, hi = lo + care[1].length - 1;
    if (hi === lo) return eq({ c: bitOf(r, lo), p: PREC.atom }, `'${care[1].toUpperCase()}'`);
    const at = i => (r.asc ? r.end - i : r.end + i), part = `${r.of ?? r.c}(${at(hi)} ${r.asc ? 'to' : 'downto'} ${at(lo)})`;
    return eq({ c: r.t === 'sgn' || r.raw ? `std_logic_vector(${part})` : part, p: PREC.atom }, bitString(care[1]));
  }
  const mask = bitString(low.replace(/[^-]/g, '1').replace(/-/g, '0'));
  return eq({ c: `(${wrap(typed(toSlv(r, n)), PREC.logic + 1)} and ${mask})`, p: PREC.atom }, bitString(low.replace(/-/g, '0')));
}
/** The condition of two values that are not constants equal. */
function equals(e, a, b, k) {
  if (a.t === 'bool' || b.t === 'bool' || a.t === 'int' || b.t === 'int' || (a.t === 'sl' && b.t === 'sl')) return compareH(e, a, b, k);
  const wa = a.t === 'sl' ? 1 : a.w, wb = b.t === 'sl' ? 1 : b.w;
  if (wa == null || wb == null) return cannot('a case on a vector of a width not known', e);
  const n = Math.min(k.w, Math.max(wa, wb)), [x, y] = [a, b].map(r => typed(toSlv(r.t === 'sl' ? toNum(r) : r, n)));
  return eq(x, wrap(y, PREC.rel + 1));
}

/**
 * The branches of a case as an if / elsif chain: [{ cond, body }] in the items' order, cond null for one always taken
 * (the last: what follows it never is). An item whose every expression equals no value of the selector is left out.
 */
export function caseBranches(cx, s) {
  const all = [s.expr, ...s.items.flatMap(i => i.choices)], types = all.map(e => ownType(cx, e));
  if (types.some(t => t.w == null)) cannot('a case with an item that is not a constant, on a width not known', s);
  const k = { w: types.reduce((w, t) => Math.max(w, t.w), 0), s: types.every(t => t.s), all: true };
  // (a signed vector in an unsigned case: its bits)
  const value = e => {
    const T = !k.s && e.op === 'ref' && cx.type(e.name), r = exprH(cx, e, k.w, T && T.t === 'sgn' ? { ...k, s: true } : k);
    return r.t === 'sgn' && T ? { ...r, t: 'slv', c: `std_logic_vector(${r.c})`, raw: r.c, of: r.c } : r;
  };
  const pattern = e => patternOf(cx, e, k, s.variant);
  const own = pattern(s.expr);
  if (own?.includes('-')) cannot(`a ${s.variant} on a constant with don't-care bits`, s);
  // (a localparam of the other side's type keeps its name)
  const named = e => { const T = e.op === 'ref' && cx.type(e.name); return T && T.t === 'slv' ? { c: cx.name(e.name), w: T.w } : null; };
  // (a condition of VHDL's is true or false: once compared with both, nothing is left, and the second is the else, so that
  // no latch is made; one compared with the same again never is, #10254)
  const seen = new Set();
  const once = r => {
    if (r?.t !== 'bool' || !isCondition(cx, s.expr)) return r;
    if (seen.has(r.c)) return null;
    return seen.add(r.c).size === 2 ? TRUE : r;
  };
  const test = c => {
    const bits = pattern(c);
    if (own != null && bits != null) return [...bits].every((b, i) => b === '-' || b === own[i]) ? TRUE : null;
    if (bits != null) return once(equalsBits(value(s.expr), bits, k, named(c)));
    if (own != null) return equalsBits(value(c), own, k, named(s.expr));
    return equals({ ...c, o: '===' }, value(s.expr), value(c), k);
  };
  const out = [];
  for (const it of s.items) {
    const conds = it.choices.map(test).filter(Boolean);
    if (conds.includes(TRUE)) { out.push({ cond: null, body: it.body }); return out; }
    if (conds.length) out.push({ cond: conds.map(c => (conds.length > 1 ? wrap(toBool(c), PREC.logic + 1) : c.c)).join(' or '), body: it.body });
  }
  return out;
}
// a selector that is a condition in VHDL, a reduction's or a comparison's, no value a case can choose on (#10254)
const isCondition = (cx, e) => exprH(cx, e).t === 'bool';
/** Whether a case is written as a chain: a condition's, or one with an item that is not a constant, or with don't-care bits. */
export const needsChain = (cx, s) => isCondition(cx, s.expr) || s.items.some(i => i.choices.some(c => notConstant(cx, c) != null || hasWild(cx, c, s.variant)));
