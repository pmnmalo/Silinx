// 4-state logic values on top of BigInt.
// A value is { w, v, x, s }: width in bits, value bits, unknown mask (1 = X/Z), signed flag.
// Bits set in x are unknown; the corresponding bit in v is 1 for Z, 0 for X (only used for display).
// A VHDL std_logic value may also carry h, the mask of its weak bits (#3926): L (v 0, x 0), H (v 1, x 0) and W
// (v 0, x 1). Only a literal, a copy and std_logic's resolution keep it: an operator's result is strong (mk drops h),
// as IEEE 1164's operators give '0' / '1' for 'L' / 'H'.
// And d, the mask of its '-' bits (#9708): an X to all that reads it (v 0, x 1), a wildcard to ?=, ?/= and std_match. A
// literal, a copy, a slice, a concatenation and an aggregate keep it.

export const mask = w => (w <= 0 ? 0n : (1n << BigInt(w)) - 1n);

export function mk(w, v = 0n, x = 0n, s = false) {
  const m = mask(w);
  return { w, v: v & m, x: x & m, s };
}

/** The start value of w bits of VHDL's type bit that the source gives none: '0', the type's first value, in the simulation; u, the
 *  mask of the bits not written, is for the synthesis alone, which gives a register none (synthStart), as XST does (#10775). */
export const unwritten = (w, s = false, u = mask(w)) => ({ ...mk(w, 0n, 0n, s), u });
/** A start value as the source writes it: no longer marked. */
export const written = v => (Array.isArray(v) ? v.map(written) : v?.u ? weak(mk(v.w, v.v, v.x, v.s), v.h ?? 0n, v.d) : v);
/** A start value as the synthesis takes it: the bits that the source does not write unknown. */
export const synthStart = v => (Array.isArray(v) ? v.map(synthStart) : v?.u ? mk(v.w, v.v & ~v.u, v.x | v.u, v.s) : v);

export const allX = (w, s = false) => mk(w, 0n, mask(w), s);
export const allZ = (w, s = false) => mk(w, mask(w), mask(w), s);
// a value written to a 2-state variable (SystemVerilog's bit, int…, IEEE 1800-2017 6.3.2, #8805): its x and z bits 0;
// an array's elements each
// a packed struct's or union's 2-state mark: a 2-state type's when all its members (fields: { t }) are (IEEE 1800-2017 7.2.1)
export const twoOf = fields => (fields.length && fields.every(f => f.t.two) ? { two: true } : {});
// the unknown bits of a vector's start value (IEEE 1800-2017 6.8, 7.2, #10529): a 2-state type's none, a 4-state one's all; an
// unpacked struct's (loose) each member's own; deep: a packed struct's too, whose 2-state members read 0 (7.2.1)
// (a union's bits: x where one of its members is)
export function startX(t, deep) {
  if (t.two) return 0n;
  if (t.members && (t.loose || deep)) return t.members.reduce((x, m) => x | startX(m.t, deep) << BigInt(m.lo), 0n);
  return mask(t.w);
}
export const twoState = a => (Array.isArray(a) ? a.map(twoState) : typeof a?.v === 'bigint' && a.x && a.real === undefined ? mk(a.w, a.v & ~a.x, 0n, a.s) : a);
// a with the weak bits h and the '-' bits d (none: a itself, strong)
export function weak(a, h, d = 0n) {
  h &= mask(a.w) & ~(a.x & a.v);   // (a Z has no strength)
  d &= mask(a.w) & a.x & ~a.v & ~h;
  if (!h && !d) return a.h || a.d ? mk(a.w, a.v, a.x, a.s) : a;
  const r = { w: a.w, v: a.v, x: a.x, s: a.s };
  if (h) r.h = h;
  if (d) r.d = d;
  return r;
}
const marked = a => !!(a.h || a.d);
export const zero = (w = 1) => mk(w, 0n);
export const ONE = mk(1, 1n);
export const ZERO = mk(1, 0n);
export const X1 = mk(1, 0n, 1n);

export function fromInt(n, w = 32, s = true) {
  return mk(w, BigInt.asUintN(w, BigInt(n)), 0n, s);
}

export function fromBool(b) { return b ? ONE : ZERO; }

// bits: string MSB first of 0 1 x z (case-insensitive)
export function fromBits(bits, s = false) {
  let v = 0n, x = 0n;
  if (bits.length > 64) {
    // (a long one: each plane written as a binary numeral and read at once, #3555: a bit at a time took a time of the
    // square of the width)
    const vb = new Uint8Array(bits.length), xb = new Uint8Array(bits.length);
    let n = 0;
    for (let i = 0; i < bits.length; i++) {
      const c = bits.charCodeAt(i);
      // (a character, not a UTF-16 unit, one bit: the second unit of a pair skipped)
      if (c >= 0xDC00 && c <= 0xDFFF && i && (bits.charCodeAt(i - 1) & 0xFC00) === 0xD800) continue;
      const z = c === 122 || c === 90 || c === 63;   // z Z ?
      vb[n] = c === 49 || z ? 49 : 48; xb[n] = c === 120 || c === 88 || z ? 49 : 48; n++;
    }
    const read = b => BigInt('0b' + new TextDecoder('latin1').decode(b.subarray(0, n)));
    return mk(bits.length, read(vb), read(xb), s);
  }
  for (const c of bits) {
    v <<= 1n; x <<= 1n;
    if (c === '1') v |= 1n;
    else if (c === 'x' || c === 'X') x |= 1n;
    else if (c === 'z' || c === 'Z' || c === '?') { x |= 1n; v |= 1n; }
  }
  return mk(Math.max(bits.length, 1), v, x, s);
}

export const msb = a => (a.v >> BigInt(a.w - 1)) & 1n;

// Signed or unsigned integer interpretation (assumes no X).
export function toBig(a) {
  return a.s ? BigInt.asIntN(a.w, a.v) : a.v;
}
export function toNum(a) { return Number(toBig(a)); }

export function resize(a, w, s = a.s) {
  if (w === a.w) return a.s === s ? a : { ...a, s };
  if (w < a.w) return marked(a) ? weak(mk(w, a.v, a.x, s), a.h || 0n, a.d) : mk(w, a.v, a.x, s);
  let v = a.v, x = a.x;
  if (a.s && a.w > 0) {
    const ext = mask(w) ^ mask(a.w);
    if ((a.x >> BigInt(a.w - 1)) & 1n) x |= ext;
    if (msb(a)) v |= ext;   // (a z's too: x and v both, IEEE 1800-2017 11.8.4, #11136)
  }
  if (!marked(a)) return { w, v, x, s };
  const of = m => (a.s && ((m || 0n) >> BigInt(a.w - 1)) & 1n ? m | (mask(w) ^ mask(a.w)) : m || 0n);   // (a sign bit's strength in its copies, as numeric_std's resize)
  return weak({ w, v, x, s }, of(a.h), of(a.d));
}

export const withSign = (a, s) => (a.s === s ? a : { ...a, s });

// Truthiness: 1 if any known 1 bit, X if only unknowns, else 0. A real's: its own value, not its rounded bits (0.3, inf, #11141).
export function truth(a) {
  if (a.real !== undefined) return a.real === 0 ? 0 : 1;
  if (a.v & ~a.x) return 1;
  if (a.cls) return 1;   // (a class handle to an object, #8804; null's false)
  return a.x ? -1 : 0;
}
export const isTrue = a => truth(a) === 1;

const xres = (w, s) => allX(w, s);

function arith(a, b, w, s, f) {
  if (a.x || b.x) return xres(w, s);
  const A = resize(a, w, s), B = resize(b, w, s);
  return mk(w, BigInt.asUintN(w, f(toBig(A), toBig(B))), 0n, s);
}

export const add = (a, b, w, s) => arith(a, b, w, s, (x, y) => x + y);
export const sub = (a, b, w, s) => arith(a, b, w, s, (x, y) => x - y);
export const mul = (a, b, w, s) => arith(a, b, w, s, (x, y) => x * y);
export function div(a, b, w, s) {
  if (a.x || b.x || (resize(b, w, s).v === 0n)) return xres(w, s);
  return arith(a, b, w, s, (x, y) => x / y);
}
export function rem(a, b, w, s) { // Verilog % and VHDL rem: sign of dividend
  if (a.x || b.x || (resize(b, w, s).v === 0n)) return xres(w, s);
  return arith(a, b, w, s, (x, y) => x % y);
}
export function mod(a, b, w, s) { // VHDL mod: sign of divisor
  if (a.x || b.x || (resize(b, w, s).v === 0n)) return xres(w, s);
  return arith(a, b, w, s, (x, y) => { const r = x % y; return r !== 0n && (r < 0n) !== (y < 0n) ? r + y : r; });
}
export function pow(a, b, w, s) {
  if (a.x || b.x) return xres(w, s);
  const e = toBig(b);
  if (e < 0n) {   // Verilog: 1 ** -n = 1, (-1) ** -n = +-1, 0 ** -n = x, other bases give 0
    const base = toBig(resize(a, w, s));
    if (base === 0n) return xres(w, s);
    if (base === 1n) return mk(w, 1n, 0n, s);
    if (base === -1n && s) return mk(w, BigInt.asUintN(w, e % 2n === 0n ? 1n : -1n), 0n, s);
    return mk(w, 0n, 0n, s);
  }
  // (by squaring, each product kept to the result's width: 2**(2**30) is a number of 2**30 bits, #11414)
  let r = 1n, b2 = BigInt.asUintN(w, toBig(resize(a, w, s)));
  for (let k = e; k > 0n && r !== 0n; k >>= 1n) { if (k & 1n) r = BigInt.asUintN(w, r * b2); if (k > 1n) b2 = BigInt.asUintN(w, b2 * b2); }
  return mk(w, BigInt.asUintN(w, r), 0n, s);
}
export function neg(a, w, s) { return sub(mk(w, 0n, 0n, s), a, w, s); }

// Bitwise ops with exact 4-state semantics.
export function and(a, b, w, s) {
  a = resize(a, w, s); b = resize(b, w, s);
  const a0 = ~a.v & ~a.x, b0 = ~b.v & ~b.x; // known zeros
  const zeros = a0 | b0;
  const x = (a.x | b.x) & ~zeros;
  return mk(w, a.v & b.v & ~x, x, s);
}
export function or(a, b, w, s) {
  a = resize(a, w, s); b = resize(b, w, s);
  const ones = (a.v & ~a.x) | (b.v & ~b.x);
  const x = (a.x | b.x) & ~ones;
  return mk(w, ones, x, s);
}
export function xor(a, b, w, s) {
  a = resize(a, w, s); b = resize(b, w, s);
  const x = a.x | b.x;
  return mk(w, (a.v ^ b.v) & ~x, x, s);
}
export function not(a, w = a.w, s = a.s) {
  a = resize(a, w, s);
  return mk(w, ~a.v & ~a.x, a.x, s);
}

export function reduce(op, a) {
  let r;
  if (op === '&' || op === '~&') r = a.x === 0n ? (a.v === mask(a.w) ? 1 : 0) : ((~a.v & ~a.x & mask(a.w)) ? 0 : -1);
  else if (op === '|' || op === '~|') r = (a.v & ~a.x) ? 1 : (a.x ? -1 : 0);
  else {
    if (a.x) r = -1;
    else { let v = a.v, p = 0n; while (v) { p ^= v & 1n; v >>= 1n; } r = Number(p); }
  }
  if (op[0] === '~' && r >= 0) r = 1 - r;
  return r < 0 ? X1 : fromBool(r);
}

export function shl(a, n, w) {
  if (n.x) return xres(w, a.s);
  const k = toBig(withSign(n, false));
  a = resize(a, w);
  if (k >= BigInt(w)) return mk(w, 0n, 0n, a.s);
  return mk(w, a.v << k, a.x << k, a.s);
}
export function shr(a, n, w, arithmetic = false) {
  if (n.x) return xres(w, a.s);
  const k = toBig(withSign(n, false));
  a = resize(a, w);
  if (!arithmetic || !a.s) {
    if (k >= BigInt(w)) return mk(w, 0n, 0n, a.s);
    return mk(w, a.v >> k, a.x >> k, a.s);
  }
  const kk = k >= BigInt(w) ? BigInt(w) : k;
  const sv = BigInt.asIntN(w, a.v) >> kk, sx = BigInt.asIntN(w, a.x) >> kk;
  return mk(w, BigInt.asUintN(w, sv), BigInt.asUintN(w, sx), a.s);
}
// a shifted or rotated by f with its L, H, W and - kept as they are (VHDL's, #11149, #11178)
export function moved(a, n, f) {
  const r = f(a, n, a.w), plane = p => (n.x ? 0n : f(mk(a.w, p || 0n, 0n, a.s), n, a.w).v);
  return a.h || a.d ? weak(r, plane(a.h), plane(a.d)) : r;
}
export function rotl(a, n) {
  if (n.x) return xres(a.w, a.s);
  const k = BigInt(Number(toBig(withSign(n, false))) % a.w), W = BigInt(a.w);
  return mk(a.w, (a.v << k) | (a.v >> (W - k)), (a.x << k) | (a.x >> (W - k)), a.s);
}
export function rotr(a, n) {
  if (n.x) return xres(a.w, a.s);
  const k = Number(toBig(withSign(n, false))) % a.w;
  return rotl(a, fromInt(a.w - k));
}

// Comparisons -> 1-bit
export function cmp(o, a, b) {
  const w = Math.max(a.w, b.w), s = a.s && b.s;
  if (o === '===' || o === '!==') {
    const A = resize(a, w, s), B = resize(b, w, s);
    const eq = A.v === B.v && A.x === B.x;
    return fromBool(o === '===' ? eq : !eq);
  }
  const A = resize(a, w, s), B = resize(b, w, s);
  if (o === '==' || o === '!=') {
    // known mismatch -> definite answer even with X elsewhere
    const known = ~(A.x | B.x) & mask(w);
    if ((A.v ^ B.v) & known) return fromBool(o === '!=');
    if (A.x || B.x) return X1;
    return fromBool((A.v === B.v) === (o === '=='));
  }
  if (A.x || B.x) return X1;
  const x = s ? toBig(A) : A.v, y = s ? toBig(B) : B.v;
  switch (o) {
    case '<': return fromBool(x < y);
    case '<=': return fromBool(x <= y);
    case '>': return fromBool(x > y);
    case '>=': return fromBool(x >= y);
  }
  throw new Error('bad cmp ' + o);
}

// VHDL-2008's ?= of two std_logic values (IEEE 1076-2008 9.2.3, #9708): a '-' of either matches anything; a bit that
// differs makes it 0, else an X, a Z, a W or a U makes it X
export function matchEq(A, B) {
  const care = mask(Math.max(A.w, B.w)) & ~((A.d || 0n) | (B.d || 0n)), x = (A.x | B.x) & care;
  return (A.v ^ B.v) & care & ~x ? ZERO : x ? X1 : ONE;
}

// casez / casex matching
export function caseMatch(a, b, variant) {
  const w = Math.max(a.w, b.w);
  const A = resize(a, w, false), B = resize(b, w, false);
  if (variant === 'case') return A.v === B.v && A.x === B.x && (A.d || 0n) === (B.d || 0n);
  let dont;
  if (variant === 'casez') dont = (A.x & A.v) | (B.x & B.v); // z bits
  else dont = A.x | B.x;
  const care = mask(w) & ~dont;
  return ((A.v ^ B.v) & care) === 0n && ((A.x ^ B.x) & care) === 0n;
}

export function concat(parts) {
  let w = 0, v = 0n, x = 0n;
  for (const p of parts) {
    const k = BigInt(p.w);
    v = (v << k) | p.v; x = (x << k) | p.x; w += p.w;
  }
  const r = mk(w, v, x, false);
  const of = k => parts.reduce((m, p) => (m << BigInt(p.w)) | (p[k] || 0n), 0n);
  return parts.some(marked) ? weak(r, of('h'), of('d')) : r;   // (VHDL's H, L, W and '-' stay: #11178)
}

// (by doubling, #3555: the copies joined one at a time took a time of the square of the width)
export function repl(n, a) {
  let w = 0, v = 0n, x = 0n, pw = a.w, pv = a.v, px = a.x;
  for (let k = n; k > 0; k >>= 1) {
    const s = BigInt(pw);
    if (k & 1) { v = (v << s) | pv; x = (x << s) | px; w += pw; }
    if (k > 1) { pv = (pv << s) | pv; px = (px << s) | px; pw *= 2; }
  }
  const r = mk(w, v, x, false);
  const of = m => (m ? repl(n, mk(a.w, m)).v : 0n);
  return marked(a) ? weak(r, of(a.h), of(a.d)) : r;
}

// Extract w bits starting at bit position lo (lo may be out of range -> X).
export function getBits(a, lo, w) {
  if (lo < 0 || lo + w > a.w) {
    // partially out of range: out-of-range bits are X
    let v = 0n, x = 0n;
    for (let i = w - 1; i >= 0; i--) {
      const p = lo + i;
      v <<= 1n; x <<= 1n;
      if (p < 0 || p >= a.w) x |= 1n;
      else { v |= (a.v >> BigInt(p)) & 1n; x |= (a.x >> BigInt(p)) & 1n; }
    }
    const at = m => (lo < 0 ? (m || 0n) << BigInt(-lo) : (m || 0n) >> BigInt(lo));
    return marked(a) ? weak(mk(w, v, x), at(a.h), at(a.d)) : mk(w, v, x);
  }
  const L = BigInt(lo);
  return marked(a) ? weak(mk(w, a.v >> L, a.x >> L), (a.h || 0n) >> L, (a.d || 0n) >> L) : mk(w, a.v >> L, a.x >> L);
}

// Return a copy of a with w bits at position lo replaced by b (out of range bits ignored).
export function setBits(a, lo, w, b) {
  let v = a.v, x = a.x, h = a.h || 0n, d = a.d || 0n;
  const bh = b.h || 0n, bd = b.d || 0n;
  for (let i = 0; i < w; i++) {
    const p = lo + i;
    if (p < 0 || p >= a.w) continue;
    const P = BigInt(p), I = BigInt(i), bit = 1n << P;
    v = (v & ~bit) | (((b.v >> I) & 1n) << P);
    x = (x & ~bit) | (((b.x >> I) & 1n) << P);
    h = (h & ~bit) | (((bh >> I) & 1n) << P);
    d = (d & ~bit) | (((bd >> I) & 1n) << P);
  }
  return h || d ? weak({ w: a.w, v, x, s: a.s }, h, d) : { w: a.w, v, x, s: a.s };
}

export const same = (a, b) => a.v === b.v && a.x === b.x && (a.h || 0n) === (b.h || 0n) && (a.d || 0n) === (b.d || 0n) && (a.real === b.real || toReal(a) === toReal(b));

// REAL values: a 64-bit integer value (rounded, for code that reads bits) carrying the exact
// JS number in `real`.
export function real(x) {
  const r = Number.isFinite(x) ? Math.sign(x) * Math.round(Math.abs(x)) : 0;
  const v = Math.abs(r) < 9.2e18 ? BigInt(r) : 0n;
  return { ...fromInt(v, 64, true), real: x };
}
/** The real x rounded to an integer, halves away from zero, in w bits. */
export const roundReal = (x, w, s) => fromInt(Number.isFinite(x) ? Math.sign(x) * Math.round(Math.abs(x)) : 0, w, s);
/** A real's 64 bits (IEEE 754), and the real that 64 bits are, an unknown one 0. */
const word = new DataView(new ArrayBuffer(8));
export const bitsOfReal = x => { word.setFloat64(0, x); return mk(64, word.getBigUint64(0), 0n, false); };
export const realOfBits = a => { word.setBigUint64(0, BigInt.asUintN(64, a.v & ~a.x)); return real(word.getFloat64(0)); };
export const toReal = a => a.real ?? Number(toBig(a));
// A real's text of so many digits, C's: JavaScript's `text`, but a value just between two (0.25 with one) goes to the even one,
// as C does it, not away from 0; full: the same text with 30 digits more
function even(text, full) {
  const rest = full.slice(text.length).replace('.', '');
  return /^50*$/.test(rest) && /[13579]$/.test(text) ? full.slice(0, text.length) : text;
}
const notFinite = x => (Number.isFinite(x) ? null : Number.isNaN(x) ? 'nan' : x < 0 ? '-inf' : 'inf');
/** A real as C's %.<p>f writes it. */
export function realFixed(x, p) {
  if (!Number.isFinite(x)) return notFinite(x);
  if (Math.abs(x) >= 1e21) return `${BigInt(x)}${p ? `.${'0'.repeat(p)}` : ''}`;
  return p > 70 ? x.toFixed(Math.min(p, 100)) : even(x.toFixed(p), x.toFixed(p + 30));
}
/** A real as C's %.<p>e writes it, its exponent of two digits at least. */
export function realExp(x, p) {
  if (!Number.isFinite(x)) return notFinite(x);
  const [m, e] = x.toExponential(Math.min(p, 100)).split('e'), [M, E] = x.toExponential(Math.min(p + 30, 100)).split('e');
  return `${e === E ? even(m, M) : m}e${e[0]}${e.slice(1).padStart(2, '0')}`;
}
/** A real as C's %g writes it, `digits` significant ones: how $display writes one with no format of its own (#10558). */
export function realText(x, digits = 6) {
  if (!Number.isFinite(x)) return notFinite(x);
  if (x === 0) return Object.is(x, -0) ? '-0' : '0';
  const n = digits || 1, [m, e] = realExp(x, n - 1).split('e'), bare = t => (t.includes('.') ? t.replace(/\.?0+$/, '') : t);
  return +e < -4 || +e >= n ? `${bare(m)}e${e}` : bare(realFixed(x, n - 1 - e));
}

// ---- formatting ----
export function toBin(a) {
  let s = '';
  for (let i = a.w - 1; i >= 0; i--) {
    const I = BigInt(i);
    const xb = (a.x >> I) & 1n, vb = (a.v >> I) & 1n;
    s += xb ? (vb ? 'z' : 'x') : (vb ? '1' : '0');
  }
  return s;
}

// std_logic's characters, MSB first: 0 1 X Z, the weak L H W (#3926) and - (#9708)
export function toLogic(a) {
  if (!marked(a)) return toBin(a).toUpperCase();
  let s = '';
  for (let i = a.w - 1; i >= 0; i--) {
    const I = BigInt(i);
    const xb = (a.x >> I) & 1n, vb = (a.v >> I) & 1n, hb = ((a.h || 0n) >> I) & 1n, db = ((a.d || 0n) >> I) & 1n;
    s += xb ? (vb ? 'Z' : hb ? 'W' : db ? '-' : 'X') : hb ? (vb ? 'H' : 'L') : (vb ? '1' : '0');
  }
  return s;
}

export function toHex(a) {
  const digits = Math.ceil(a.w / 4);
  let s = '';
  for (let d = digits - 1; d >= 0; d--) {
    const sh = BigInt(d * 4);
    const nb = Math.min(4, a.w - d * 4);
    const m = mask(nb);
    const xv = (a.x >> sh) & m, vv = (a.v >> sh) & m;
    if (xv === m) s += vv === m ? 'z' : 'x';
    else if (xv) s += 'X';
    else s += vv.toString(16);
  }
  return s.toUpperCase().replace(/^0+(?=.)/, '') ;
}

export function toDec(a, signed = a.s) {
  if (a.x) return a.x === mask(a.w) ? 'x' : 'X';
  return (signed ? BigInt.asIntN(a.w, a.v) : a.v).toString();
}

/**
 * A SystemVerilog test bench's value as text (#8782), as its waveform, the MCP and the VCD show it: a string quoted,
 * a queue, an array or a dynamic array '{a, b}, a structure '{x:a, y:b} (#11118), an enumeration's value by its name, an associative array '{key:value, …} in its keys' order, a vector in decimal
 * (signed by its type), t the value's type.
 */
export function svText(v, t) {
  if (v?.str !== undefined) return JSON.stringify(v.str);
  if (v?.cls !== undefined) return v.cls ? `${v.cls.tname ?? v.cls.name}#${v.id}` : v.inst ?? 'null';   // (a class handle, #8804; a virtual interface's, its instance, #8836)
  if (Array.isArray(v) && t?.kind === 'array' && t.desc && !t.fields) return svText([...v].reverse(), { ...t, desc: false });   // (int a[1:0]: its left element first)
  if (Array.isArray(v)) return `'{${v.map((e, k) => (t?.fields ? `${t.fields[k].name}:${svText(e, t.fields[k].t)}` : svText(e, t?.elem))).join(', ')}}`;
  if (v instanceof Map) {
    const num = k => k[0] === 'n', order = ([a], [b]) => (num(a) && num(b) ? (BigInt(a.slice(1)) < BigInt(b.slice(1)) ? -1 : 1) : a < b ? -1 : 1);
    return `'{${[...v].sort(order).map(([, [k, e]]) => `${svText(k, t?.key)}:${svText(e, t?.elem)}`).join(', ')}}`;
  }
  if (v?.real !== undefined) return realText(v.real);
  const named = t?.enum && v?.x === 0n && t.enum.find(it => it.val.v === v.v);
  return named ? named.name : v?.w !== undefined ? toDec(v, t?.s ?? v.s) : String(v);
}
/** Whether type t is a test bench's string, queue, dynamic or associative array (svText's values, #8782). */
export const isSvType = t => t?.kind === 'str' || t?.kind === 'queue' || t?.kind === 'assoc' || t?.kind === 'class' || t?.kind === 'vif';
/** A class's null handle (#8804: sv-class.js), and is v a handle (an object or null)? */
export const NULL_H = Object.freeze({ cls: null, id: 0, f: Object.freeze([]) });
export const isObj = v => v?.cls !== undefined;

export function format(a, radix = 'hex') {
  if (radix === 'bin') return toBin(a);
  if (radix === 'dec') return toDec(a, false);
  if (radix === 'sdec') return toDec(a, true);
  return a.w === 1 ? toBin(a) : toHex(a);
}
