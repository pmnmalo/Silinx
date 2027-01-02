// VHDL's attributes of a scalar type by its values' positions, 'pos, 'val, 'succ, 'pred, 'leftof, 'rightof and its bounds, of std_ulogic (its
// nine values, IEEE 1164: U X 0 1 Z W L H -) and of bit (#11438). A U and an X are one value here, the X.
import * as V from './values.js';

/** The parameter of a loop over the type t (a bit, a std_ulogic): the value at the position n, which its 'pos gives back (#12070).
 *  nine: over other values than '0' and '1', which a circuit has not. */
export function loopValue(t, n, nine, K) {
  const v = positionAttr('val', t, () => n, K);
  return { ...v, std: { ...v.std, val: n, last: t.bit ? 1 : 8, ...(nine && { nine }) } };
}

/** The position of the parser's e, bound by bind(type), as an index of the type ix (indexOf, #12070): of 0 to 8 for a std_ulogic, 0 or 1 for
 *  a bit. A 'U' is an X once bound: told by its literal (ch), or by std_ulogic'left. */
export function positionOf(ix, e, bind, K) {
  const n = bind(ix.of);
  if (n.k === 'c' && !ix.of.bit && (e.ch === 'U' || e.op === 'attr') && V.toLogic(n.val) === 'X') return { k: 'c', val: V.fromInt(0), t: K.INT };
  return n.std?.val || n.t.kind === 'logic' && n.t.w === 1 ? positionAttr('pos', ix.of, () => n, K) : n;   // (an integer: a position already)
}

/** The attribute `at` of the type t (std_ulogic, or bit: t.bit), of bind(type), its argument; null for any other attribute. The types and
 *  fold are elaborate.js's, handed in: this module imports none of the elaborator's, which import each other. own(): the range of a
 *  subtype (t.sub), by its values' positions (#12090). */
export function positionAttr(at, t, bind, { BIT, BOOL, INT, fold }, own = null) {
  const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });
  const is = (a, v) => ({ k: 'bin', o: '==', a, b: a.t.kind === 'int' ? cint(v) : { k: 'c', val: v ? V.ONE : V.ZERO, t: BIT }, t: BOOL, vh: true });
  const pick = (c, a, b, t) => ({ k: 'cond', c, a, b, t, vh: true });
  // (std: what the simulator evaluates, its nine values; the hardware's, of 0 and 1 alone, is the conversion's own operand: ctx.hardware)
  const as = (a, t, std) => fold({ k: 'conv', a, ext: false, t, std });
  const posOf = (a, t) => (t.bit ? fold({ k: 'conv', a, ext: false, t: INT }) : as(pick(is(a, 1), cint(3), cint(2), INT), INT, { pos: a }));
  const valOf = (n, t) => {
    const one = t.bit ? is(n, 1) : { k: 'bin', o: '||', a: is(n, 3), b: is(n, 7), t: BOOL };
    return as(pick(one, { k: 'c', val: V.ONE, t: BIT }, { k: 'c', val: V.ZERO, t: BIT }, BIT), t, { val: n, last: t.bit ? 1 : 8 });
  };
  if (t.sub && own && ['left', 'right', 'low', 'high'].includes(at)) {
    const { left, right, desc } = own();
    return valOf(cint(at === 'left' || at === (desc ? 'high' : 'low') ? left : right), t);
  }
  switch (at) {
    case 'pos': { const n = bind(t); return n.std?.val ?? posOf(n, t); }   // (a loop's parameter: the position it is the value of, #12070)
    case 'val': return valOf(bind(INT), t);
    case 'succ': case 'rightof': return valOf(fold({ k: 'bin', o: '+', a: posOf(bind(t), t), b: cint(1), t: INT }), t);
    case 'pred': case 'leftof': return valOf(fold({ k: 'bin', o: '-', a: posOf(bind(t), t), b: cint(1), t: INT }), t);
    case 'left': case 'low': return { k: 'c', val: t.bit ? V.ZERO : V.X1, t };
    case 'right': case 'high': return { k: 'c', val: t.bit ? V.ONE : V.weak(V.X1, 0n, 1n), t };
    default: return null;
  }
}
