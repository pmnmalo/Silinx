// The bounds of a VHDL expression's value (#11339), those of a vector that has none of its own: a parameter `x : std_logic_vector`, a function's
// result, a constant with no range. A literal, an & and an aggregate go from 0 up, as the index subtype natural does (IEEE 1076-1993, 7.2.4,
// 7.3.2); a conversion keeps the operand's, a logic operator the left one's; the other operators and the packages' functions give
// n - 1 downto 0, or what their type says. A constant folded has no trace of how it was written: the bounds are kept by expression, as it
// is bound.
import { boundsOf as runtimeBounds, isSlice } from './elab-length.js';
import { hasLength, lengthOf } from './elab-sign.js';
import { INT, fold, stdTypeName } from './elaborate.js';
import * as V from './values.js';

const LOGIC = new Set(['&', '|', '^', '~^', 'nand', 'nor']);
const AT = new WeakMap();   // expression -> { from }: from it up, by its length, or { left, right, desc }; with its type's mark
const WRITTEN = new Set(['lit', 'str', 'concat', 'qualified']);   // (a literal is text until it is given to a vector)
const vector = n => n.t.kind === 'logic' && !n.t.scalar;

// a conversion's operand (std_logic_vector(x), a declared type's with no range), or null: a call
function converted(E, e) {
  if (e.op !== 'apply' || e.pkg || e.args.length !== 1) return null;
  const at = E.sc.lookup(e.name), t = at ? at.kind === 'type' && (at.t ?? at).unconstrained : stdTypeName(e.name)?.unconstrained;
  return t ? e.args[0].named !== undefined ? e.args[0].value : e.args[0] : null;
}

function boundsOf(E, e, n) {
  const of = x => AT.get(x) ?? null, { t } = n;   // (null: n - 1 downto 0)
  // (a logic operator of std_logic_vector and bit_vector, as XST has it: the left operand's own bounds, those of a signal, a slice, a
  // parameter; none of its own, a literal's or an &'s, n - 1 downto 0. GHDL's std_logic_1164 gives 1 to n)
  const leftOwn = x => { const b = t.mark ? of(x) : null; return b?.from === undefined ? b : null; };
  switch (e.op) {
    case 'lit': case 'str': case 'concat': return { from: 0 };
    case 'aggregate': return t.desc === false ? t : { from: 0 };   // (its choices' least on the left)
    case 'qualified': return e.expr && !(E.sc.lookup(e.type)?.t) ? of(e.expr) : t;
    // (std_logic_signed's -v and abs v: v's)
    case 'unary': { if (e.o === '~') return leftOwn(e.a); const x = E.slvArith === 'signed' ? of(e.a) : null; return x?.mark || x?.from !== undefined ? x : null; }
    case 'binary':
      if (LOGIC.has(e.o)) return leftOwn(e.a);
      // (std_logic_unsigned's and std_logic_signed's vector + 1, + a bit: the vector's; of two vectors, n - 1 downto 0)
      if ((e.o === '+' || e.o === '-') && E.slvArith && AT.has(e.a) !== AT.has(e.b)) { const x = of(AT.has(e.a) ? e.a : e.b); return x?.mark || x?.from !== undefined ? x : null; }
      return null;
    default: {
      const a = converted(E, e);
      return a ? of(a) : t;
    }
  }
}

/** The bounds of the expression e, bound as n, kept for whoever takes its value (withBounds). */
export function noteBounds(E, e, n) {
  if (vector(n) || (n.t.kind === 'str' && WRITTEN.has(e.op))) AT.set(e, { ...(boundsOf(E, e, n) ?? { left: n.t.w - 1, right: 0, desc: true }), mark: n.t.mark ?? null, ...(hasLength(n) && (n.own || isSlice(n)) ? { own: runtimeBounds(n) } : {}) });
}

/** n, the value of the expression e as it is bound, with the bounds that VHDL gives it: for a parameter, a result or a constant with none of its own. */
export function withBounds(n, e) {
  const b = AT.get(e);
  if (!b || !vector(n)) return n;
  if (hasLength(n)) {   // (a length known at run time only: its right bound is)
    if (n.own || isSlice(n)) return n;
    if (b.from === undefined) return b.own ? { ...n, own: b.own } : n;   // (its left operand's)
    const len = lengthOf(n), right = b.from ? len : fold({ k: 'bin', o: '-', a: len, b: { k: 'c', val: V.fromInt(1), t: INT }, t: INT });
    return { ...n, own: { right, desc: false } };
  }
  const { left, right, desc } = b.from === undefined ? b : { left: b.from, right: b.from + n.t.w - 1, desc: false };
  return n.t.left === left && n.t.right === right && !!n.t.desc === !!desc ? n : { ...n, t: { ...n.t, left, right, desc: !!desc } };
}

/** The bounds that the vectors ns, a function's returned values, all have: {} when they differ, or have none. */
export function commonBounds(ns) {
  const [t] = ns.map(n => n.t);
  return t?.left !== undefined && ns.every(n => n.t.left === t.left && n.t.right === t.right && !!n.t.desc === !!t.desc) ? { left: t.left, right: t.right, desc: !!t.desc } : {};
}
