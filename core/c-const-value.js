// Silinx HLS: the value of a C constant expression, core/c-check.js's (#1524), in C's types (#9386): each literal its type,
// the integer promotions and the usual conversions at each operation, a cast's and a constant's own type (core/c-types.js).
// A module of its own (#4723): the C interpreter's tasks (core/c-interp-task.js) need it, and importing c-check there closed
// the cycle c-interp → c-check → c-const-init → c-interp, which made core/c-interp-lib.js fail when imported alone.
// Isomorphic ES module: no DOM and no Node APIs.
import { INT, typeOf, binaryType, compareType, shiftType, unaryType, literalType, wrap } from './c-types.js';
import { F32, F64 } from './c-float.js';
import { toFixed, fixedToInt } from './c-fixed.js';

const SIZE_T = { w: 64, s: false, ap: false };
const TYPES = new WeakMap();   // a map of constants -> its constants' types (name -> type)

/** A number's type: its literal's; one made by a pass (negative, or wider than C's types) one that holds it. */
function numType(e) {
  const v = e.value, t = literalType(v < 0n ? -v : v, { unsigned: e.unsigned, long: e.long, decimal: !/^0./.test(e.text ?? '') });
  return wrap(v, t) === v ? t : { w: v.toString(2).length + 1, s: true, ap: true };
}
/** x = { v, t } as a value of the type t: C's conversion. */
function conv(x, t) {
  if (t.fx) return toFixed(x, t);
  if (x.t.fx) x = { v: fixedToInt(x), t: INT };
  if (t.fl) { const n = Number(x.v); return { v: t.fl === 32 ? Math.fround(n) : n, t }; }
  if (t.bool) return { v: x.v ? 1n : 0n, t };
  return { v: wrap(typeof x.v === 'number' ? BigInt(Math.trunc(x.v)) : x.v, t), t };
}
const int = (b) => ({ v: b ? 1n : 0n, t: INT });
const CMP = { __proto__: null, '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };

function binary(op, a, b) {
  if (a.t.fx || b.t.fx) return null;
  if (op === '<<' || op === '>>') {
    if (a.t.fl || b.t.fl) return null;
    const t = shiftType(a.t), x = conv(a, t).v;
    // (a count past the width: undefined in C, no constant)
    if (b.v < 0n || b.v >= (t.ap ? 4096n : BigInt(t.w))) return null;
    return conv({ v: op === '<<' ? x << b.v : x >> b.v, t }, t);
  }
  if (a.t.fl || b.t.fl) {
    const t = a.t.fl === 64 || b.t.fl === 64 ? F64 : F32;
    const x = conv(a, t).v, y = conv(b, t).v;
    if (CMP[op]) return int(CMP[op](x, y));
    const v = { '+': x + y, '-': x - y, '*': x * y, '/': x / y }[op];
    return Number.isFinite(v) ? conv({ v, t }, t) : null;
  }
  if (CMP[op]) { const t = compareType(a.t, b.t); return int(CMP[op](conv(a, t).v, conv(b, t).v)); }
  const { res, opnd } = binaryType(op, a.t, b.t);
  const x = conv(a, opnd).v, y = conv(b, opnd).v;
  if ((op === '/' || op === '%') && !y) return null;
  const v = { '+': () => x + y, '-': () => x - y, '*': () => x * y, '/': () => x / y, '%': () => x % y, '&': () => x & y, '|': () => x | y, '^': () => x ^ y }[op]?.();
  return v === undefined ? null : conv(conv({ v, t: opnd }, opnd), res);
}

/** A constant expression's value and its type, { v, t }, or null. */
function typed(e, consts, sizeOf) {
  if (!e) return null;
  const at = (x) => typed(x, consts, sizeOf);
  switch (e.kind) {
    case 'num': return { v: e.value, t: numType(e) };
    case 'chr': return { v: e.value, t: INT };
    case 'float': { const f = /[fF]$/.test(e.text) ? F32 : F64; return conv({ v: Number(e.text.replace(/[fFlL]$/, '')), t: f }, f); }
    case 'id': {
      if (!consts.has(e.name)) return null;
      const v = consts.get(e.name), t = TYPES.get(consts)?.get(e.name), x = { v, t: numType({ value: v }) };
      return t ? conv(x, t) : x;
    }
    case 'unary': {
      const x = at(e.e);
      if (!x) return null;
      if (e.op === '!') return int(!x.v);
      if (!['-', '+', '~'].includes(e.op) || x.t.fx || (x.t.fl && e.op === '~')) return null;
      if (x.t.fl) return { v: e.op === '-' ? -x.v : x.v, t: x.t };
      const t = unaryType(e.op, x.t), v = conv(x, t).v;
      return conv({ v: e.op === '-' ? -v : e.op === '~' ? ~v : v, t }, t);
    }
    case 'sizeof': { const v = sizeOf ? sizeOf(e) : null; return v === null || v === undefined ? null : { v, t: SIZE_T }; }   // (sizeOf(e): its bytes, core/c-sizeof.js, #2643)
    // (a type whose width is not known yet, an ap_int<N>'s before its N: the value as it is)
    case 'cast': { const x = at(e.e), t = typeOf(e.type); return x && t ? conv(x, t) : x; }
    case 'cond': {
      const c = at(e.c);
      if (!c) return null;
      const x = at(c.v ? e.a : e.b), y = at(c.v ? e.b : e.a);
      if (!x || !y) return x;
      if (x.t.fx || y.t.fx) return x.t.fx ? x : conv(x, y.t);
      if (x.t.fl || y.t.fl) return conv(x, x.t.fl === 64 || y.t.fl === 64 ? F64 : F32);
      return conv(x, compareType(x.t, y.t));
    }
    case 'binary': {
      const a = at(e.l), b = at(e.r);
      if (!a || !b) return null;
      if (e.op === '&&') return int(a.v && b.v);
      if (e.op === '||') return int(a.v || b.v);
      return binary(e.op, a, b);
    }
    default: return null;
  }
}

/** The value of a constant expression (numbers, the constants known, C's operators, sizeof if sizeOf is given), or null
 *  if it is not one, or a float or a double. */
export function constValue(e, consts = new Map(), sizeOf = null) {
  const x = typed(e, consts, sizeOf);
  return !x || x.t.fl ? null : x.t.fx ? fixedToInt(x) : x.v;
}
/** The value of a constant expression as the initial value of a variable of the type t (core/c-types.js's), C's
 *  conversion (static bool b = 16 is 1): a BigInt, an ap_fixed's its raw bits, a float's or a double's a number; or null. */
export function constAs(e, t, consts = new Map(), sizeOf = null) {
  const x = typed(e, consts, sizeOf);
  return x ? conv(x, t).v : null;
}
/** The constant `name` of the parsed type kept in consts, its value that type's: const unsigned char N = 300 is 44, and
 *  N an unsigned char in the expressions that use it. False when init is no constant, or not a whole one. */
export function setConst(consts, name, type, init, sizeOf = null) {
  const x = typed(init, consts, sizeOf), t = typeOf(type) ?? x?.t;
  if (!x) return false;
  const y = conv(x, t), v = t.fx ? fixedToInt(y) : t.fl ? (Number.isInteger(y.v) ? BigInt(y.v) : null) : y.v;
  if (v === null || (t.fx && toFixed({ v, t: numType({ value: v }) }, t).v !== y.v)) return false;
  consts.set(name, v);
  if (!TYPES.has(consts)) TYPES.set(consts, new Map());
  TYPES.get(consts).set(name, t);
  return true;
}
/** A copy of a map of constants, their types kept. */
export function copyConsts(consts) {
  const m = new Map(consts);
  if (TYPES.has(consts)) TYPES.set(m, new Map(TYPES.get(consts)));
  return m;
}
