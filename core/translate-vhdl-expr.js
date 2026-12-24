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
// An integer of a known value v (a BigInt) at the context it is in, k: r as it is written, or the bits Verilog has at k's width
// where they are another number, 16'd1 - 16'd2 (ffff, not -1), or one that is no VHDL integer (#9782)
function atWidth(r, v, k) {
  const small = v >= -2147483647n && v <= 2147483647n;
  if (small && (k.w == null || (k.s ? BigInt.asIntN(k.w, v) : BigInt.asUintN(k.w, v)) === v)) return { ...r, v: Number(v) };
  if (k.w == null) return cannot('a constant larger than an integer whose width is not known');
  const bits = BigInt.asUintN(k.w, v).toString(2).padStart(k.w, '0');
  return atom(bitString(bits), 'lit', { bits, w: k.w, s: k.s });
}
// two integers of known values where all their bits count, a quotient's or a comparison's: -1 with an unsigned is ffffffff
const bothAtWidth = (x, y, k) => (x.t === 'int' && y.t === 'int' && x.v != null && y.v != null ? [x, y].map(r => toNum(atWidth(r, BigInt(r.v), k))) : [x, y]);
// the value of an operator on two integers, exact (null: none, or not worth writing)
function valueOf(o, x, y) {
  const a = BigInt(x), b = BigInt(y);
  switch (o) {
    case '+': return a + b;
    case '-': return a - b;
    case '*': return a * b;
    case '/': return b ? a / b : null;
    case '%': return b ? a % b : null;
    case '**': return b >= 0n && b <= 4096n ? a ** b : null;
  }
  return null;
}
/** The value of a constant of the context k as Verilog has it there, a BigInt (null: none known, or with x or z). */
export function valueAt(r, k) {
  if (r.t === 'int' && r.v != null) return k.s ? BigInt.asIntN(k.w, BigInt(r.v)) : BigInt.asUintN(k.w, BigInt(r.v));
  if (r.t !== 'lit' || !/^[01]+$/.test(r.bits)) return null;
  return k.s && r.s ? BigInt.asIntN(r.bits.length, BigInt(`0b${r.bits}`)) : BigInt(`0b${r.bits}`);
}
/** n bits of a value, as a literal of a std_logic_vector. */
export const bitsOf = (v, n) => bitString(BigInt.asUintN(n, v).toString(2).padStart(n, '0'));
const litVal = r => (r.t === 'lit' && /^[01]+$/.test(r.bits) && r.bits.length <= 31 ? parseInt(r.bits, 2) : null);

// ------------------------------------------------------------------ conversions
// A vector's text as an unsigned (signed): converted, unsigned(a & '0'), when it has a type of its own; qualified,
// unsigned'(x & '0'), when it is made of bits and literals only (open), whose type VHDL takes from where it is, and a
// conversion gives none (#9736)
// (raw: a part-select of a signed vector, a slice of a signed, #9886)
const numeric = (T, r) => (r.raw && T === 'signed' ? r.raw : `${T}${r.open ? "'" : ''}(${r.raw ?? r.c})`);
// a slice's text as a std_logic_vector: of a signed vector, converted; raw, the slice itself (a target, a conversion's argument)
const sliceOf = (c, sgn, more) => atom(sgn ? `std_logic_vector(${c})` : c, 'slv', { ...more, raw: sgn ? c : undefined });
/** To a numeric operand: unsigned (signed), or an integer (a literal's value). */
function toNum(r) {
  switch (r.t) {
    case 'uns': case 'sgn': case 'int': return r;
    // (s: a signed expression's value, x | y of signed ones)
    case 'slv': return atom(numeric(r.s ? 'signed' : 'unsigned', r), r.s ? 'sgn' : 'uns', { w: r.w });
    // (s: a signed one in a signed expression, negative with its first bit set)
    case 'lit': { const v = litVal(r); if (v != null && r.s && r.bits[0] === '1') return negated(atom(String(2 ** r.bits.length - v), 'int', { v: 2 ** r.bits.length - v }), r.bits.length); return v != null ? atom(String(v), 'int', { v }) : atom(`${r.s ? 'signed' : 'unsigned'}'(${bitString(r.bits)})`, r.s ? 'sgn' : 'uns', { w: r.bits.length }); }
    case 'sl': return atom(`${r.sb ? 'signed' : 'unsigned'}'(0 => ${r.c})`, r.sb ? 'sgn' : 'uns', { w: 1 });
  }
  return cannot('a condition used as a number');
}
// A name's bits by their weight (#9878): its range's right end the least (end), of the vector itself for a part-select, whose
// elements keep the vector's own numbers: b[7:3]'s low four b(6 downto 3), a [0:7] vector's r(4 to 7)
const endOf = T => ({ asc: !!T?.asc, end: T?.range ? intOf(T.range.right) : 0 });
const bitOf = (r, i) => `${r.of ?? r.c}(${r.asc ? r.end - i : r.end + i})`;
const lowBits = (r, n) => `${r.of ?? r.c}(${r.asc ? r.end - n + 1 : r.end + n - 1} ${r.asc ? 'to' : 'downto'} ${r.end})`;
/** To a std_logic_vector of n bits (n: a number, or null when not known: the value's own width). */
function toSlv(r, n, wc) {
  switch (r.t) {
    case 'slv':
      if (n == null || r.w == null || r.w === n) return r;
      if (r.p === P.atom && r.name && r.end != null && r.w > n) return sliceOf(lowBits(r, n), r.raw, { w: n });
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
  if (VEC[r.t] && r.name && r.end != null) return atom(bitOf(r, 0), 'sl');
  return cannot('a value of more than one bit given to a single bit');
}
/** To a condition. */
function toBool(r) {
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
  if (r.t === 'slv' || r.t === 'lit') return atom(`to_integer(${toNum(r).c})`, 'int', { sig: true });
  if (r.t === 'uns' || r.t === 'sgn') return atom(`to_integer(${r.c})`, 'int', { sig: true });
  return cannot('this value used as an integer');
}
/** A value assigned to (or compared with) something of type T ({ t, w }). */
export function toType(r, T) {
  // (a bit given to a vector whose last element is not 0, y[7:4]: no aggregate, whose 0 it does not have)
  if (r.t === 'sl' && (T.t === 'slv' || T.t === 'sgn') && T.range && (T.asc || intOf(T.range.right) !== 0)) {
    if (T.w == null) return cannot('a bit given to a vector whose width is not known');
    if (T.w === 1) return atom(`${T.t === 'sgn' ? 'signed' : 'std_logic_vector'}'(0 => ${r.c})`, T.t, { w: 1 });
    return { c: `"${'0'.repeat(T.w - 1)}" & ${wrap(r, P.add + 1)}`, p: P.add, t: T.t, w: T.w };
  }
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
// 5.5.1). Kept by node, the operands' first, with a stack of its own: an expression nests as deep as it is long, on any of
// its sides (#3375).
function ownType(cx, e) {
  const seen = cx.ownTypes ??= new WeakMap(), stack = [e];
  if (!e || typeof e !== 'object') return nodeType(cx, e);
  while (stack.length) {
    const x = stack[stack.length - 1], n = stack.length;
    if (!seen.has(x)) for (const y of typedBy(x)) if (y && typeof y === 'object' && !seen.has(y)) stack.push(y);
    if (stack.length > n) continue;
    if (!seen.has(x)) seen.set(x, nodeType(cx, x));
    stack.pop();
  }
  return seen.get(e);
}
// the operands an expression's own type is made of
function typedBy(e) {
  switch (e.op) {
    case 'binary': return [e.a, e.b];
    case 'concat': return e.parts;
    case 'repl': return [e.value];
    case 'unary': return [e.a];
    case 'cond': return [e.then, e.else];
    case 'call': return e.name === '$signed' || e.name === '$unsigned' ? e.args.slice(0, 1) : [];
  }
  return [];
}
// a type's sign in Verilog (s: of a std_logic, a signed reg or wire of one bit, #9951)
export const signedType = T => T?.t === 'sgn' || !!T?.s;
const bothTypes = (a, b) => ({ w: a.w == null || b.w == null ? null : Math.max(a.w, b.w), s: a.s && b.s });
const binaryType = (o, a, b) => (REL[o] || o === '&&' || o === '||' ? { w: 1, s: false } : SHIFT[o] || o === '**' ? a : bothTypes(a, b));
// (its operands' types already kept: ownType)
function nodeType(cx, e) {
  const bits = w => ({ w, s: false });
  switch (e?.op) {
    case 'binary': return binaryType(e.o, ownType(cx, e.a), ownType(cx, e.b));
    case 'int': return { w: 32, s: true };
    case 'lit': return { w: e.sized === false ? Math.max(32, e.bits.length) : e.bits.length, s: !!e.signed };
    case 'ref': { const T = cx.type(e.name); return T?.t === 'int' ? { w: 32, s: true } : { w: T?.w ?? null, s: signedType(T) }; }
    case 'index': { const T = e.base.op === 'ref' ? cx.type(e.base.name) : null; return T?.t === 'array' ? { w: T.elem.w ?? null, s: signedType(T.elem) } : bits(1); }
    case 'slice': { const l = intOf(e.left), r = intOf(e.right); return bits(l != null && r != null ? Math.abs(l - r) + 1 : null); }
    case 'pslice': return bits(intOf(e.width));
    case 'concat': return bits(e.parts.reduce((n, x) => { const w = ownType(cx, x).w; return n == null || w == null ? null : n + w; }, 0));
    case 'repl': { const n = intOf(e.count), w = ownType(cx, e.value).w; return bits(n == null || w == null ? null : n * w); }
    case 'unary': return e.o === '~' || e.o === '-' || e.o === '+' ? ownType(cx, e.a) : bits(1);
    case 'cond': return bothTypes(ownType(cx, e.then), ownType(cx, e.else));
    case 'call': {
      if (e.name === '$signed' || e.name === '$unsigned') return { w: ownType(cx, e.args[0]).w, s: e.name === '$signed' };
      const T = cx.func(e.name)?.ret;
      return T?.t === 'int' ? { w: 32, s: true } : { w: T?.w ?? null, s: signedType(T) };
    }
  }
  return bits(null);
}
// The least and the greatest value of an unsigned expression at no width's limit, [lo, hi] (null: not known): h - 1 of a
// 3-bit h, [-1, 6]
function spanOf(cx, e) {
  // (a chain of operators, nested in its left operands, in a loop)
  const chain = [];
  for (; e?.op === 'binary' && /^[-+*]$/.test(e.o); e = e.a) chain.push(e);
  const v = intOf(e), t = ownType(cx, e);
  let a = v != null ? [v, v] : t.w == null || t.w > 31 || t.s || e.op === 'unary' ? null : [0, 2 ** t.w - 1];
  while (a && chain.length) {
    const x = chain.pop(), b = spanOf(cx, x.b);
    a = !b ? null : x.o === '+' ? [a[0] + b[0], a[1] + b[1]] : x.o === '-' ? [a[0] - b[1], a[1] - b[0]] : a[0] < 0 || b[0] < 0 ? null : [a[0] * b[0], a[1] * b[1]];
  }
  return a;
}
/**
 * A shift's amount or an index, an integer (#9690): Verilog reads it on its own (IEEE 1364-2005 5.4.1), h + 1 at 32 bits, and
 * unsigned; VHDL's sum is h's width: resized to the bits its greatest value has (31, to_integer's most, when it may go
 * below 0). size: an index's vector's or memory's (what is past its end is no element).
 */
function amountH(cx, e, size = Infinity) {
  const t = ownType(cx, e), sum = e?.op === 'binary' || e?.op === 'unary';
  // (a product: its low bits, as many as Verilog gives it, a * 4'd6 four with an a of four; a signed one of fewer bits, its
  // sign's above them, c % 8'sd5)
  const cut = x => (VEC[x.t] && x.w < t.w && (x.t === 'sgn' || x.s) ? atom(`unsigned(resize(${toNum(x).c}, ${Math.min(t.w, 31)}))`, 'uns', { w: Math.min(t.w, 31) }) : VEC[x.t] && t.w != null && x.w > t.w ? atom(`resize(${x.t === 'sgn' ? `unsigned(${x.c})` : toNum({ ...x, s: false }).c}, ${t.w})`, 'uns', { w: t.w }) : x);
  let r = cut(exprH(cx, e));
  if (r.t === 'int' || r.t === 'lit') r = cut(exprH(cx, e, t.w)); // (a constant: at its width, ~5'sd29 - 8'd0 of eight bits)
  // (a shift's amount is unsigned: 3'sd4 is 4, not -4; an index may be below 0, in a vector [3:-2])
  if (size === Infinity && r.s) r = { ...r, s: false };
  if (size === Infinity && r.t === 'int' && r.v < 0) {
    const v = t.w == null ? null : BigInt.asUintN(t.w, BigInt(r.v));
    return v != null && v <= 2147483647n ? atom(String(v), 'int', { v: Number(v) }) : cannot('a shift by a negative number', e);
  }
  if (r.t === 'int' || r.t === 'lit' || !sum && r.t !== 'sgn') return toInt(r);
  if (!sum) return toInt(atom(`unsigned(${r.c})`, 'uns', { w: r.w }));
  if (t.w == null || r.w != null && size <= 2 ** r.w) return toInt(r);
  const span = spanOf(cx, e), below = !span || span[0] < 0;
  const w = below ? t.w : Math.min(t.w, Math.max(1, Math.ceil(Math.log2(span[1] + 1))));
  let x = cut(toNum(exprH(cx, e, w)));
  if (x.t === 'int') return x;
  if (x.t === 'sgn') x = atom(`unsigned(${x.c})`, 'uns', { w: x.w });
  return toInt(below && x.w > 31 ? atom(`resize(${x.c}, 31)`, 'uns', { w: 31 }) : x);
}
// The context an operand is read in, { w, s, all }: the width and the sign of the whole expression it is in, and whether all
// its bits count (under >>, / and %, which bring the high ones down; compared, joined, where no width is wanted)
const contextOf = (t, want) => ({ w: t.w == null ? null : Math.max(t.w, want ?? 0), s: t.s, all: want == null });
// a value of the context's sign: a signed operand of an unsigned expression is unsigned, a vector of a signed one signed
// (sb: a signed signal of one bit, its sign what a wider signed expression has above it, #9951)
const inContext = (r, k) => (r.sb ? (k.s && k.w > 1 ? toNum(r) : { ...r, sb: k.s }) : r.t === 'sgn' && !k.s ? atom(`unsigned(${r.c})`, 'uns', { w: r.w }) : r.t === 'slv' && k.s ? { ...r, s: true } : r);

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
/** An expression Verilog reads on its own (a condition, a part of a concatenation, an argument of $signed), at its own width. */
function selfH(cx, e) { const k = contextOf(ownType(cx, e), null); return exprH(cx, e, k.w, k); }
// a part of a concatenation or a replicated value: resized where its VHDL has another width, a % 6'd9 the 4 bits of a (#9924)
function partH(cx, e) {
  const r = selfH(cx, e), w = ownType(cx, e).w;
  // (a constant: its bits, 1'd1 % 3'd4 three of them)
  if (r.t === 'int' && r.v != null && w != null) { const bits = BigInt.asUintN(w, BigInt(r.v)).toString(2).padStart(w, '0'); return atom(bitString(bits), 'lit', { bits, w }); }
  if (w == null || r.t === 'int' || r.t === 'bool' || (r.t === 'sl' ? 1 : r.w) === w || (r.t !== 'sl' && r.w == null)) return r;
  return toSlv(r.t === 'sl' ? toNum(r) : r, w);
}
/** A condition. */
export const condH = (cx, e) => toBool(selfH(cx, e));
function primaryH(cx, e, want, k) {
  switch (e?.op) {
    case 'int': return String(e.value).startsWith('-') ? negated(atom(e.value.slice(1), 'int', { v: -Number(e.value) }), 32) : atom(e.value, 'int', { v: Number(e.value) });
    case 'real': return atom(String(e.value).includes('.') ? String(e.value) : `${e.value}.0`, 'real');
    case 'str': return atom(`"${String(e.value).replace(/"/g, '""')}"`, 'str');
    // (a signed one with its sign bit set, in a wider signed expression: its negative number, 8'shff -1, #9690)
    case 'lit': if (e.signed && k.s && k.w > e.bits.length && /^1[01]*$/.test(e.bits) && e.bits.length <= 31) return negated(atom(String(2 ** e.bits.length - parseInt(e.bits, 2)), 'int', { v: 2 ** e.bits.length - parseInt(e.bits, 2) }), e.bits.length);
      return e.sized === false && /^[01]+$/.test(e.bits) && e.bits.length <= 31 ? atom(String(parseInt(e.bits, 2)), 'int', { v: parseInt(e.bits, 2) }) : atom(bitString(e.bits), 'lit', { bits: e.bits, w: e.bits.length, s: !!e.signed && k.s });
    case 'ref': {
      const T = cx.type(e.name);
      if (!T) return cannot(`the name '${e.name}' (not declared in this module)`, e);
      return atom(cx.name(e.name), T.t, { w: T.w, wc: T.wc, name: true, ...endOf(T), v: T.v, sb: T.t === 'sl' && T.s });
    }
    case 'index': return indexH(cx, e);
    case 'slice': case 'pslice': return sliceH(cx, e);
    case 'concat': {
      const parts = e.parts.map(x => partH(cx, x)).map(r => (r.t === 'sl' || r.t === 'lit' && r.bits.length === 1 ? toSl(r) : toSlv(r, r.w)));
      const w = parts.reduce((a, r) => (a == null || (r.t !== 'sl' && r.w == null) ? null : a + (r.t === 'sl' ? 1 : r.w)), 0);
      // (unsigned, whatever its part, #9949)
      return parts.length === 1 ? { ...parts[0], s: false, sb: false } : { c: parts.map(r => wrap(r, P.add + 1)).join(' & '), p: P.add, t: 'slv', w, concat: true, open: parts.every(r => r.t === 'sl' || r.open) };
    }
    case 'repl': return replH(cx, e);
    case 'unary': return unaryH(cx, e, want, k);
    case 'call': return callH(cx, e);
    // (in a concurrent statement: an intermediate signal of its own, cx.hoist)
    case 'cond': return cx.hoist ? cx.hoist(e, k) : cannot('a conditional expression (?:) inside another expression', e);
  }
  return cannot(`an expression of kind '${e?.op}'`, e);
}
function indexH(cx, e) {
  const b = exprH(cx, e.base);
  const T = e.base.op === 'ref' ? cx.type(e.base.name) : null;
  const i = amountH(cx, e.index, T?.size ?? (T?.w != null ? T.w + (T.lsb ?? 0) : Number.MAX_VALUE));
  if (T?.t === 'array') return atom(`${b.c}(${i.c})`, T.elem.t, { w: T.elem.w, name: true, ...endOf(T.elem), sb: T.elem.t === 'sl' && T.elem.s });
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
  return sliceOf(`${b.c}(${toInt(l).c} ${asc ? 'to' : 'downto'} ${toInt(r).c})`, b.t === 'sgn', { w: n, name: true, asc: !!asc, end: intOf(e.right), of: b.c });
}
function replH(cx, e) {
  const n = intOf(e.count);
  const v = partH(cx, e.value);
  if (n == null) return cannot('a replication of a count that is not constant', e);
  if (bitLike(v)) return atom(`std_logic_vector'(${n - 1} downto 0 => ${toSl(v).c})`, 'slv', { w: n });
  const s = toSlv(v, v.w);
  if (n > 8) return cannot('a replication of a vector more than 8 times', e);
  return { c: Array(n).fill(wrap(s, P.add + 1)).join(' & '), p: P.add, t: 'slv', w: s.w == null ? null : s.w * n, concat: true, open: s.open };
}
function unaryH(cx, e, want, k) {
  const same = e.o === '~' || e.o === '-' || e.o === '+';
  let a = same ? exprH(cx, e.a, want, k) : selfH(cx, e.a);
  // (~ and - set the bits above their operand: at the width it goes to)
  if ((e.o === '~' || e.o === '-') && a.t === 'sl' && want > 1) a = atom(`resize(${toNum(a).c}, ${want})`, 'uns', { w: want });
  if ((e.o === '~' || e.o === '-') && a.w != null && want > a.w && VEC[a.t] && !(a.t === 'sgn' && e.o === '~')) a = atom(`resize(${toNum(a).c}, ${want})`, toNum(a).t, { w: want });
  // (a reduction of a single bit: the bit, or its negation, #10033)
  if (a.t === 'sl' && /^~?[&|^]$|^\^~$/.test(e.o)) {
    const not = e.o.length > 1, bit = { ...a, sb: false }, r = /\^/.test(e.o) ? bit : toBool(bit);
    return not ? { c: `not ${wrap(r, P.misc + 1)}`, p: P.misc, t: r.t } : r;
  }
  switch (e.o) {
    case '!': return { c: `not ${wrap(toBool(a), P.misc + 1)}`, p: P.misc, t: 'bool' };
    case '~':
      // (its bits above the lowest are set, as ~^'s: #10254)
      if (a.t === 'bool' && want > 1) return cannot('~ of a condition in an expression of more than one bit', e);
      if (a.t === 'bool') return { c: `not ${wrap(a, P.misc + 1)}`, p: P.misc, t: 'bool' };
      if (a.t === 'lit' && want > a.w) { const bits = k.s ? a.bits.padStart(want, a.bits[0]) : fit(a.bits, want); a = { ...a, bits, w: want }; }
      if (a.t === 'lit') return atom(bitString(a.bits.replace(/[01]/g, b => (b === '1' ? '0' : '1'))), 'lit', { bits: a.bits.replace(/[01]/g, b => (b === '1' ? '0' : '1')), w: a.w, s: a.s });
      if (a.t === 'int') return cannot('~ of an integer', e);
      return { c: `not ${wrap(a, P.misc + 1)}`, p: P.misc, t: a.t, w: a.w, open: a.open, sb: a.sb };
    case '-': { if (a.t === 'lit' && litVal(a) == null && want > a.w) { const bits = k.s ? a.bits.padStart(want, a.bits[0]) : fit(a.bits, want); a = { ...a, bits, w: want }; }
      const n = toNum(a);
      // (minus a negative constant, -(4'sb1000 <<< 5): a positive one, at its width)
      if (n.t === 'int' && n.v < 0) return atWidth({ c: `-${wrap(n, P.sign + 1)}`, p: P.add, t: 'int' }, -BigInt(n.v), k);
      return n.t === 'int' ? negated(n, a.t === 'lit' ? a.w : 32) : { c: `0 - ${wrap(n, P.add + 1)}`, p: P.add, t: n.t, w: n.w };
    }
    case '+': return a;
    case '|': case '~|': { const n = toNum(a); return { c: `${wrap(n, P.rel + 1)} ${e.o === '|' ? '/=' : '='} 0`, p: P.rel, t: 'bool' }; }
    case '&': case '~&': {
      if (!a.name) cannot(`the reduction ${e.o} of an expression`, e);
      const v = a.raw ?? a.c;
      return { c: `${v} ${e.o === '&' ? '=' : '/='} (${v}'range => '1')`, p: P.rel, t: 'bool' };
    }
    case '^': case '~^': case '^~': {
      if (!a.name || a.w == null || a.end == null || a.w > 16) cannot(`the reduction ${e.o} of this vector`, e);
      const x = { c: Array.from({ length: a.w }, (_, i) => bitOf(a, i)).join(' xor '), p: P.logic, t: 'sl' };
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
  if (o === '&&' || o === '||') { const c = contextOf(ownType(cx, a), null); return [c.w, c]; }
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
    const b = condH(cx, e.b);
    const v = o === '&&' ? 'and' : 'or';
    return { c: `${logicOperand(a, v)} ${v} ${logicOperand(b, v)}`, p: P.logic, t: 'bool', op: v };
  }
  const b = SHIFT[o] ? amountH(cx, e.b) : o === '**' ? exprH(cx, e.b) : exprH(cx, e.b, ...operandsIn(cx, e, want, k));
  if (REL[o]) return compareH(e, a, b, operandsIn(cx, e, want, k)[1]);
  if (LOGIC[o] || o === '~&' || o === '~|') return logicH(e, a, b, want, k);
  if (o === '+' || o === '-' || o === '*' || o === '/' || o === '%' || o === '**') return arithH(e, a, b, want, k);
  if (SHIFT[o]) {
    const left = o === '<<' || o === '<<<';
    // (a literal shifted: an unsigned of its width; an integer: a product or a quotient of a power of 2)
    let n = a.t === 'lit' ? atom(`${k.s ? 'signed' : 'unsigned'}'(${bitString(a.bits)})`, k.s ? 'sgn' : 'uns', { w: a.w }) : toNum(a), by = b;
    // (a number shifted by a signal, a negative one to the right: a vector of its context's width, #9690)
    if (n.t === 'int' && n.v != null && by.t === 'int' && (by.sig || n.v < 0 && !left) && k.w != null) {
      const at = left && !k.all && want > 1 && Math.abs(n.v) < 2 ** (want - 1) ? want : k.w;
      n = n.v < 0 ? negBits(n, at, k.s ? 'sgn' : 'uns') : atom(`${k.s ? 'to_signed' : 'to_unsigned'}(${n.c}, ${at})`, k.s ? 'sgn' : 'uns', { w: at });
    }
    if (n.t === 'int') {
      const v = n.v != null && by.v != null ? (left ? BigInt(n.v) << BigInt(by.v) : BigInt(n.v) >> BigInt(by.v)) : null;
      if (by.v > 30) return v != null ? atWidth(atom(String(v), 'int'), v, k) : cannot('a shift of an integer by more than 30 bits', e);
      const r = { c: `${wrap(n, P.mul)} ${left ? '*' : '/'} ${by.v != null ? 2 ** by.v : `2 ** ${wrap(by, P.misc + 1)}`}`, p: P.mul, t: 'int' };
      return v != null ? atWidth(r, v, k) : r;
    }
    const logical = o === '>>' && n.t === 'sgn';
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
    // (a vector's low bit with a condition's one: the others are 0 with and only)
    const bit = r => { if (r.t === 'bool' || bitLike(r) || r.w === 1) return r; return o === 'and' && r.name ? toSl(r) : cannot('a condition and a vector in a bitwise operation', e); };
    a = bit(a); b = bit(b);
    // (~^ of two bits in a wider expression: ones above them)
    if (o === 'xnor' && k.w > 1) return cannot('~^ of a condition in an expression of more than one bit', e);
    if (o === 'xnor') return { c: `${wrap(toBool(a), P.rel + 1)} = ${wrap(toBool(b), P.rel + 1)}`, p: P.rel, t: 'bool' };
    const x = toBool(a), y = toBool(b);
    return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'bool', op: o };
  }
  // (two numbers in a signed expression of more than a bit, c + (1 & 1): their value's bits, signed, #10025)
  if (k.s && k.w > 1 && LOGIC[e.o] && o !== 'xnor') {
    const [x, y] = [a, b].map(r => (r.t !== 'sl' && (bitLike(r) || r.t === 'lit' && /^0[01]$/.test(r.bits)) ? toNum(r).v ?? null : null));
    if (x != null && y != null) { const bits = `0${o === 'and' ? x & y : o === 'or' ? x | y : x ^ y}`; return atom(bitString(bits), 'lit', { bits, w: 2, s: true }); }
  }
  // (~^ sets the bits above its operands, as ~: at the width it goes to, #9690)
  const upTo = o === 'xnor' ? Math.max(want ?? 0, k.w ?? 0) : 0;
  if (bitLike(a) && bitLike(b) && upTo < 2) { const x = toSl(a), y = toSl(b); return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'sl', op: o, sb: k.s && k.w === 1 }; } // (1 & 1: 32 bits, not -1)
  let n = Math.max(a.w ?? 0, b.w ?? 0, upTo) || null;
  // (a negative number has ones above the vector, one larger than the vector has bits there: at the width it goes to)
  const over = r => r.neg || r.v < 0 || big(toNum(r), n, k.s ? 'sgn' : 'uns');
  if (n != null && ((a.t === 'int' && over(a)) || (b.t === 'int' && over(b)))) n = Math.max(n, want ?? k.w ?? 32);
  if (n > 1) { if (a.t === 'sl') a = toNum(a); if (b.t === 'sl') b = toNum(b); }
  // (0: its bits, an aggregate has no width in an operation)
  const slv = r => (r.t === 'int' && r.v === 0 && n != null ? atom(bitString('0'.repeat(n)), 'slv', { w: n, open: true }) : toSlv(r.t === 'uns' || r.t === 'sgn' ? toSlv(r, n) : r, n));
  const x = slv(a), y = slv(b);
  if (x.others || y.others) return cannot('a bitwise operation with a constant whose width is not known', e);
  return { c: `${logicOperand(x, o)} ${o} ${logicOperand(y, o)}`, p: P.logic, t: 'slv', w: n, op: o, open: x.open && y.open };
}
// an integer that does not fit a vector of w bits (numeric_std cuts it), or may not: a parameter's, not known (#9779)
const big = (r, w, t) => r.t === 'int' && !(r.v < 2 ** (t === 'sgn' ? w - 1 : w) && r.v >= -(2 ** (w - 1)));
// a quotient at the width of its context: its integer larger than the vector, a negative one, the most negative number by -1
const quotWide = (x, y, t, w, o) => !!(x.neg || y.neg) || big(x, w, t) || big(y, w, t) || (t === 'sgn' && o === '/' && !(y.t === 'int' && y.v > 0));
function arithH(e, a, b, want, k) {
  let x = toNum(a), y = toNum(b), o = e.o;
  // (x in Verilog, which no number is in VHDL: #10008)
  if ((o === '/' || o === '%') && (y.t === 'int' && y.v === 0 || b.t === 'lit' && /^0+$/.test(b.bits))) return cannot('a division by a constant 0', e);
  if (o === '/' || o === '%') [x, y] = bothAtWidth(x, y, k);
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
    const v = x.v != null && y.v != null ? valueOf(sum ? o : e.o, x.v, y.v) : null;
    const p = o === '**' ? P.misc : sum ? P.add : P.mul;
    const r = { c: `${wrap(x, p)} ${o} ${wrap(y, p + 1)}`, p, t: 'int' };
    return v != null ? atWidth(r, v, k) : r;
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
function compareH(e, a, b, k) {
  const op = REL[e.o];
  const rel = (x, y) => ({ c: `${wrap(x, P.rel + 1)} ${op} ${wrap(y, P.rel + 1)}`, p: P.rel, t: 'bool' });
  if (a.t === 'bool' || b.t === 'bool') {
    if (op !== '=' && op !== '/=') cannot('an ordering of conditions', e);
    if ([a, b].some(r => r.t !== 'bool' && !bitLike(r) && r.w !== 1)) cannot('a condition compared with a vector', e);
    return rel(toBool(a), toBool(b));
  }
  // (signed ones ordered the other way: 1 is -1, below 0)
  if (bitLike(a) && bitLike(b) && (a.t === 'sl' || b.t === 'sl')) return k.s && k.w === 1 ? rel(toSl(b), toSl(a)) : rel(toSl(a), toSl(b));
  // equal vectors of one width: as they are; else as numbers
  if ((op === '=' || op === '/=') && a.t === 'slv' && (b.t === 'slv' || b.t === 'lit') && a.w != null && a.w === b.w) return rel(a, b.t === 'lit' ? toSlv(b, a.w) : b);
  if ((op === '=' || op === '/=') && b.t === 'slv' && a.t === 'lit' && b.w != null && a.w === b.w) return rel(toSlv(a, b.w), b);
  let [x, y] = bothAtWidth(toNum(a), toNum(b), k);
  // an unsigned with a negative number: compared at the comparison's width, as Verilog does (x > -3 of 8 bits: at 32; #10034)
  const widest = (v, n) => { const w = v.w == null ? null : Math.max(v.w, n.litW ?? 0, k.w ?? 0); return [w === v.w ? v : atom(`resize(${v.c}, ${w})`, v.t, { w }), negBits(n, w, v.t)]; };
  const needs = (v, n) => n.neg && (v.t === 'uns' || (v.t === 'sgn' && n.v != null && !inRange(-n.v)));
  if (needs(x, y)) [x, y] = widest(x, y);
  else if (needs(y, x)) [y, x] = widest(y, x);
  if (x.t === 'sgn' && y.t === 'uns' || x.t === 'uns' && y.t === 'sgn') cannot('a comparison of a signed and an unsigned value', e);
  return rel(x, y);
}
function callH(cx, e) {
  // ($signed and $unsigned: their argument's own width, a number's 32 bits)
  const own = () => { const r = selfH(cx, e.args[0]), w = ownType(cx, e.args[0]).w; if (r.t === 'bool') cannot('a condition used as a vector');
    // (a bit whose expression is wider, 1 | e of 32: resized, an aggregate with others has no length there, #9871)
    if (r.t === 'sl' && w !== 1) return w == null ? cannot('a bit used as a vector whose width is not known') : atom(`resize(${toNum(r).c}, ${w})`, 'uns', { w });
    const s = toSlv(r, w ?? r.w);
    return r.t === 'int' && r.v === 0 && w != null ? atom(`(${bitString('0'.repeat(w))})`, 'slv', { w, others: true }) : s; };
  switch (e.name) {
    // (an aggregate qualified, signed'(0 => a): a conversion of one is not VHDL, #5853)
    case '$signed': { const s = own(); return atom(s.others ? `signed'${s.c}` : numeric('signed', s), 'sgn', { w: s.w }); }
    case '$unsigned': { const s = own(); return atom(s.others ? `unsigned'${s.c}` : s.t === 'uns' ? s.c : numeric('unsigned', s), 'uns', { w: s.w }); }
    case '$time': case '$realtime': return atom('now', 'time');
  }
  const f = cx.func(e.name);
  if (!f) return cannot(`the function ${e.name}`, e);
  // (each argument given to its parameter, as an assignment)
  const args = (e.args || []).map((x, i) => toType(exprH(cx, x, f.params[i]?.w ?? null), f.params[i]).c);
  return atom(`${cx.name(e.name)}(${args.join(', ')})`, f.ret.t, { w: f.ret.w, sb: f.ret.t === 'sl' && f.ret.s });
}
export { P as PREC, bitOf, bitString, compareH, contextOf, ownType, toBool, toNum, toSlv, wrap };
