// The sign of VHDL's vectors in an expression (#9952): numeric_std's operators take two signed or two unsigned, so a
// string literal beside a signed is a signed (c = "1000", c + "111"), a concatenation with a signed among its parts is
// one, and one of literals and bits alone (a & "000") is what its neighbour is. Out of elab-expr.js, which calls them.
import * as V from './values.js';
import { fold, vecT } from './elaborate.js';

/** A vector whose text names no type: a string literal, or a concatenation of literals and bits. */
const untyped = n => n.t.kind === 'logic' && !n.t.scalar && (n.strText !== undefined || !!n.bare);

/** n beside `other`: signed when n names no type and the other is a signed. */
export function besideSigned(n, other) {
  if (other.t.kind !== 'logic' || !other.t.s || n.t.s || !untyped(n)) return n;
  return { ...n, ...(n.k === 'c' && { val: V.withSign(n.val, true) }), t: { ...n.t, s: true } };
}

/** The type mark of a VHDL vector made of the vectors `ts` (types), std_logic_vector or bit_vector: theirs (#9955:
 *  std_logic_signed's operators read a std_logic_vector as a signed by it), `made` of others'. One made of a slice of
 *  run-time bounds has none and is `moving` as the slice is: its type's width is not its length. */
export function markOf(...ts) {
  if (ts.some(t => t.moving)) return { moving: true };
  const m = ts.find(t => t.kind === 'logic' && !t.scalar && t.mark)?.mark;
  return m && { mark: m, made: true };
}

/** The type of a function's result, bound as fn, for the arguments `args`: with no length of its own, a `moving` one's is moving. */
export const resultType = (fn, args) => (fn.retT.made && args.some(a => a.t.moving) ? { ...vecT(fn.retT.w, fn.retT.s), moving: true } : fn.retT);

/** std_logic_1164's = between vectors of the types a and b: whether their lengths are known to differ. A `moving` one is
 *  compared by its value (#9956, #9963) but with a vector whose type is a declared one. */
export function lengthsDiffer(a, b) {
  const own = t => t.mark && !(t.made && (a.moving || b.moving));
  return a.w !== b.w && !!(own(a) || own(b));
}

/** A VHDL concatenation of the vectors and bits `parts`: of its parts' type, signed with a signed one; bare when none names a type. */
export function concatNode(parts) {
  const typed = parts.filter(p => !p.t.scalar && !untyped(p));
  const s = typed.some(p => p.t.kind === 'logic' && p.t.s);
  const n = fold({ k: 'cat', parts, t: { ...vecT(parts.reduce((w, p) => w + p.t.w, 0), s), ...(!s && markOf(...typed.map(p => p.t))) } });
  return typed.length ? n : { ...n, bare: true };
}

// std_logic_arith mixes unsigned and signed operands as signed: the unsigned one is extended
// with a 0 sign bit (numeric_std does not allow the mix, so this never changes its results)
export function mixedSign(a, b) {
  if (a.t.kind !== 'logic' || b.t.kind !== 'logic' || !!a.t.s === !!b.t.s) return [a, b];
  const widen = n => fold({ k: 'conv', a: n, ext: false, t: vecT(n.t.w + 1, true) });
  return a.t.s ? [a, widen(b)] : [widen(a), b];
}
