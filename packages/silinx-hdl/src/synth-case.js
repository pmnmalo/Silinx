// A case statement written in Verilog: its choices at the width it is compared at, all its values seen as such by Yosys (#11876, #11900,
// #11890), and one of ranges as a chain of ifs.
import * as V from './values.js';
import { holds } from './synth-latch.js';
import { CHAIN_SPLIT, splitChain } from './synth-stmts.js';
import { lit } from './synth-verilog.js';

// a unique, unique0 or priority case's attributes for Yosys (IEEE 1800-2017 12.5.3, #8034): unique full and parallel,
// unique0 parallel, priority full (its values matching no item don't cares, its items' order not kept)
const CASE_ATTRS = Object.assign(Object.create(null), { unique: '(* full_case, parallel_case *) ', unique0: '(* parallel_case *) ', priority: '(* full_case *) ' });
const caseAttrs = s => CASE_ATTRS[s.q] ?? '';

/** The items of the case s, of an expression of w bits, where they are all its values, a default or not (#11900): Yosys takes an operation
 *  on a sized part, 2'(c >> 0) & s, at the part's 8 bits, and at the choices' 32 one given plain numbers, where they are not all; a cast of its
 *  own, 2'(…), says that the other bits are 0. A VHDL choice with an 'X', a 'Z' or a '-', "XX", is no value of a circuit's: left out (#12055).
 *  null: any other case, one whose expression leaves its width at the choices' too. */
function fullItems(s, w) {
  const at = Math.max(s.cw ?? w, w);
  if (w > 16 || (at > w && !holds(s.sel, w))) return null;
  const given = new Set(), items = [];
  for (const it of s.items) {
    const choices = [];
    for (const ch of it.choices) {
      if (ch.k !== 'c' || ch.range || typeof ch.val?.v !== 'bigint') return null;
      if (ch.val.x && s.ss === undefined && !s.match) continue;
      if (ch.val.x) return null;
      const n = V.toBig(V.withSign(V.resize(V.withSign(ch.val, !!s.ss), at), !!s.ss)), own = BigInt.asUintN(w, n);
      if (n === (s.ss ? BigInt.asIntN(w, own) : own)) { given.add(own); choices.push(ch); }
    }
    if (choices.length) items.push({ ...it, choices });
  }
  return given.size === 2 ** w ? items : null;
}

/** The items of the Verilog case s, its selector of w bits extended with its sign to its choices' width, with the choices that match one of the
 *  selector's values alone: written at the selector's own width, Yosys sees when they are all its values, not in the extended one's
 *  repeated bits (#11876). null: a choice that is not constant, or has an x or a z. */
function ownWidthItems(s, w) {
  if (!s.items.every(it => it.choices.every(ch => ch.k === 'c' && typeof ch.val?.v === 'bigint' && !ch.val.x))) return null;
  const known = ({ val }) => { const n = V.toBig(V.withSign(val, true)); return n === BigInt.asIntN(w, n); };
  return s.items.map(it => ({ ...it, choices: it.choices.filter(known) })).filter(it => it.choices.length);
}

// A VHDL case with no others that chooses every value of its type (an enumeration, an integer's range, a boolean): the last choice is
// written as the default where Yosys sees a path more, which the language does not have, a latch of what the case gives (#11890): the codes
// that are no value of the type, or a chain of ifs, a case of ranges. A type with a value for every code, its choices one by one: written as it
// is, whatever the selector (an operation's width is its cast's, fullItems), so that nothing of its mapping changes (#12041: T80's register
// file, no longer LUT RAM); so too one of bits
function lastAsDefault(s) {
  const { t } = s.sel, all = t.kind === 'enum' ? [t.rleft ?? 0, t.rright ?? t.names.length - 1].sort((a, b) => a - b) : t.kind === 'int' ? [t.rlo, t.rhi]
    : t.kind === 'bool' ? [0, 1] : [];
  if (s.def || s.match || s.ss !== undefined || !s.items.length || all[0] === undefined || all[1] === undefined) return s;
  if (all[1] - all[0] + 1 >= 2 ** t.w && !s.items.some(it => it.choices.some(ch => ch.range))) return s;
  const chosen = [];
  for (const ch of s.items.flatMap(it => it.choices)) {
    const [lo, hi] = ch.range ? [ch.range.lo, ch.range.hi] : [ch, ch];
    if (lo.k !== 'c' || hi.k !== 'c' || lo.val.x || hi.val.x) return s;
    const ends = [V.toNum(lo.val), V.toNum(hi.val)];
    chosen.push([Math.min(...ends), Math.max(...ends)]);
  }
  let next = all[0];   // (the first value not chosen yet)
  for (const [lo, hi] of chosen.sort((a, b) => a[0] - b[0])) if (lo <= next) next = Math.max(next, hi + 1);
  return next > all[1] ? { ...s, items: s.items.slice(0, -1), def: s.items.at(-1).body } : s;
}

// A VHDL case with the choices 'L' and 'H' beside '0' and '1': the circuit has the level alone, which is the strong value's, wherever each is
// written; an item left with no choice is none (#12055)
function levels(s) {
  const strong = new Set(s.items.flatMap(it => it.choices.filter(c => c.k === 'c' && !c.val.x && !c.val.h).map(c => c.val.v)));
  const kept = c => c.k !== 'c' || !c.val.h || c.val.x || !strong.has(c.val.v);
  return { ...s, items: s.items.map(it => ({ ...it, choices: it.choices.filter(kept) })).filter(it => it.choices.length) };
}

/** caseOf(s, ctx, ind, mode, loop) of the statements' writer (synth-stmts.js): the text of the case s. */
export const mountCase = ({ S, e, fit, stmt }) => function caseOf(s, ctx, ind, mode, loop) {
  // (VHDL's case?: a choice with an X, a Z, a W or a U is `?=` to no value of the hardware's, and a wildcard of its
  // casex: left out, #9785)
  const never = (c) => c.k === 'c' && typeof c.val.x === 'bigint' && !!(c.val.x & ~(c.val.d || 0n));
  if (s.match) s = { ...s, items: s.items.map((it) => ({ ...it, choices: it.choices.filter((c) => c.range || !never(c)) })).filter((it) => it.choices.length) };
  if (s.exact) s = levels(s);
  s = lastAsDefault(s);
  let sel = e(s.sel, ctx);
  // Verilog: the case expression and the items at the width of the widest, extended as signed
  // only when all are signed (elaborate.js: s.cw, s.ss); VHDL: the choices have the width of
  // the expression
  const vl = s.ss !== undefined;
  const atOwn = vl && s.ss && s.cw > sel.w ? ownWidthItems(s, sel.w) : null;   // (extended with its sign: written at its own width)
  if (atOwn && !atOwn.length) return s.def ? stmt(s.def, ctx, ind, mode, loop) : '';
  const own = vl ? s.sel.t.w : sel.w, operation = /^[({]/.test(sel.x);
  const full = !atOwn && (vl && s.cw > own ? ['bin', 'un', 'cond'].includes(s.sel.k) : operation) ? fullItems(s, own) : null;
  if (atOwn) s = { ...s, items: atOwn, variant: 'case' };
  else if (full) { sel = { x: sel.w === own ? `${own}'(${sel.x})` : fit(sel.x, sel.w, sel.s, own), w: own, s: s.ss }; s = { ...s, items: full, variant: 'case' }; }
  else if (vl && s.cw > sel.w) sel = { x: fit(sel.x, sel.w, s.ss, s.cw, sel.s), w: s.cw, s: s.ss };
  const choiceVal = v => (vl ? V.resize(V.withSign(v, s.ss), sel.w) : V.resize(v, Math.max(sel.w, v.w)));
  const hasRange = s.items.some(it => it.choices.some(ch => ch.range));
  const constChoices = s.items.every(it => it.choices.every(ch => ch.range || ch.k === 'c'));
  if (!hasRange && constChoices && (s.variant === 'case' || !s.variant)) {
    let out = `${ind}${caseAttrs(s)}case (${sel.x})\n`;
    for (const it of s.items) {
      const labels = it.choices.map(ch => lit(choiceVal(ch.val), sel.w));
      out += `${ind}  ${labels.join(', ')}: begin\n${stmt(it.body, ctx, `${ind}    `, mode, loop)}${ind}  end\n`;
    }
    out += `${ind}  default: begin\n${s.def ? stmt(s.def, ctx, `${ind}    `, mode, loop) : ''}${ind}  end\n${ind}endcase\n`;
    return out;
  }
  if (s.variant === 'casez' || s.variant === 'casex') {
    let out = `${ind}${caseAttrs(s)}${s.variant} (${operation ? `${sel.w}'(${sel.x})` : sel.x})\n`;
    for (const it of s.items) out += `${ind}  ${it.choices.map(ch => { const v = e(ch, ctx); return fit(v.x, v.w, vl ? s.ss : v.s, sel.w, v.s); }).join(', ')}: begin\n${stmt(it.body, ctx, `${ind}    `, mode, loop)}${ind}  end\n`;
    out += `${ind}  default: begin\n${s.def ? stmt(s.def, ctx, `${ind}    `, mode, loop) : ''}${ind}  end\n${ind}endcase\n`;
    return out;
  }
  // range choices: an if / else if chain (the first matching choice wins, as in the simulator)
  const sv = s.sel.t.s ? S(sel.x, sel.w) : sel.x;
  let out = '', first = true;
  const long = s.items.length > CHAIN_SPLIT ? { conds: [], bodies: [] } : null;   // (a long one: halved, #3374)
  for (const it of s.items) {
    const conds = it.choices.map(ch => {
      if (ch.range) {
        const lo = e(ch.range.lo, ctx), hi = e(ch.range.hi, ctx);
        const a = lo.s ? S(lo.x, lo.w) : lo.x, b = hi.s ? S(hi.x, hi.w) : hi.x;
        return `((${sv} >= ${a} && ${sv} <= ${b}) || (${sv} >= ${b} && ${sv} <= ${a}))`;
      }
      const v = e(ch, ctx); const w = Math.max(sel.w, v.w);
      return `(${fit(sel.x, sel.w, vl ? s.ss : sel.s, w, sel.s)} == ${fit(v.x, v.w, vl ? s.ss : v.s, w, v.s)})`;
    });
    if (long) { long.conds.push(conds.join(' || ')); long.bodies.push(i => stmt(it.body, ctx, i, mode, loop)); continue; }
    out += `${ind}${first ? '' : 'else '}if (${conds.join(' || ')}) begin\n${stmt(it.body, ctx, `${ind}  `, mode, loop)}${ind}end\n`;
    first = false;
  }
  if (long) return splitChain(long.conds, long.bodies, s.def ? i => stmt(s.def, ctx, i, mode, loop) : null, ind);
  if (s.def) out +=`${ind}${first ? '' : 'else '}begin\n${stmt(s.def, ctx, `${ind}  `, mode, loop)}${ind}end\n`;
  return out;
};
