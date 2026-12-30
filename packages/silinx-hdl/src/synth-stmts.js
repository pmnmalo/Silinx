// The Verilog translator's statements (#405: out of toVerilog in synth-verilog.js): assignments to their targets'
// widths (signals, variables, memory words, record fields), if / case / loops with their exits and nexts as flags
// guarding the rest of a block (synthesis needs structured code), procedure calls inlined with their own variables,
// whole-array copies. The values come from toVerilog's translator. Isomorphic (no DOM, no Node APIs).
import * as V from './values.js';
import { againstMessage, bitpos, opposed, psliceLo } from './interp.js';
import { lengthOf } from './elab-sign.js';
import { overSpan } from './elab-length.js';
import { ownArguments } from './synth-arguments.js';
import { holds } from './synth-latch.js';
import { leaveFlags, leaves, mountLeave } from './synth-leave.js';
import { lit, sameExpr, sized, sumWidth, within } from './synth-verilog.js';

// A chain of more than CHAIN_SPLIT branches (#3374: an if … else if, an elsif chain, a case of ranges): Yosys's front
// end nests an else if per branch and overflowed its stack from 250 branches ("memory access out of bounds"), and its
// passes on the chain of multiplexers it makes (muxcover) from 1000. It is written as an if of its halves, the first
// taken when one of its conditions is true (a reduction | of their concatenation), each half the same way down to
// chains of CHAIN_SPLIT branches: nested as deep as the log of its length, its multiplexers too. The same branch is
// taken (the first one whose condition is true), the conditions are read before any branch as before. A half but the
// last is taken when one of its conditions is true: its last branch is its else (Yosys would see a way through it
// that assigns nothing: a latch of a combinational process).
export const CHAIN_SPLIT = 32;
// (a target's text with a select at a position that is not constant)
const VARIABLE = /\[(?!\d+(:\d+)?\])/;

// the chain's text: conds, the conditions' texts; bodies, a branch's text at an indentation; el, the else's (or null)
export function splitChain(conds, bodies, el, ind) {
  const write = (lo, hi, last, ind) => {
    if (hi - lo <= CHAIN_SPLIT) {
      const end = last ? hi : hi - 1;   // (the branches with their conditions: a half has 16 or more)
      let out = '';
      for (let i = lo; i < end; i++) out += `${ind}${i > lo ? 'end else ' : ''}if (${conds[i]}) begin\n${bodies[i](`${ind}  `)}`;
      const e = last ? (el ? el(`${ind}  `) : '') : bodies[end](`${ind}  `);
      return `${out}${ind}end${e ? ` else begin\n${e}${ind}end` : ''}\n`;
    }
    const mid = (lo + hi) >> 1;
    return `${ind}if (|{${conds.slice(lo, mid).map(c => `(${c})`).join(', ')}}) begin\n${write(lo, mid, false, `${ind}  `)}${ind}end else begin\n${write(mid, hi, last, `${ind}  `)}${ind}end\n`;
  };
  return write(0, conds.length, true, ind);
}

// Bits of the target b, w of them from position lo (a number, or a text, of an index of iw bits: x its bits' text when b is
// no part itself). A part of a part is one select of the whole, `of`: Yosys drops a write to s[7:4][i], or puts it
// elsewhere (#10399). `terms`: the variable positions its offX is the sum of
const partOf = (b, lo, w, x, iw = 32) => {
  const num = typeof lo === 'number', { base, full, off, offX, terms = 0 } = b.of ?? { base: b.x, full: b.w, off: 0, offX: null };
  const of = num ? { base, full, off: off + lo, offX, terms }
    : { base, full, off, offX: [offX, within(lo, Math.max(b.w - w + 1, 0), full, terms, iw)].filter(Boolean).join(' + '), terms: terms + 1 };
  return { x: !b.of ? `${b.x}[${x}]` : num && (lo < 0 || lo + w > b.w) ? clipped(of, lo, w, b.w) : selectText(of, w), w, of };
};
// (a constant one: its bits in the part alone, the others past the whole)
const clipped = (of, lo, w, n) => {
  const from = Math.min(Math.max(lo, 0), lo + w), to = Math.max(Math.min(lo + w, n), from), past = k => (k ? [selectText({ ...of, off: of.full, offX: null }, k)] : []);
  if (from === to || of.offX) return past(w)[0];
  return `{${[...past(lo + w - to), selectText({ ...of, off: of.off - lo + from }, to - from), ...past(from - lo)].join(', ')}}`;
};
const selectText = ({ base, full, off, offX, terms }, w) => {
  if (!offX) return `${base}[${w > 1 ? `${off + w - 1}:${off}` : off}]`;
  return `${base}[${offX}${off ? ` + ${sumWidth(full, terms)}'d${off}` : ''}${w > 1 ? ` +: ${w}` : ''}]`;
};
// The positions lo at which the part-select L is partly past the part b it is of (#10400): { at (the test of lo), x, w (its bits
// in the part), sh (the first of them) }, those its index reaches
const partly = (b, { base: { t }, start, t: { w } }, lo, up) => {
  const iw = Math.max(32, start.t.w), known = !start.t.s && t.desc && !t.right && start.t.w < 31;
  const least = known ? (up ? 0 : 1 - w) : -Infinity, most = known ? 2 ** start.t.w - (up ? 1 : w) : Infinity, out = [];
  for (let p = 1 - w; p < b.w; p++) {
    if (p === 0 && w <= b.w) p = b.w - w + 1;   // (whole in it from 0 to there)
    const from = Math.max(p, 0), n = Math.min(p + w, b.w) - from;
    if (p >= least && p <= most && p < b.w) out.push({ at: `$unsigned(${sized(lo, iw)}) == ${iw}'h${BigInt.asUintN(iw, BigInt(p)).toString(16)}`, x: selectText({ ...b.of, off: b.of.off + from }, n), w: n, sh: from - p });
  }
  return out;
};

// a target's write; a part-select partly past its part (#10400): its bits in it, at each such position
const write = (L, to, val, ind) => `${ind}${(L.partly ?? []).map(p => `if (${p.at}) ${p.x} ${to} ${p.w}'((${val}) >> ${p.sh});\n${ind}else `).join('')}${L.x} ${to} ${val};\n`;

// a value kept in a variable of its own, of w bits, before what it reads is written: its name, and the statement
function keep(ctx, val, w, ind) {
  const name = `${ctx.base}__kept${ctx.keptN = (ctx.keptN ?? -1) + 1}`;
  (ctx.extraLocals ||= []).push({ name, t: { kind: 'vec', w } });
  return { name, text: `${ind}${name} = ${val};\n` };
}
// a slice whose length is known at run time only (#10628): its vector's bits one by one, each written when it is in the
// slice; the value, at its place, and the slice's bits kept first: they may read what is written
function writeMoving({ moving: { b, lo, len } }, to, val, ctx, ind) {
  const w = b.w, v = keep(ctx, `${w}'((${val}) << (${lo}))`, w, ind), m = keep(ctx, `${w}'(~({${w}{1'b1}} << (${len})) << (${lo}))`, w, ind);
  let out = v.text + m.text;
  for (let k = 0; k < w; k++) out += `${ind}if (${m.name}[${k}]) ${partOf(b, k, 1, k).x} ${to} ${v.name}[${k}];\n`;
  return out;
}

/** { stmt } of toVerilog. */
// a unique, unique0 or priority case's attributes for Yosys (IEEE 1800-2017 12.5.3, #8034): unique full and parallel,
// unique0 parallel, priority full (its values matching no item don't cares, its items' order not kept)
const CASE_ATTRS = Object.assign(Object.create(null), { unique: '(* full_case, parallel_case *) ', unique0: '(* parallel_case *) ', priority: '(* full_case *) ' });
const caseAttrs = s => CASE_ATTRS[s.q] ?? '';

/** The items of the case s, of an expression of w bits, where they are all its values, a default or not (#11900): Yosys takes an operation
 *  on a sized part, 2'(c >> 0) & s, at the part's 8 bits, and at the choices' 32 one given plain numbers, where they are not all; a cast of its
 *  own, 2'(…), says that the other bits are 0. null: any other case, one whose expression leaves its width at the choices' too. */
function fullItems(s, w) {
  const at = Math.max(s.cw ?? w, w);
  if (w > 16 || (at > w && !holds(s.sel, w))) return null;
  const given = new Set(), items = [];
  for (const it of s.items) {
    const choices = [];
    for (const ch of it.choices) {
      if (ch.k !== 'c' || ch.range || typeof ch.val?.v !== 'bigint' || ch.val.x) return null;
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

// A VHDL case with no others that chooses every value of its type (an enumeration, an integer's range, bits, a boolean): the last choice is
// written as the default. Yosys sees a path more, which the language does not have, a latch of what the case gives (#11890): the codes
// that are no value of the type, or, of an operation on a part of a vector (2'(c >> 2) & s), whose width it does not see, any other. A type with
// a value for every code and a name as the selector: written as it is. (std_logic's other values, 'X' and the like, are none of a circuit's)
function lastAsDefault(s) {
  const { t } = s.sel, all = t.kind === 'enum' ? [t.rleft ?? 0, t.rright ?? t.names.length - 1].sort((a, b) => a - b) : t.kind === 'int' ? [t.rlo, t.rhi]
    : t.kind === 'bool' || (t.kind === 'logic' && t.w <= 16) ? [0, 2 ** t.w - 1] : [];
  if (s.def || s.match || s.ss !== undefined || !s.items.length || all[0] === undefined || all[1] === undefined) return s;
  if (all[1] - all[0] + 1 >= 2 ** t.w && ['sig', 'loc'].includes(s.sel.k)) return s;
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

export function mountStatements(ctx) {
  const {
    name, S, e, fail, firstWrites, fit, formal, frameCtx, isMem, localName, nullVec, packVal, place, startWords, placeText, posExpr,
    sigName, truth, untabled, warn, wOf, wiredDrv
  } = ctx;

  // ---------------- statements
  function lvalue(L, ctx) {
    if (nullVec(L.t)) return { x: null, w: 0 };
    switch (L.k) {
      case 'sig': return { x: wiredDrv.get(L.sig)?.get(ctx.proc) ?? sigName.get(L.sig), w: wOf(L.sig.t) };
      case 'loc': {
        const fc = frameCtx(ctx, L);
        if (fc.subst?.has(L.i)) { const sb = fc.subst.get(L.i); if (sb.lv) return lvalue(sb.lv, sb.ctx); }
        return { x: localName(fc, L.i, L.t), w: wOf(L.t) };
      }
      case 'bit': {
        const b = lvalue(L.base, ctx);
        const p = L.index.k === 'c' ? bitpos(L.base.t, V.toNum(L.index.val)) : posExpr(L.base.t, L.index, ctx);
        return partOf(b, p, 1, p, L.index.t?.w);
      }
      case 'slice': { if (L.against) fail(L.against, L); const b = lvalue(L.base, ctx); return partOf(b, L.lo, L.t.w, `${L.lo + L.t.w - 1}:${L.lo}`); }
      case 'dslice': {
        const b = lvalue(L.base, ctx);
        const against = L.against ?? (L.dir && againstMessage(L.base, L.dir, ...(L.written ?? ['l', 'r'])));
        if (against) fail(against, L);
        if (L.left.k === 'c' && L.right.k === 'c') {
          const p1 = bitpos(L.base.t, V.toNum(L.left.val)), p2 = bitpos(L.base.t, V.toNum(L.right.val));
          return partOf(b, Math.min(p1, p2), L.t.w, `${Math.max(p1, p2)}:${Math.min(p1, p2)}`);
        }
        // (its lowest position is its right bound's, whatever its direction, #10632)
        const lo = posExpr(L.base.t, L.right, ctx), at = partOf(b, lo, L.t.w, `${lo} +: ${L.t.w}`, L.right.t?.w);
        return L.dyn ? { ...at, moving: { b, lo, len: e(lengthOf(L), ctx).x } } : at;
      }
      case 'pslice': {
        const b = lvalue(L.base, ctx);
        if (L.start.k === 'c') { const lo = psliceLo(L.base.t, V.toNum(L.start.val), L.t.w, L.dir); return partOf(b, lo, L.t.w, `${lo + L.t.w - 1}:${lo}`); }
        const st = posExpr(L.base.t, L.start, ctx);
        const up = (L.dir === '+') === !!L.base.t.desc;
        const lo = up ? st : `${b.of ? sized(st, L.start.t?.w) : st} - ${L.t.w - 1}`;
        return { ...partOf(b, lo, L.t.w, `${lo} +: ${L.t.w}`, L.start.t?.w), ...(b.of && { partly: partly(b, L, lo, up) }) };
      }
      case 'elem': {
        const P = place(L, ctx, true);
        if (!P) fail('assignment to an element of an array expression', L);
        // (a field, or an element inside a word: a part of it already)
        return { x: placeText(P), w: wOf(L.t), ...((P.off || P.offX || wOf(L.t) !== P.full) && { of: { base: P.base, full: P.full, off: P.off, offX: P.offX, terms: P.terms } }) };
      }
      case 'cat': {
        const parts = L.parts.map(p => lvalue(p, ctx)).filter(p => p.w > 0);
        if (parts.some(p => p.moving)) fail('a slice whose length is known at run time only among the targets of an aggregate cannot be synthesized', L);
        // (a part at a variable position: Yosys builds such a concatenation wrong, #10406; its parts written one by one)
        const each = parts.flatMap(p => p.each ?? [p]);
        return { x: `{${parts.map(p => p.x).join(', ')}}`, w: parts.reduce((s, p) => s + p.w, 0), each, apart: each.some(p => VARIABLE.test(p.x)) };
      }
      case 'aslice': return { x: null, w: L.t.len ? wOf(L.t) : 0, slice: true };   // (assigned word by word: arrayCopy)
      case 'daslice': fail('assignment to an array slice of non-constant bounds is not supported by the open synthesis', L); break;
      default: fail(`assignment target '${L.k}' not supported by synthesis`, L);
    }
    return null;
  }

  // a concatenation's parts written one by one (#10406), in its order; a blocking one's value kept first: it may read what
  // they write
  function writeApart(L, to, val, s, ctx, ind) {
    let out = '', from = val, at = L.w;
    const written = [];
    if (to === '=') {
      ({ name: from, text: out } = keep(ctx, val, L.w, ind));
    }
    for (const p of L.each) {
      const root = /^[\w$\\]+/.exec(p.x)[0], place = p.x.slice(root.length);
      if (to === '=' && written.some(n => (place.match(/[\w$\\]+/g) ?? []).includes(n))) fail('a concatenation assigned with an index that an earlier part of it assigns cannot be synthesized: assign the parts one by one', s);
      written.push(root);
      at -= p.w;
      out += write(p, to, `${p.w}'((${from}) >> ${at})`, ind);
    }
    return out;
  }

  const leave = mountLeave({ e, fail, fit, isMem, keep, localName, stmt, truth, untabled, warn, wOf });
  // mode: 'proc' | 'fn'; returns text. Control flow out of the middle of a block (return, exit,
  // next) becomes a flag that guards the rest of the block (synthesis needs structured code).
  function stmt(s, ctx, ind, mode, loop = null) {
    if (!s) return '';
    switch (s.k) {
      case 'blk': {
        let out = '';
        let guard = null;
        for (const x of s.stmts) {
          const t = stmt(x, ctx, guard ? `${ind}  ` : ind, mode, loop);
          if (!t) continue;
          out += guard ? `${ind}if (!(${guard})) begin\n${t}${ind}end\n` : t;
          if (!guard && leaves(x).size) guard = leaveFlags(ctx, loop);
        }
        return out;
      }
      case 'asg': {
        if (s.intra) fail('an intra-assignment delay cannot be synthesized', s);
        const L = lvalue(s.target, ctx);
        if (L.w === 0) return '';   // (a null array: nothing to assign)
        // a whole memory (array signal / variable) assigned: word by word; a record, or a word of a
        // memory of records / arrays (#10), is one vector
        const tgtT = s.target.t;
        if (isMem(tgtT) && (s.target.k === 'sig' || s.target.k === 'loc' || s.target.k === 'aslice')) return arrayCopy(s, ctx, ind);
        if (isMem(tgtT)) fail('assignment of an array to a part of an array', s);
        // an element written with its own value on one side (x[i] <= c ? v : x[i]): if (c) x[i] <= v, without
        // reading x[i] (a multiplexer of the whole vector: iwls05-spi's critical path); x[i] <= x[i]: nothing
        if (s.target.k !== 'cat' && (!s.nb || mode !== 'proc' || s.first || firstWrites.has(s))) {
          if (sameExpr(s.value, s.target)) return '';
          const keep = s.value.k === 'cond' && (sameExpr(s.value.b, s.target) ? 'b' : sameExpr(s.value.a, s.target) ? 'a' : null);
          if (keep) {
            const c = truth(s.value.c, ctx);
            const then = stmt({ ...s, value: keep === 'b' ? s.value.a : s.value.b, first: true }, ctx, `${ind}  `, mode, loop);
            return `${ind}if (${keep === 'b' ? c : `!(${c})`}) begin\n${then}${ind}end\n`;
          }
        }
        const v = e(s.value.dyn ? { ...s.value, whole: true } : s.value, ctx);
        const val = fit(v.x, v.w, v.s, L.w);   // (at its target's width; integers: their range's)
        const to = s.nb && mode === 'proc' ? '<=' : '=';
        if (ctx.keeps && to === '<=') return '';   // (a kept variable's own block, #10745)
        if (L.moving) return writeMoving(L, to, val, ctx, ind);
        return L.apart ? writeApart(L, to, val, s, ctx, ind) : write(L, to, val, ind);
      }
      case 'if': {   // (an elsif / else if chain written as one, in a loop: thousands of branches, #2577)
        const chain = [];
        for (let x = s; x?.k === 'if' && chain.length <= CHAIN_SPLIT; x = x.else) chain.push(x);
        if (chain.length > CHAIN_SPLIT) {   // (a long one: halved, #3374)
          const conds = [], bodies = [];
          for (; s?.k === 'if'; s = s.else) { const x = s; conds.push(truth(x.c, ctx)); bodies.push(i => stmt(x.then, ctx, i, mode, loop)); }
          const x = s;
          return splitChain(conds, bodies, x ? i => stmt(x, ctx, i, mode, loop) : null, ind);
        }
        let out = `${ind}if (${truth(s.c, ctx)}) begin\n${stmt(s.then, ctx, `${ind}  `, mode, loop)}`;
        for (s = s.else; s?.k === 'if'; s = s.else) out += `${ind}end else if (${truth(s.c, ctx)}) begin\n${stmt(s.then, ctx, `${ind}  `, mode, loop)}`;
        const el = s ? stmt(s, ctx, `${ind}  `, mode, loop) : '';
        return `${out}${ind}end${el ? ` else begin\n${el}${ind}end` : ''}\n`;
      }
      case 'case': {
        // (VHDL's case?: a choice with an X, a Z, a W or a U is `?=` to no value of the hardware's, and a wildcard of its
        // casex: left out, #9785)
        const never = (c) => c.k === 'c' && typeof c.val.x === 'bigint' && !!(c.val.x & ~(c.val.d || 0n));
        if (s.match) s = { ...s, items: s.items.map((it) => ({ ...it, choices: it.choices.filter((c) => c.range || !never(c)) })).filter((it) => it.choices.length) };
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
      }
      case 'forrange': return leave.forrange(overSpan(s), ctx, ind, mode, loop);
      case 'for': return leave.vlogFor(s, ctx, ind, mode, loop);
      case 'turns': return leave.ownTurns(s, ctx, ind, mode, loop);
      case 'exit': case 'next': return leave.exit(s, ctx, ind, loop);
      case 'ret': return leave.ret(s, ctx, ind, mode, loop);
      case 'null': case 'report': case 'textio': return '';   // (messages: not synthesized)
      // (an assertion: for the formal verification only, a VHDL note's a message; in a function, not checked)
      case 'assert':
        if (!formal || mode === 'fn' || s.sev === 'note' || ctx.keeps) return '';
        return `${ind}${s.form === 'assume' ? 'assume' : 'assert'} (${truth(s.c, ctx)});\n`;
      case 'task': return inlineTask(s, ctx, ind, mode, loop);
      case 'sys':
        if (/^\$(display|write|strobe|monitor|info|warning|error|fatal|finish|stop)/.test(s.name || '')) return '';
        fail(`'${s.name || s.k}' cannot be synthesized`, s);
        break;
      case 'delay': case 'wait': case 'event': case 'forever': case 'while': case 'repeat': case 'fork':
        fail(`'${s.k}' cannot be synthesized here (only one clock edge or sensitivity list per process)`, s);
        break;
      default: fail(`statement '${s.k}' not supported by synthesis`, s);
    }
    return '';
  }
  // a procedure call, inlined: in its body each parameter stands for the actual (an expression for
  // in parameters, the actual signal / variable for out and inout ones); its own variables get
  // names unique to this call
  let taskN = 0;
  function inlineTask(s, ctx, ind, mode, loop) {
    const f = s.fn;
    if (!f?.body) fail(`procedure ${s.name || ''} cannot be synthesized (no body)`, s);
    const left = leave.procedure(f, ctx, ind);   // (its returns, #10732)
    const sub = { proc: ctx.proc, keeps: ctx.keeps, fn: ctx.fn, locals: new Map(), base: `${ctx.base}_${(f.name || 'proc').replace(/[^\w]/g, '_')}${taskN++}`, flags: ctx.flags, subst: new Map(), parent: ctx, level: f.level, ret: left.ret };
    let pre = left.pre, post = '';
    // (an argument that is a variable of its own, copied in and out in the order of the arguments, #11893)
    const own = ownArguments(s, ctx.level ?? 0, { wOf, wired: x => !!wiredDrv.get(x)?.has(ctx.proc) }), outTargets = s.outTargets?.slice();
    f.params.forEach((p, k) => {
      if (p.alias) return;   // (a signal parameter: its actual itself, in the body, #10272)
      const a = s.args[k], out = s.outTargets?.[k];
      if (p.dir === 'in' || (!out && a)) {
        // in parameter: a copy (the procedure may assign its own copy)
        const v = e(a, ctx);
        const name = localName(sub, p.i, p.t);
        pre += `${ind}${name} = ${fit(v.x, v.w, v.s, wOf(p.t))};\n`;
      } else if (out && isMem(p.t) && opposed(p.t, out.t)) {
        // an array whose actual has the opposite direction (#10271): an array of its own, copied back turned (and in, an inout's)
        const own = { k: 'loc', i: p.i, t: p.t, lvl: f.level, name: p.name }, T = memWords(out, ctx, true), O = memWords(own, sub, true);
        if (!T) fail('assignment of an array to a part of an array', s);
        if (p.dir === 'inout') pre += copyWords(O, { ...memWords(out, ctx, false), from: out.t, to: p.t }, p.t.len, '=', ind, wOf);
        post += copyWords(T, { ...O, from: p.t, to: out.t }, p.t.len, '=', ind, wOf);
      } else if (own.has(k) && !isMem(p.t)) {
        const mine = outTargets[k] = { k: 'loc', i: `${sub.base}_${p.i}`, t: p.t, name: p.name };
        if (p.dir === 'inout') { const v = e(a, ctx); pre += `${ind}${localName(ctx, mine.i, p.t)} = ${fit(v.x, v.w, v.s, wOf(p.t))};\n`; }
        sub.subst.set(p.i, { lv: mine, rv: mine, ctx });
        post += stmt({ k: 'asg', target: out, value: mine, nb: p.sigNb || false, loc: s.loc }, ctx, ind, mode);
      } else if (out) sub.subst.set(p.i, { lv: out, rv: out, ctx });
    });
    const init0 = f.frameInit ? f.frameInit() : [];
    pre += leave.starts({ ...s, outTargets }, init0, ctx, ind, mode);
    const body = stmt(f.body, sub, ind, mode);
    // the procedure's own variables start at their declared values on every call
    const params = new Set(f.params.map(p => p.i));
    for (const [i, l] of sub.locals) {
      if (typeof i === 'number' && !params.has(i)) for (const x of startWords(l.name, init0[i], l.t)) pre += `${ind}${x}\n`;
    }
    (ctx.extraLocals ||= []).push(...sub.locals.values(), ...(sub.extraLocals || []));
    return pre + body + post;
  }

  // whole-array assignment (array signal <= constant or another array)
  // a memory (or a slice of one, #11) and its words: { name, off, len } for name[off + k]
  function memWords(n, ctx, lv) {
    if (n.k === 'sig') return { name: lv ? (wiredDrv.get(n.sig)?.get(ctx.proc) ?? sigName.get(n.sig)) : sigName.get(n.sig), off: 0, len: n.sig.t.len ?? (Array.isArray(n.sig.val) ? n.sig.val.length : 0) };
    if (n.k === 'loc') {
      const fc = frameCtx(ctx, n);
      if (fc.subst?.has(n.i)) { const sb = fc.subst.get(n.i); const sub = lv ? sb.lv : sb.rv; return sub ? memWords(sub, sb.ctx, lv) : null; }
      return { name: localName(fc, n.i, n.t), off: 0, len: n.t.len ?? 0 };
    }
    if (n.k === 'turn') { const b = memWords(n.a, ctx, lv); return b && !(b.words && opposed(n.a.t.elem, n.t.elem)) ? { ...b, from: n.a.t, to: n.t } : null; }
    if (n.k === 'bitsarr' && !lv) {   // (a vector's bits, #11320)
      const v = e(n.a, ctx), len = n.t.len;
      return { words: Array.from({ length: len }, (_, k) => `1'((${v.x}) >> ${n.t.desc ? k : len - 1 - k})`), off: 0, len };
    }
    if (n.k === 'acat') return catWords(n, wOf, p => { const v = e(p, ctx); return fit(v.x, v.w, v.s, wOf(n.t.elem)); }, p => memWords(p, ctx, false));
    if (n.k === 'c' && Array.isArray(n.val) && !lv) return { words: n.val.map(v => lit(packVal(v, n.t.elem), wOf(n.t.elem))), off: 0, len: n.val.length };
    if (n.k === 'aslice') { const b = memWords(n.base, ctx, lv); return b && { name: b.name, off: b.off + n.off, len: n.t.len }; }
    return null;
  }
  function arrayCopy(s, ctx, ind) {
    const T = memWords(s.target, ctx, true);
    if (!T) fail('assignment of an array to a part of an array', s);
    const et = s.target.t.elem || { w: 1 };
    const op = s.nb ? '<=' : '=';
    if (s.value.k === 'c' && Array.isArray(s.value.val)) {
      return s.value.val.slice(0, T.len).map((v, k) => `${ind}${T.name}[${T.off + k}] ${op} ${lit(packVal(v, et), wOf(et))};\n`).join('');
    }
    const S0 = memWords(s.value, ctx, false);
    if (!S0) fail('an array expression assigned to an array (only a constant, another array or a slice of one)', s);
    if (s.value.k === 'acat' && S0.len !== T.len) fail(`a concatenation of ${S0.len} elements assigned to an array of ${T.len}`, s);
    const words = Array.from({ length: T.len }, (_, k) => wordOf(S0, k, wOf));
    if (op === '<=' || !readsWritten(T, words)) return copyWords(T, { words, off: 0 }, T.len, op, ind, wOf);
    const kept = words.map(x => keep(ctx, x, wOf(et), ind));   // (its words read before any is written, #10456)
    return kept.map(k => k.text).join('') + copyWords(T, { words: kept.map(k => k.name), off: 0 }, T.len, op, ind, wOf);
  }

  return { stmt };
}

// Word k of the memory M (memWords), as the array it is copied to keeps it: name[off + k], or, of an array of the opposite
// direction (from, to: the two types, #10271), the word at the other end; an array in the word, its elements turned too
function wordOf(M, k, wOf) {
  const at = (a, b, j) => (a && !!a.desc !== !!b.desc ? a.len - 1 - j : j);
  const j = M.off + at(M.from, M.to, k), word = M.words ? M.words[j] : `${M.name}[${j}]`;
  const part = (a, b, off) => (opposed(a, b)
    ? `{${Array.from({ length: a.len }, (_, j) => part(a.elem, b.elem, off + at(a, b, a.len - 1 - j) * wOf(a.elem))).join(', ')}}`
    : `${word}[${off + wOf(a) - 1}:${off}]`);
  return opposed(M.from?.elem, M.to?.elem) ? part(M.from.elem, M.to.elem, 0) : word;
}
// whether one of the words assigned in order to the memory T reads one written before it (or T in another way, or a function)
const readsWritten = (T, words) => words.some((x, k) => k > 0 && (/[\w$]\(/.test(x)
  || (x.replaceAll(/([\w$\\.]+)\[(\d+)\]/g, (m, name, i) => (name === T.name && (i < T.off || i >= T.off + k) ? '' : m)).match(/[\w$\\.]+/g) ?? []).includes(T.name)));
// the words of an & of arrays and elements (#10396), from the lowest index: word(p) an element's, mem(p) an array's memWords
function catWords(n, wOf, word, mem) {
  const from = n.parts.map((p, k) => (n.rows[k] ? mem(p) : { words: [word(p)], off: 0 }));
  if (from.includes(null)) return null;
  const words = n.parts.flatMap((p, k) => {
    const part = Array.from({ length: n.rows[k] ? p.t.len : 1 }, (_, j) => wordOf(from[k], j, wOf));
    return n.rows[k] && p.t.desc ? part.reverse() : part;
  });
  return { words: n.t.desc ? words.reverse() : words, off: 0, len: words.length };
}
// the n words of the memory T (memWords) assigned M's
const copyWords = (T, M, n, op, ind, wOf) => Array.from({ length: n }, (_, k) => `${ind}${T.name}[${T.off + k}] ${op} ${wordOf(M, k, wOf)};\n`).join('');
