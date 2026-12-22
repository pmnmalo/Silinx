// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// The notations of the Boolean expressions Silinx shows (#3915) and a condition (core/asm-expr.js's tree) written in
// one: the state diagram's tables (core/expr-notation.js) and the conditions the conversions write (an HDL module, an
// ASM chart or a Petri net made a drawing: core/asm-from-hdl.js, core/fsm-asm.js, core/petri-fsm.js). Its imports are
// the parser's and the overbar's only, so that those modules read it without a cycle.
import { exprToString, parseCondition } from './asm-expr.js';
import { overline, overlineToSlash, OVERLINE } from './overline.js';

/** The notations: [id, the name shown, an example]; the first the default. */
export const NOTATIONS = [
  ['engineering', 'Electronics / Engineering', 'a̅.b + c'],
  ['slash', 'Text only', '/a.b + c'],
  ['logic', 'Logic / Set theory', '¬a ∧ b ∨ c'],
  ['vhdl', 'VHDL', '(not a and b) or c'],
  ['verilog', 'Verilog', '(~a & b) | c'],
];
export const NOTATION_IDS = NOTATIONS.map(([id]) => id);
export const DEFAULT_NOTATION = 'engineering';
/** A notation's id, or the default for one that is not. */
export const notationOf = (v) => (NOTATION_IDS.includes(v) ? v : DEFAULT_NOTATION);

const CMP = new Set(['==', '!=', '<', '>', '<=', '>=']);

// a condition's operators (core/asm-expr.js's tree) per notation, on operands of a bit: the logical ones and the bitwise
// ones alike; the comparisons, the arithmetic and the literals as exprToString writes them
const COND = {
  engineering: { and: '.', or: ' + ', orArith: ' OR ', xor: ' ⊕ ', not: (s) => overline(s), notGroup: (s) => overline(s), eq: '==', ne: '!=' },
  slash: { and: '.', or: ' + ', orArith: ' OR ', xor: ' ⊕ ', not: (s) => `/${s}`, notGroup: (s) => `/(${s})`, eq: '==', ne: '!=' },
  logic: { and: ' ∧ ', or: ' ∨ ', orArith: ' ∨ ', xor: ' ⊕ ', not: (s) => `¬${s}`, notGroup: (s) => `¬(${s})`, eq: '==', ne: '!=' },
  vhdl: { and: ' and ', or: ' or ', orArith: ' or ', xor: ' xor ', not: (s) => `not ${s}`, notGroup: (s) => `not (${s})`, eq: '=', ne: '/=' },
  verilog: { and: ' & ', or: ' | ', orArith: ' | ', xor: ' ^ ', not: (s) => `~${s}`, notGroup: (s) => `~(${s})`, eq: '==', ne: '!=' },
};
const LOGIC_OP = { __proto__: null, '&&': 'and', '&': 'and', '||': 'or', '|': 'or', '^': 'xor' };
const BITWISE = new Set(['&', '|', '^', '+', '-']);

/** Verilog's self-determined width of a condition's tree (an unsized literal: 32 bits); width(name): a signal's. */
function selfWidth(x, width) {
  switch (x.k) {
    case 'lit': return x.w ?? 32;
    case 'id': return width(x.name);
    case 'sel': return x.hi - x.lo + 1;
    case 'un': return x.op === '!' ? 1 : selfWidth(x.a, width);
    default: return BITWISE.has(x.op) ? Math.max(selfWidth(x.a, width), selfWidth(x.b, width)) : x.op === '<<' || x.op === '>>' ? selfWidth(x.a, width) : 1;
  }
}

/** A condition's tree (core/asm-expr.js's) in a notation. A '+' that is an OR is written so that it reads back as one:
 *  in a comparison's operand, where '+' adds, as OR (engineering, text). Every operand of a comparison, a shift or an
 *  addition in parentheses, as exprToString writes them.
 *
 *  A notation's AND, OR and NOT are the logical ones (Verilog's the bitwise ones): the others are written with them only
 *  where both are the same, on values of one bit; elsewhere with their own sign, k & 4'b0100, ~k (Verilog's && and !),
 *  which every notation reads (#9438). widthOf(name): a signal's width; not given, a signal is taken as a bit, but in a
 *  comparison's, a shift's or an addition's operand. */
export function showCond(ast, notation = DEFAULT_NOTATION, widthOf = null) {
  const id = notationOf(notation), N = COND[id], verilog = id === 'verilog';
  const leaf = (x) => x.k === 'id' || x.k === 'sel' || x.k === 'lit';
  const widthIn = (x, arith) => selfWidth(x, widthOf ?? (() => (arith ? 2 : 1)));
  // (one: x is worked out at one bit, so that a bitwise operator in it is the logical one)
  const f = (x, parent, arith, one) => {
    if (leaf(x)) return exprToString(x);
    if (x.k === 'un') {
      const own = x.op === '!' ? widthIn(x.a, arith) === 1 : one;   // (a !'s operand: a truth value, at its own width)
      if (x.op === '-') return `-${leaf(x.a) ? f(x.a, null, arith, false) : `(${f(x.a, null, arith, false)})`}`;
      const inner = f(x.a, null, arith, own), bare = leaf(x.a) || (x.a.k === 'un' && x.a.op !== '-');
      if ((x.op === '!' && !verilog) || (own && one)) return bare ? N.not(inner) : N.notGroup(inner);
      return bare ? `${x.op}${inner}` : `${x.op}(${inner})`;
    }
    const lo = LOGIC_OP[x.op];
    if (lo) {
      const logical = x.op === '&&' || x.op === '||';
      // (each operand of && a truth value, at its own width; of &, at the width of the whole)
      const at = (y) => (logical ? widthIn(y, arith) === 1 : one);
      const same = lo === 'xor' || (logical && !verilog) || (one && at(x.a) && at(x.b));
      const key = same ? lo : x.op, sign = same ? (lo === 'or' && arith ? N.orArith : N[lo]) : ` ${x.op} `;
      const s = `${f(x.a, key, arith, at(x.a))}${sign}${f(x.b, key, arith, at(x.b))}`;
      // (no parentheses: the same operator chained, an AND or an XOR in an OR; not an AND in an XOR, a condition reading
      // the XOR first, #9441)
      // (VHDL, Verilog: parentheses between two different operators, as VHDL requires them and formatExpr writes both)
      const bare = !parent || parent === key || (parent === 'or' && (key === 'and' || key === 'xor') && id !== 'vhdl' && !verilog);
      return bare ? s : `(${s})`;
    }
    const op = x.op === '==' ? N.eq : x.op === '!=' ? N.ne : x.op;
    const bit = CMP.has(x.op) && widthIn(x.a, true) === 1 && widthIn(x.b, true) === 1;
    const s = `${f(x.a, 'arith', true, bit)} ${op} ${f(x.b, 'arith', true, bit)}`;
    return parent ? `(${s})` : s;
  };
  return f(ast, null, false, widthIn(ast, false) === 1);
}

/** The text form of a notation (#4417): the one a condition is typed and kept in. The Electronics / Engineering
 *  notation's bars are only drawn (on a state diagram's arc, an ASM chart's decision): its text is the text only one's. */
export const textNotation = (notation) => (notationOf(notation) === 'engineering' ? 'slash' : notationOf(notation));

/** A condition's tree written as a drawing keeps it: in the notation's text form, never with an overbar (#4417).
 *  widthOf(name): a signal's width (showCond's). */
export const writeCond = (ast, notation = DEFAULT_NOTATION, widthOf = null) => showCond(ast, textNotation(notation), widthOf);

/** A condition's text with no overbar (#4417): one written with bars (a drawing an earlier version saved, a text
 *  pasted) in the text only notation, /a.b; a text with none as it is. */
export function condAsText(text) {
  const s = String(text ?? '');
  if (!s.includes(OVERLINE)) return s;
  const p = parseCondition(s.trim());
  return !p.error && p.ast ? showCond(p.ast, 'slash') : overlineToSlash(s);
}
