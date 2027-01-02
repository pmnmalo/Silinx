// Silinx elaboration - numeric_std's /, mod and rem of a vector and an integer that may not fit it (#11206; IEEE 1076.3, and
// IEEE 1076-2008 16.8): the integer is as wide as it needs, the operation is done at the wider of the two widths, and its
// result is resized to the vector's, a signed one with its sign (e(1 downto 0) mod 5 is not e(1 downto 0) mod 1). An integer
// that fits is the vector's width, as beside the other operators (elab-expr.js's harmonizeVhdl).
import * as V from './values.js';
import { hasLength, lengthOf, ofLength } from './elab-sign.js';
import { BOOL, INT, fold, vecT } from './elaborate.js';

const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });
const bitsOf = (v) => (v < 0 ? (-v - 1).toString(2).replace(/^0$/, '').length : v.toString(2).replace(/^0$/, '').length);

/** The least and the greatest value an integer node may have: a constant's, its subtype's, those of the vector it is made of. */
function spanOf(n) {
  if (n.k === 'c') { const v = n.val.x ? 0 : V.toNum(n.val); return [v, v]; }
  const { rlo = -2147483648, rhi = 2147483647 } = n.t;
  if (n.k !== 'conv') return [Number(rlo), Number(rhi)];
  let of = null;
  if (n.a.t.kind === 'int') of = spanOf(n.a);
  else if (n.a.t.kind === 'logic' && n.a.t.w < 32) of = n.a.t.s ? [-(2 ** (n.a.t.w - 1)), 2 ** (n.a.t.w - 1) - 1] : [0, 2 ** n.a.t.w - 1];
  return of ? [Math.max(of[0], Number(rlo)), Math.min(of[1], Number(rhi))] : [Number(rlo), Number(rhi)];
}

// The operation of a signed vector whose length is known only at run time (g(h downto 0)) and an integer, first: the vector's
// before it; done at w bits, which hold both and the result (#11214). Its length says which integers fit it, and it is what the
// result is resized to: the sign and the length - 1 low bits, as numeric_std's resize. negative: the integer may be one.
function bySliceLength(o, vec, int, first, w, negative) {
  const t = vecT(w, true), len = lengthOf(vec), bin = (o, a, b, t) => fold({ k: 'bin', o, a, b, t }), num = v => ({ k: 'c', val: V.fromInt(v, w, true), t });
  const at = n => fold({ k: 'conv', a: n, ext: true, t }), cond = (c, a, b) => ({ k: 'cond', c, a, b, t, vh: true });
  const v = at(vec), i = at(int), res = fold({ k: 'bin', o, a: first ? v : i, b: first ? i : v, t });
  const least = bin('<<', num(-1), bin('-', len, cint(1), INT), t), rest = { k: 'un', o: '~', a: least, t };   // (-2 ** (length - 1), and the bits under its sign)
  const own = n => ofLength({ k: 'conv', a: n, ext: true, t: vecT(vec.t.w, true) }, len, vecT(vec.t.w, true));
  // (divided by an integer that does not fit it: 0; -8 / -1 in 4 bits is cut)
  if (o === '/' && first) return own(cond(bin('&&', bin('>=', i, least, BOOL), bin('<=', i, rest, BOOL), BOOL), res, num(0)));
  const cut = cond(bin('<', res, num(0), BOOL), bin('|', res, least, t), bin('&', res, rest, t));
  if (o !== '/' || !negative) return own(cut);
  // (-2 ** n / -1 does not fit the integer's own length: its sign and low bits are the vector's least value)
  const neg = { k: 'un', o: '-', a: i, t }, power = bin('==', bin('&', i, neg, t), neg, BOOL);
  return own(cond(bin('&&', bin('==', v, num(-1), BOOL), bin('&&', power, bin('<=', i, least, BOOL), BOOL), BOOL), least, cut));
}

/** The operation o ('/', 'mod' or 'rem') of a, b, a vector and an integer that may not fit it, bound; null for others. */
export function divisionByInteger(E, o, a, b) {
  const vec = a.t.kind === 'logic' ? a : b, int = vec === a ? b : a;
  if (vec.t.kind !== 'logic' || int.t.kind !== 'int') return null;
  // (std_logic_unsigned and std_logic_signed have no division: as it was)
  if (E.slvArith && E.slvArith !== 'numeric' && vec.t.mark === 'std_logic_vector') return null;
  const s = !!vec.t.s, w = vec.t.w, [lo, hi] = spanOf(int);
  // (a negative one beside an unsigned is no natural: an error of the design, not counted)
  const need = s ? 1 + Math.max(bitsOf(lo), bitsOf(hi)) : hi < 0 ? 0 : bitsOf(hi);
  if (s && hasLength(vec)) return bySliceLength(o, vec, int, vec === a, Math.max(need, w) + 1, lo < 0);
  if (need <= w) return null;
  const t = vecT(w, s), wide = n => fold({ k: 'conv', a: n, ext: !!n.t.s, t: vecT(need, s) });
  const zero = { k: 'c', val: V.mk(w, 0n, 0n, s), t }, own = n => (hasLength(vec) ? ofLength(n, lengthOf(vec), t, ...(s ? [] : [vec.t])) : n);
  // (a vector divided by a constant that does not fit it: 0, the package's -2 ** (n - 1) / 2 ** (n - 1) too)
  if (o === '/' && vec === a && lo === hi) return own(zero);
  const wideOp = { k: 'bin', o, a: wide(a), b: wide(b), t: vecT(need, s) }, cut = sres => ({ k: 'conv', a: wideOp, ext: s, ...(sres && { sres }), t });
  if (!s || o !== '/') return own(cut(s));
  const least = 2 ** (w - 1), int32 = v => ({ k: 'c', val: V.fromInt(v, 32, true), t: INT }), when = (o, x, y) => ({ k: 'bin', o, a: x, b: y, t: BOOL });
  const cond = (c, x, y) => ({ k: 'cond', c, a: x, b: y, t, vh: true });
  // (a vector divided by an integer that does not fit it is 0, -8 / 8 in 4 bits too; its only quotient that does not fit it, -8 / -1, is cut)
  if (vec === a) return own(lo > least || hi < least ? cut(false) : cond(when('==', int, int32(least)), zero, cut(false)));
  if (lo > -least) return own(cut(true));
  // (-2 ** n / -1 does not fit the integer's own length either: -2 ** n again, whose sign and low bits are the vector's least value)
  const neg = { k: 'un', o: '-', a: int, t: INT }, power = when('==', { k: 'bin', o: '&', a: int, b: neg, t: INT }, neg);
  const ends = cond(when('==', vec, { k: 'c', val: V.fromInt(-1, w, true), t }), { k: 'c', val: V.fromInt(-least, w, true), t }, cut(true));
  return own(cond(when('<=', int, int32(-least)), cond(power, ends, cut(true)), cut(true)));
}
