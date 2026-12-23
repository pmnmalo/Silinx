// The sign of VHDL's vectors in an expression (#9952): numeric_std's operators take two signed or two unsigned, so a
// string literal beside a signed is a signed (c = "1000", c + "111"), a concatenation with a signed among its parts is
// one, and one of literals and bits alone (a & "000") is what its neighbour is. Out of elab-expr.js, which calls them.
import * as V from './values.js';
import { BIT, BOOL, INT, fold, vecT } from './elaborate.js';

/** A bit; Verilog's `reg signed s` a signed one, which a wider expression extends with its sign (#9962). */
export const bitOf = s => (s ? { ...BIT, s: true } : BIT);

/** A vector whose text names no type: a string literal, or a concatenation of literals and bits. */
const untyped = n => n.t.kind === 'logic' && !n.t.scalar && (n.strText !== undefined || !!n.bare);

/** n beside `other`: signed when n names no type and the other is a signed. */
export function besideSigned(n, other) {
  if (other.t.kind !== 'logic' || !other.t.s || n.t.s || !untyped(n)) return n;
  return { ...n, ...(n.k === 'c' && { val: V.withSign(n.val, true) }), t: { ...n.t, s: true } };
}

/** The type mark of a VHDL vector made of the vectors `ts` (types), std_logic_vector or bit_vector: theirs (#9955:
 *  std_logic_signed's operators read a std_logic_vector as a signed by it). */
export function markOf(...ts) {
  const m = ts.find(t => t.kind === 'logic' && !t.scalar && t.mark)?.mark;
  return m && { mark: m };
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

const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });

/** The length of a VHDL vector: of a slice of run-time bounds (#4358), left - right + 1 (downto) or right - left + 1
 *  (to), 0 if null. */
export function lengthOf(n) {
  if (!n.dyn) return cint(n.t.w);
  const [hi, lo] = n.dir === 'downto' ? [n.left, n.right] : [n.right, n.left];
  const int = x => ({ k: 'conv', a: x, ext: !!x.t.s, t: INT });
  const w = { k: 'bin', o: '+', a: { k: 'bin', o: '-', a: int(hi), b: int(lo), t: INT }, b: cint(1), t: INT };
  return { k: 'cond', c: { k: 'bin', o: '>', a: w, b: cint(0), t: BOOL }, a: w, b: cint(0), t: INT, vh: true };
}

/** std_logic_1164's = or /= (the node n) of vectors of which one's length is known at run time only: equal when their
 *  lengths are too (#9956). */
export function equalLengths(n) {
  const len = { k: 'bin', o: n.o, a: lengthOf(n.a), b: lengthOf(n.b), t: BOOL, vh: true };
  return { k: 'bin', o: n.o === '==' ? '&' : '|', a: len, b: n, t: BOOL, sc: true };
}
