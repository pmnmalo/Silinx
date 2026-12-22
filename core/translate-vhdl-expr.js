// Silinx - a Verilog expression in VHDL (#2693, core/translate-to-vhdl.js): Verilog's untyped bit vectors become VHDL's
// std_logic_vector, its arithmetic numeric_std's on unsigned (signed for a signed reg), its conditions booleans; the
// conversions are written where VHDL's types need them, and the widths Verilog extends to are resized.
// Isomorphic ES module: no DOM and no Node APIs.
import { cannot, intOf } from './translate-util.js';

// VHDL's precedence (higher binds tighter): logical, relational, shift, adding, sign, multiplying, misc, a primary
const P = { logic: 1, rel: 2, shift: 3, add: 4, sign: 5, mul: 6, misc: 7, atom: 9 };
const wrap = (r, p) => (r.p < p ? `(${r.c})` : r.c);
const atom = (c, t, more = {}) => ({ c, p: P.atom, t, ...more });

/** A bit string as a VHDL literal: "0101", x"A5" for whole hex digits of 8 bits or more. */
function bitString(bits) {
  const b = bits.toUpperCase();
  if (/^[01]+$/.test(b) && b.length >= 8 && b.length % 4 === 0) return `x"${BigInt(`0b${b}`).toString(16).toUpperCase().padStart(b.length / 4, '0')}"`;
  return `"${b}"`;
}
const fit = (bits, n) => (bits.length >= n ? bits.slice(bits.length - n) : bits.padStart(n, /^[xz]/.test(bits) ? bits[0] : '0'));
// a negated integer: neg, the one its minus is on (x + -1 is written x - 1); litW, the literal's own width in Verilog.
// Not a primary in VHDL: parenthesized after an operator (P.add: x * (-3), 2 + (-1))
const negated = (n, litW) => ({ c: `-${wrap(n, P.sign + 1)}`, p: P.add, t: 'int', v: n.v != null ? -n.v : undefined, neg: n, litW });
// a magnitude that is a VHDL integer, and whose negative fits a signed of w bits
const inRange = (v, w) => !(v > 2147483647 || (w != null && w < 32 && v >= 2 ** (w - 1)));
/** A negative integer as Verilog's bits of an unsigned (signed) vector of w: numeric_std's unsigned operators take a natural. */
function negBits(r, w, t = 'uns') {
  if (w == null) return cannot('a negative number with a vector whose width is not known');
  const T = t === 'uns' ? 'unsigned' : 'signed';
  if (r.v == null || inRange(-r.v, w)) return atom(t === 'uns' ? `unsigned(to_signed(${r.c}, ${w}))` : `to_signed(${r.c}, ${w})`, t, { w });
  return atom(`${T}'(${bitString(BigInt.asUintN(w, BigInt(r.v)).toString(2).padStart(w, '0'))})`, t, { w });
}
const litVal = r => (r.t === 'lit' && /^[01]+$/.test(r.bits) && r.bits.length <= 31 ? parseInt(r.bits, 2) : null);

// ------------------------------------------------------------------ conversions
// A vector's text as an unsigned (signed): converted, unsigned(a & '0'), when it has a type of its own; qualified,
// unsigned'(x & '0'), when it is made of bits and literals only (open), whose type VHDL takes from where it is, and a
// conversion gives none (#9736)
const numeric = (T, r) => `${T}${r.open ? "'" : ''}(${r.c})`;
/** To a numeric operand: unsigned (signed), or an integer (a literal's value). */
function toNum(r) {
  switch (r.t) {
    case 'uns': case 'sgn': case 'int': return r;
    // (s: a signed expression's value, x | y of signed ones)
    case 'slv': return atom(numeric(r.s ? 'signed' : 'unsigned', r), r.s ? 'sgn' : 'uns', { w: r.w });
    case 'lit': { const v = litVal(r); return v != null ? atom(String(v), 'int', { v }) : atom(`unsigned'(${bitString(r.bits)})`, 'uns', { w: r.bits.length }); }
    case 'sl': return atom(`unsigned'(0 => ${r.c})`, 'uns', { w: 1 });
  }
  return cannot('a condition used as a number');
}
/** To a std_logic_vector of n bits (n: a number, or null when not known: the value's own width). */
function toSlv(r, n, wc) {
  switch (r.t) {
    case 'slv':
      if (n == null || r.w == null || r.w === n) return r;
      if (r.p === P.atom && r.name && r.w > n) return atom(`${r.c}(${n - 1} downto 0)`, 'slv', { w: n });
      return atom(`std_logic_vector(resize(${wrap(toNum(r.w > n ? { ...r, s: false } : r), P.atom)}, ${n}))`, 'slv', { w: n });
    case 'uns': case 'sgn':
      if (n == null || r.w == null || r.w === n) return atom(`std_logic_vector(${r.c})`, 'slv', { w: r.w });
      // (cut: its low bits, as Verilog does; numeric_std's resize of a signed keeps the sign bit instead)
      return atom(`std_logic_vector(resize(${r.t === 'sgn' && n < r.w ? `unsigned(${r.c})` : r.c}, ${n}))`, 'slv', { w: n });
    case 'int': {
      if (r.v === 0 && (n != null || wc != null)) return atom("(others => '0')", 'slv', { w: n, others: true });
      if (r.v != null && r.v >= 0 && n != null) return atom(bitString(BigInt.asUintN(n, BigInt(r.v)).toString(2).padStart(n, '0')), 'slv', { w: n, open: true });
      if (n == null && wc == null) return cannot('an integer whose width is not known here');
      return atom(`std_logic_vector(${r.v != null && r.v < 0 ? 'to_signed' : 'to_unsigned'}(${r.c}, ${n ?? wc}))`, 'slv', { w: n });
    }
    case 'lit': return atom(bitString(n == null ? r.bits : fit(r.bits, n)), 'slv', { w: n ?? r.bits.length, open: true });
    case 'sl': return n === 1 ? atom(`(0 => ${r.c})`, 'slv', { w: 1, others: true }) : atom(`(0 => ${r.c}, others => '0')`, 'slv', { w: n, others: true });
  }
  return cannot('a condition used as a vector');
}
/** To a std_logic. */
export function toSl(r) {
  if (r.t === 'sl') return r;
  if (r.t === 'lit') return atom(`'${r.bits[r.bits.length - 1].toUpperCase()}'`, 'sl');
  if (r.t === 'int' && (r.v === 0 || r.v === 1)) return atom(`'${r.v}'`, 'sl');
  if ((r.t === 'slv' || r.t === 'uns') && r.name) return atom(`${r.c}(${r.lsb ?? 0})`, 'sl');
  return cannot('a value of more than one bit given to a single bit');
}
/** To a condition. */
export function toBool(r) {
  switch (r.t) {
    case 'bool': return r;
    case 'sl': return { c: `${wrap(r, P.rel + 1)} = '1'`, p: P.rel, t: 'bool' };
    case 'slv': return { c: `${wrap(toNum(r), P.rel + 1)} /= 0`, p: P.rel, t: 'bool' };
    case 'uns': case 'sgn': case 'int': return { c: `${wrap(r, P.rel + 1)} /= 0`, p: P.rel, t: 'bool' };
    case 'lit': return atom(/1/.test(r.bits) ? 'true' : 'false', 'bool');
  }
  return cannot('this value used as a condition');
}
/** To an integer. */
export function toInt(r) {
  if (r.t === 'int') return r;
  if (r.t === 'lit') { const v = litVal(r); if (v != null) return atom(String(v), 'int', { v }); }
  if (r.t === 'slv' || r.t === 'lit') return atom(`to_integer(${toNum(r).c})`, 'int');
  if (r.t === 'uns' || r.t === 'sgn') return atom(`to_integer(${r.c})`, 'int');
  return cannot('this value used as an integer');
}
/** A value assigned to (or compared with) something of type T ({ t, w }). */
export function toType(r, T) {
  switch (T.t) {
    case 'sl': return toSl(r);
    case 'int': return toInt(r);
    case 'sgn': { const s = toSlv(r, T.w, T.wc); return s.others ? s : atom(numeric('signed', s), 'sgn', { w: T.w }); }
    case 'slv': return toSlv(r, T.w, T.wc);
    case 'str': case 'real': return r;
  }
  return cannot('a value of this type');
}

// ------------------------------------------------------------------ expressions
const REL = { '==': '=', '!=': '/=', '===': '=', '!==': '/=', '<': '<', '<=': '<=', '>': '>', '>=': '>=' };
const SHIFT = { '<<': true, '>>': true, '<<<': true, '>>>': true }, VEC = { slv: true, uns: true, sgn: true };
const LOGIC = { '&': 'and', '|': 'or', '^': 'xor', '~^': 'xnor', '^~': 'xnor' };
export const bitLike = r => r.t === 'sl' || (r.t === 'lit' && r.bits.length === 1) || (r.t === 'int' && (r.v === 0 || r.v === 1));

// An expression's own type in Verilog, { w, s }: its width (null: not known) and whether it is signed (IEEE 1364-2005 5.4.1,
// 5.5.1). Kept by node (a chain of operators read once, in a loop, #3375).
function ownType(cx, e) {
  const seen = cx.ownTypes ??= new WeakMap(), chain = [];
  let x = e;
  for (; x?.op === 'binary' && !seen.has(x); x = x.a) chain.push(x);
  let t = seen.get(x) ?? leafType(cx, x);
  if (x && typeof x === 'object') seen.set(x, t);
  for (let i = chain.length - 1; i >= 0; i--) seen.set(chain[i], t = binaryType(chain[i].o, t, ownType(cx, chain[i].b)));
  return t;
}
const bothTypes = (a, b) => ({ w: a.w == null || b.w == null ? null : Math.max(a.w, b.w), s: a.s && b.s });
const binaryType = (o, a, b) => (REL[o] || o === '&&' || o === '||' ? { w: 1, s: false } : SHIFT[o] || o === '**' ? a : bothTypes(a, b));
function leafType(cx, e) {
  const bits = w => ({ w, s: false });
  switch (e?.op) {
    case 'int': return { w: 32, s: true };
    case 'lit': return { w: e.sized === false ? Math.max(32, e.bits.length) : e.bits.length, s: !!e.signed };
    case 'ref': { const T = cx.type(e.name); return T?.t === 'int' ? { w: 32, s: true } : { w: T?.w ?? null, s: T?.t === 'sgn' }; }
    case 'index': { const T = e.base.op === 'ref' ? cx.type(e.base.name) : null; return T?.t === 'array' ? { w: T.elem.w ?? null, s: T.elem.t === 'sgn' } : bits(1); }
    case 'slice': { const l = intOf(e.left), r = intOf(e.right); return bits(l != null && r != null ? Math.abs(l - r) + 1 : null); }
    case 'pslice': return bits(intOf(e.width));
    case 'concat': return bits(e.parts.reduce((n, x) => { const w = ownType(cx, x).w; return n == null || w == null ? null : n + w; }, 0));
    case 'repl': { const n = intOf(e.count), w = ownType(cx, e.value).w; return bits(n == null || w == null ? null : n * w); }
    case 'unary': return e.o === '~' || e.o === '-' || e.o === '+' ? ownType(cx, e.a) : bits(1);
    case 'cond': return bothTypes(ownType(cx, e.then), ownType(cx, e.else));
    case 'call': {
      if (e.name === '$signed' || e.name === '$unsigned') return { w: ownType(cx, e.args[0]).w, s: e.name === '$signed' };
      const T = cx.func(e.name)?.ret;
      return T?.t === 'int' ? { w: 32, s: true } : { w: T?.w ?? null, s: T?.t === 'sgn' };
    }
  }
  return bits(null);
}
// The context an operand is read in, { w, s, all }: the width and the sign of the whole expression it is in, and whether all
// its bits count (under >>, / and %, which bring the high ones down; compared, joined, where no width is wanted)
const contextOf = (t, want) => ({ w: t.w == null ? null : Math.max(t.w, want ?? 0), s: t.s, all: want == null });
// a value of the context's sign: a signed operand of an unsigned expression is unsigned, a vector of a signed one signed
const inContext = (r, k) => (r.t === 'sgn' && !k.s ? atom(`unsigned(${r.c})`, 'uns', { w: r.w }) : r.t === 'slv' && k.s ? { ...r, s: true } : r);

/**
 * A Verilog expression in VHDL: { c, p, t, w } (t: bool, sl, slv, uns, sgn, int, lit, str; w: a vector's width when known).
 * cx.name(n) -> the VHDL name; cx.type(n) -> { t, w, wc, elem, kind } of a declared name; want: the width it goes to
 * (Verilog's context width, for + and -). k: the context it is in (an operand's; else its own).
 */
export function exprH(cx, e, want = null, k = null) {
  if (e?.op === 'binary') return binaryH(cx, e, want, k);
  const r = primaryH(cx, e, want, k ??= contextOf(ownType(cx, e), want));
  return inContext(r, k);
}
function primaryH(cx, e, want, k) {
  switch (e?.op) {
    case 'int': return String(e.value).startsWith('-') ? negated(atom(e.value.slice(1), 'int', { v: -Number(e.value) }), 32) : atom(e.value, 'int', { v: Number(e.value) });
    case 'real': return atom(String(e.value).includes('.') ? String(e.value) : `${e.value}.0`, 'real');
    case 'str': return atom(`"${String(e.value).replace(/"/g, '""')}"`, 'str');
    case 'lit': return e.sized === false && /^[01]+$/.test(e.bits) && e.bits.length <= 31 ? atom(String(parseInt(e.bits, 2)), 'int', { v: parseInt(e.bits, 2) }) : atom(bitString(e.bits), 'lit', { bits: e.bits, w: e.bits.length });
    case 'ref': {
      const T = cx.type(e.name);
      if (!T) return cannot(`the name '${e.name}' (not declared in this module)`, e);
      return atom(cx.name(e.name), T.t, { w: T.w, wc: T.wc, name: true, lsb: T.lsb, v: T.v });
    }
    case 'index': return indexH(cx, e);
    case 'slice': case 'pslice': return sliceH(cx, e);
    case 'concat': {
      const parts = e.parts.map(x => exprH(cx, x)).map(r => (r.t === 'sl' || r.t === 'lit' && r.bits.length === 1 ? toSl(r) : toSlv(r, r.w)));
      const w = parts.reduce((a, r) => (a == null || (r.t !== 'sl' && r.w == null) ? null : a + (r.t === 'sl' ? 1 : r.w)), 0);
      return parts.length === 1 ? parts[0] : { c: parts.map(r => wrap(r, P.add + 1)).join(' & '), p: P.add, t: 'slv', w, concat: true, open: parts.every(r => r.t === 'sl' || r.open) };
    }
    case 'repl': return replH(cx, e);
    case 'unary': return unaryH(cx, e, want, k);
    case 'call': return callH(cx, e);
    // (in a concurrent statement: an intermediate signal of its own, cx.hoist)
    case 'cond': return cx.hoist ? cx.hoist(e) : cannot('a conditional expression (?:) inside another expression', e);
  }
  return cannot(`an expression of kind '${e?.op}'`, e);
}
function indexH(cx, e) {
  const b = exprH(cx, e.base);
  const T = e.base.op === 'ref' ? cx.type(e.base.name) : null;
  const i = toInt(exprH(cx, e.index));
  if (T?.t === 'array') return atom(`${b.c}(${i.c})`, T.elem.t, { w: T.elem.w, name: true });
  if (b.t !== 'slv' && b.t !== 'uns' && b.t !== 'sgn') cannot('an index of something other than a vector or a memory', e);
  return atom(`${wrap(b, P.atom)}(${i.c})`, 'sl', { name: b.name });
}
function sliceH(cx, e) {
  const b = exprH(cx, e.base);
  if (!b.name) cannot('a part-select of an expression', e);
  const asc = e.base.op === 'ref' && cx.type(e.base.name)?.asc;
  let l, r;
  if (e.op === 'slice') { l = exprH(cx, e.left); r = exprH(cx, e.right); } else {
    const s = toInt(exprH(cx, e.start)), w = toInt(exprH(cx, e.width));
    const lo = s, hi = { c: w.v != null && s.v != null ? String(s.v + w.v - 1) : `${s.c} + ${w.v != null ? w.v - 1 : `${w.c} - 1`}`, p: P.add };
    [l, r] = e.dir === '+' ? (asc ? [lo, hi] : [hi, lo]) : (asc ? [{ c: `${s.c} - ${w.v != null ? w.v - 1 : `${w.c} + 1`}`, p: P.add }, s] : [s, { c: `${s.c} - ${w.v != null ? w.v - 1 : `${w.c} + 1`}`, p: P.add }]);
  }
  const n = intOf(e.left) != null && intOf(e.right) != null ? Math.abs(intOf(e.left) - intOf(e.right)) + 1 : e.op === 'pslice' ? intOf(e.width) : null;
  return atom(`${b.c}(${toInt(l).c} ${asc ? 'to' : 'downto'} ${toInt(r).c})`, b.t === 'sgn' ? 'slv' : b.t, { w: n, name: true, lsb: asc ? null : intOf(e.right) });
}
function replH(cx, e) {
  const n = intOf(e.count);
  const v = exprH(cx, e.value);
  if (n == null) return cannot('a replication of a count that is not constant', e);
  if (bitLike(v)) return atom(`std_logic_vector'(${n - 1} downto 0 => ${toSl(v).c})`, 'slv', { w: n });
  const s = toSlv(v, v.w);
  if (n > 8) return cannot('a replication of a vector more than 8 times', e);
  return { c: Array(n).fill(wrap(s, P.add + 1)).join(' & '), p: P.add, t: 'slv', w: s.w == null ? null : s.w * n, concat: true, open: s.open };
}
function unaryH(cx, e, want, k) {
  const same = e.o === '~' || e.o === '-' || e.o === '+';
  let a = same ? exprH(cx, e.a, want, k) : exprH(cx, e.a);
  // (~ and - set the bits above their operand: at the width it goes to)
  if (e.o === '~' && a.t === 'sl' && want > 1) a = atom(`resize(${toNum(a).c}, ${want})`, 'uns', { w: want });
  if ((e.o === '~' || e.o === '-') && a.w != null && want > a.w && VEC[a.t] && !(a.t === 'sgn' && e.o === '~')) a = atom(`resize(${toNum(a).c}, ${want})`, toNum(a).t, { w: want });
  switch (e.o) {
    case '!': return { c: `not ${wrap(toBool(a), P.misc + 1)}`, p: P.misc, t: 'bool' };
    case '~':
      if (a.t === 'bool') return { c: `not ${wrap(a, P.misc + 1)}`, p: P.misc, t: 'bool' };
      if (a.t === 'lit') return atom(bitString(a.bits.replace(/[01]/g, b => (b === '1' ? '0' : '1'))), 'lit', { bits: a.bits.replace(/[01]/g, b => (b === '1' ? '0' : '1')), w: a.w });
      if (a.t === 'int') return cannot('~ of an integer', e);
      return { c: `not ${wrap(a, P.misc + 1)}`, p: P.misc, t: a.t, w: a.w, open: a.open };
    case '-': { const n = toNum(a); return n.t === 'int' ? negated(n, a.t === 'lit' ? a.w : 32) : { c: `0 - ${wrap(n, P.add + 1)}`, p: P.add, t: n.t, w: n.w }; }
    case '+': return a;
    case '|': case '~|': { const n = toNum(a); return { c: `${wrap(n, P.rel + 1)} ${e.o === '|' ? '/=' : '='} 0`, p: P.rel, t: 'bool' }; }
    case '&': case '~&': {
      if (!a.name) cannot(`the reduction ${e.o} of an expression`, e);
      return { c: `${a.c} ${e.o === '&' ? '=' : '/='} (${a.c}'range => '1')`, p: P.rel, t: 'bool' };
    }
    case '^': case '~^': case '^~': {
      if (!a.name || a.w == null || a.w > 16) cannot(`the reduction ${e.o} of this vector`, e);
      const lo = a.lsb ?? 0;
      const x = { c: Array.from({ length: a.w }, (_, i) => `${a.c}(${lo + i})`).join(' xor '), p: P.logic, t: 'sl' };
      return e.o === '^' ? x : { c: `not (${x.c})`, p: P.misc, t: 'sl' };
    }
  }
  return cannot(`the operator ${e.o}`, e);
}
// A chain of binary operators (a + b + c …, its left operands nesting as deep as it is long) in a loop (#3375): each
// operator translates its left operand first (at the width it wants: + and the logic operators pass theirs on), so the
// deepest one's, then each operator up with the one below it
// the width wanted of an operator's operands (the left one's only, of a shift) and their context, [want, k]
function operandsIn(cx, { o, a, b }, want, k) {
  if (o === '&&' || o === '||') return [null, null];
  if (REL[o]) { const c = contextOf(bothTypes(ownType(cx, a), ownType(cx, b)), null); return [c.w, c]; }
  return o === '>>' || o === '>>>' || o === '/' || o === '%' ? [k.w ?? want, { ...k, all: true }] : [want, k];
}
function binaryH(cx, e, want, k) {
  const chain = [[e, want, k ?? contextOf(ownType(cx, e), want)]];
  for (let x = e; x.a?.op === 'binary';) { const [, w, c] = chain[chain.length - 1], [n, d] = operandsIn(cx, x, w, c); x = x.a; chain.push([x, n, d ?? contextOf(ownType(cx, x), n)]); }
  let a = exprH(cx, chain[chain.length - 1][0].a, ...operandsIn(cx, ...chain[chain.length - 1]));
  for (let i = chain.length - 1; i >= 0; i--) a = inContext(binary1H(cx, ...chain[i], a), chain[i][2]);
  return a;
}
// one operator, a its left operand translated
function binary1H(cx, e, want, k, a) {
  const o = e.o;
  if (o === '&&' || o === '||') {
    a = toBool(a);
    const b = toBool(exprH(cx, e.b));
    const v = o === '&&' ? 'and' : 'or';
    return { c: `${logicOperand(a, v)} ${v} ${logicOperand(b, v)}`, p: P.logic, t: 'bool', op: v };
  }
  const b = SHIFT[o] || o === '**' ? exprH(cx, e.b) : exprH(cx, e.b, ...operandsIn(cx, e, want, k));
  if (REL[o]) return compareH(e, a, b);
  if (LOGIC[o] || o === '~&' || o === '~|') return logicH(e, a, b, want, k);
  if (o === '+' || o === '-' || o === '*' || o === '/' || o === '%' || o === '**') return arithH(e, a, b, want, k);
  if (SHIFT[o]) {
    // (a literal shifted: an unsigned of its width; an integer: a product or a quotient of a power of 2)
    const n = a.t === 'lit' ? atom(`unsigned'(${bitString(a.bits)})`, 'uns', { w: a.w }) : toNum(a), by = toInt(b);
    if (n.t === 'int') {
      const f = by.v != null ? String(2 ** by.v) : `2 ** ${wrap(by, P.misc + 1)}`;
      return { c: `${wrap(n, P.mul)} ${o === '<<' || o === '<<<' ? '*' : '/'} ${f}`, p: P.mul, t: 'int' };
    }
    const left = o === '<<' || o === '<<<', logical = o === '>>' && n.t === 'sgn';
    // (at the width it goes to: the bits shifted out of the operand to the left, the sign's shifted in from its left)
    const w = n.w != null && (left || logical) ? Math.max(n.w, (left ? want : k.w) ?? 0) : n.w, v = w > n.w ? `resize(${n.c}, ${w})` : n.c;
    const x = left ? `shift_left(${v}, ${by.c})` : logical ? `signed(shift_right(unsigned(${v}), ${by.c}))` : `shift_right(${v}, ${by.c})`;
    return atom(x, n.t, { w });
  }
  return cannot(`the operator ${o}`, e);
}
// (VHDL: "a and b or c" needs its parentheses; a chain of one operator does not)
const logicOperand = (r, op) => (r.p === P.logic && r.op !== op ? `(${r.c})` : wrap(r, P.logic));
function logicH(e, a, b, want, k) {
  const o = e.o === '~&' ? 'nand' : e.o === '~|' ? 'nor' : LOGIC[e.o];
  if (a.t === 'bool' || b.t === 'bool') {
    if (o === 'xnor') return { c: `${wrap(toBool(a), P.rel + 1)} = ${wrap(toBool(b), P.rel + 1)}`, p: P.rel, t: 'bool' };
    const x = toBool(a), y = toBool(b);
    return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'bool', op: o };
  }
  if (bitLike(a) && bitLike(b)) { const x = toSl(a), y = toSl(b); return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'sl', op: o }; }
  let n = Math.max(a.w ?? 0, b.w ?? 0) || null;
  // (a negative number has ones above the vector, one larger than the vector has bits there: at the width it goes to)
  const over = r => r.neg || big(toNum(r), n, k.s ? 'sgn' : 'uns');
  if (n != null && ((a.t === 'int' && over(a)) || (b.t === 'int' && over(b)))) n = Math.max(n, want ?? k.w ?? 32);
  if (n > 1) { if (a.t === 'sl') a = toNum(a); if (b.t === 'sl') b = toNum(b); }
  const x = toSlv(a.t === 'uns' || a.t === 'sgn' ? toSlv(a, n) : a, n), y = toSlv(b.t === 'uns' || b.t === 'sgn' ? toSlv(b, n) : b, n);
  if (x.others || y.others) return cannot('a bitwise operation with a constant whose width is not known', e);
  return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'slv', w: n, op: o, open: x.open && y.open };
}
// a positive integer that does not fit a vector of w bits (numeric_std cuts it)
const big = (r, w, t) => r.t === 'int' && r.v != null && r.v >= 2 ** (t === 'sgn' ? w - 1 : w);
// a quotient at the width of its context: its integer larger than the vector, a negative one, the most negative number by -1
const quotWide = (x, y, t, w, o) => !!(x.neg || y.neg) || big(x, w, t) || big(y, w, t) || (t === 'sgn' && o === '/' && !(y.t === 'int' && y.v > 0));
function arithH(e, a, b, want, k) {
  let x = toNum(a), y = toNum(b), o = e.o;
  const t = x.t === 'sgn' || y.t === 'sgn' ? 'sgn' : 'uns', sum = o === '+' || o === '-', ints = x.t === 'int' && y.t === 'int', quot = o === '/' || o === '%';
  // (Verilog's % has the dividend's sign: rem; mod where neither is negative)
  if (o === '%') o = t === 'sgn' || (ints && (x.v < 0 || y.v < 0)) ? 'rem' : 'mod';
  let w = Math.max(x.t === 'int' ? 0 : x.w ?? 0, y.t === 'int' ? 0 : y.w ?? 0) || null;
  // (Verilog adds at the width it assigns to: the carry kept; a negative number's width counts: always for a quotient,
  // where no width is given for a sum or a product, whose low bits are the same)
  const neg = x.neg ? x : y.neg ? y : null, low = want ?? neg?.litW ?? 0;
  const at = w == null ? null : sum ? Math.max(w, low) : quot ? (quotWide(x, y, t, w, o) ? Math.max(w, k.w ?? want ?? 0, neg?.litW ?? 0) : w)
    : !neg ? (big(x, w, t) || big(y, w, t) ? Math.max(w, want ?? 0) : w) : t === 'sgn' && inRange(-neg.v, w) ? w : Math.max(w, low);
  // x + -1: x - 1; x - -1: x + 1; -1 + x: x - 1 (VHDL has no sign after an operator, numeric_std's unsigned no negative)
  const flips = r => r.neg && inRange(r.neg.v, at);
  if (o === '+' && flips(x) && !y.neg) [x, y] = [y, x];
  if (sum && flips(y)) { o = o === '+' ? '-' : '+'; y = y.neg; }
  if (ints) {
    const v = x.v != null && y.v != null ? intOf({ op: 'binary', o: e.o, a: { op: 'int', value: x.v }, b: { op: 'int', value: y.v } }) : undefined;
    const p = o === '**' ? P.misc : sum ? P.add : P.mul;
    return { c: `${wrap(x, p)} ${o} ${wrap(y, p + 1)}`, p, t: 'int', v: v ?? undefined };
  }
  if (o === '**') return cannot('** of a vector', e);
  const wide = r => (r.t === 'int' || r.w === at ? r : atom(`resize(${r.c}, ${at})`, r.t, { w: at }));
  if (quot && w != null && x.w !== y.w) { x = wide(x); y = wide(y); } // (both vectors at one width: a quotient has the dividend's, a remainder the divisor's)
  else if (w != null && at > w) {
    if (!sum) { x = wide(x); y = wide(y); }
    else if (x.t !== 'int') x = wide(x); else y = wide(y);
  }
  w = at;
  if (x.neg && (t === 'uns' || !inRange(-x.v, w))) x = negBits(x, w, t);
  if (y.neg && (t === 'uns' || !inRange(-y.v, w))) y = negBits(y, w, t);
  if (o === '*') w = (x.t === 'int' ? y.w : x.w) != null ? (x.t === 'int' || y.t === 'int' ? 2 * (x.t === 'int' ? y.w : x.w) : (x.w ?? 0) + (y.w ?? 0)) : null;
  const p = sum ? P.add : P.mul, c = `${wrap(x, p)} ${o} ${wrap(y, p + 1)}`;
  // (a product compared, shifted or divided: at Verilog's width, not numeric_std's of both operands' bits)
  const n = o === '*' && w != null && k.all && k.w != null ? k.w : w;
  if (n < w) return atom(t === 'sgn' ? `signed(resize(unsigned(${c}), ${n}))` : `resize(${c}, ${n})`, t, { w: n });
  return { c, p, t, w };
}
function compareH(e, a, b) {
  const op = REL[e.o];
  const rel = (x, y) => ({ c: `${wrap(x, P.rel + 1)} ${op} ${wrap(y, P.rel + 1)}`, p: P.rel, t: 'bool' });
  if (a.t === 'bool' || b.t === 'bool') {
    if (op !== '=' && op !== '/=') cannot('an ordering of conditions', e);
    return rel(toBool(a), toBool(b));
  }
  if (bitLike(a) && bitLike(b) && (a.t === 'sl' || b.t === 'sl')) return rel(toSl(a), toSl(b));
  // equal vectors of one width: as they are; else as numbers
  if ((op === '=' || op === '/=') && a.t === 'slv' && (b.t === 'slv' || b.t === 'lit') && a.w != null && a.w === b.w) return rel(a, b.t === 'lit' ? toSlv(b, a.w) : b);
  if ((op === '=' || op === '/=') && b.t === 'slv' && a.t === 'lit' && b.w != null && a.w === b.w) return rel(toSlv(a, b.w), b);
  let x = toNum(a), y = toNum(b);
  // an unsigned with a negative number: compared at the widest's bits, as Verilog does (x > -3 of 8 bits: at 32)
  const widest = (v, n) => { const w = v.w == null ? null : Math.max(v.w, n.litW); return [w === v.w ? v : atom(`resize(${v.c}, ${w})`, v.t, { w }), negBits(n, w, v.t)]; };
  const needs = (v, n) => n.neg && (v.t === 'uns' || (v.t === 'sgn' && n.v != null && !inRange(-n.v)));
  if (needs(x, y)) [x, y] = widest(x, y);
  else if (needs(y, x)) [y, x] = widest(y, x);
  if (x.t === 'sgn' && y.t === 'uns' || x.t === 'uns' && y.t === 'sgn') cannot('a comparison of a signed and an unsigned value', e);
  return rel(x, y);
}
function callH(cx, e) {
  const args = (e.args || []).map(x => exprH(cx, x));
  switch (e.name) {
    // (an aggregate qualified, signed'(0 => a): a conversion of one is not VHDL, #5853)
    case '$signed': { const s = toSlv(args[0], args[0].w); return atom(s.others ? `signed'${s.c}` : numeric('signed', s), 'sgn', { w: s.w }); }
    case '$unsigned': { const s = toSlv(args[0], args[0].w); return atom(s.others ? `unsigned'${s.c}` : numeric('unsigned', s), 'uns', { w: s.w }); }
    case '$time': case '$realtime': return atom('now', 'time');
  }
  const f = cx.func(e.name);
  if (!f) return cannot(`the function ${e.name}`, e);
  return atom(`${cx.name(e.name)}(${args.map((a, i) => toType(a, f.params[i]).c).join(', ')})`, f.ret.t, { w: f.ret.w });
}
export { P as PREC };
