// A call whose function, or procedure, is one that Silinx does not call (#11989, #11990, #11991): the front end chooses among the
// declarations of a name by the kinds of the arguments, and takes the first one whose parameters look the same to it: a bit and a
// std_logic, two integer types, two functions that differ in their result alone. The type pass (core/vhdl-types.js) knows which one
// VHDL calls (IEEE 1076-1993, 2.3 and 10.5): when it is another, the call is an error, not a wrong value with no word. Isomorphic.
//
//   new Called(pass)   .settle(e, type, scope)   e where a value of `type` is wanted (null: not known), its calls looked at
//                      .procedure(p, args, found, fns)   p a procedure's call, `found` those of `fns` that take it
import { goes, isAny, unify } from './vhdl-types-ops.js';
import { PACKAGE_OVERLOADED } from '../packages/silinx-hdl/src/vhdl-overloaded.js';
import { before } from './vhdl-types-width.js';

const isLogic = t => t.kind === 'enum' && (t.logic || t.name === 'bit');
const VECTOR = /^(std_u?logic_vector|bit_vector|(un)?signed|string)$/;
const ownArray = t => t.kind === 'array' && !VECTOR.test(t.name);
/** What & makes: an array with no type's name in the front end, which takes one whose elements look the same (a slice is of its array's type, #12023). */
const joined = e => (e?.k === 'paren' ? joined(e.e) : e?.k === 'chain' && e.ops[0].o === '&');
/** A character literal of a std_logic's, 'Z', or character'('Z'): the front end has it fit a character, a std_logic and a bit alike. */
const logicChar = e => { while (e?.k === 'paren' || (e?.k === 'qual' && e.p.n === 'character')) e = e.e; return e?.k === 'char' && /^'?[UX01ZWLH-]'?$/i.test(e.v); };
const ofChar = t => isLogic(t) || t.name === 'character';
/** Whether the front end takes two parameters' types for one: its own choice is by kind, sign and name (pickOverload, #72, #10477). */
const alike = (a, b, loose) => a === b || (isLogic(a) && isLogic(b)) || ((a.kind === 'int' || a.kind === 'real') && a.kind === b.kind)
  || (loose && ownArray(a) && ownArray(b) && alike(a.elem, b.elem));
const homographs = (f, g) => f.ret === g.ret && f.params.length === g.params.length && f.params.every((p, k) => p.t === g.params[k].t);

/** Whether an expression names one of `names`, a call's or a function's with no arguments. */
function holds(e, names) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(x => holds(x, names));
  if ((e.k === 'id' || e.k === 'sel') && names.has(e.n)) return true;
  for (const key of ['p', 'e', 'first', 'ops', 'args']) if (e[key] && holds(e[key], names)) return true;
  return false;
}

export class Called {
  constructor(pass) {
    this.pass = pass;
    this.declared = new Map();   // name -> its declarations read, a package's too
    this.several = new Set();   // the names with two or more that are not one, a design's among them: alone looked at
  }
  /** A subprogram's declaration read (core/vhdl-types-scope.js). */
  add(f) {
    const all = this.declared.get(f.name) ?? [];
    if (!this.several.has(f.name) && all.some(g => (f.file || g.file) && !homographs(f, g))) this.several.add(f.name);
    all.push(f);
    this.declared.set(f.name, all);
  }

  /** The one that the front end calls in place of f, or null: the first of the design's that looks the same for these arguments. */
  instead(f, fns, args) {
    const { pass } = this, pairs = pass.associate(f, args);
    if (!pairs || fns.length < 2) return null;
    const first = fns.find(g => g.file && (() => {
      const own = pass.associate(g, args);
      return own && own.length === pairs.length && own.every(([p, a], k) => alike(p.t, pairs[k][0].t, joined(a.e)) || (logicChar(a.e) && ofChar(p.t) && ofChar(pairs[k][0].t)));
    })()) ?? (f.file || (PACKAGE_OVERLOADED.has(f.name) && !args.some(a => a.f)) ? null : fns.find(g => g.file));   // (a package's not known by its types: the design's hides it)
    return first && first !== f && !homographs(first, f) ? first : null;
  }
  report(e, f, fns, args) {
    const g = this.instead(f, fns, args);
    if (g) this.pass.once('other-overload', e, { called: f, first: g, here: this.pass.file });
  }

  procedure(p, args, found, fns) {
    const own = this.apart(found);
    if (own.length === 1) this.report(p, own[0], fns, args);
  }
  /** The declarations with no two of one signature: the inner one hides the other, a body's is its declaration's. */
  apart(fns) { return fns.filter((f, k) => !fns.slice(0, k).some(g => g === f || homographs(g, f))); }

  settle(e, t, scope) {
    if (!this.several.size || t?.kind === 'any' || !holds(e, this.several)) return;
    const { pass } = this;
    switch (e.k) {
      case 'paren': this.settle(e.e, t, scope); return;
      case 'un': case 'chain': {
        const parts = e.k === 'un' ? [e.e] : [before(e), e.ops.at(-1).e], o = e.k === 'un' ? e.o : e.ops.at(-1).o;
        parts.forEach((x, k) => { if (holds(x, this.several)) this.settle(x, this.operand(o, parts, k, t, scope), scope); });
        return;
      }
      case 'attr': { const of = pass.den(e.p, scope).type; for (const a of e.args) if (a.e && !pass.isRange(a.e, scope)) this.settle(a.e, (e.a !== 'val' && e.a !== 'value' && of) || null, scope); return; }
      case 'sel': if (!pass.den(e, scope).fns) { this.settle(e.p, null, scope); return; } break;
      case 'id': case 'call': break;
      default: return;   // (an aggregate's elements and a qualified expression: each where its own type is wanted, expect)
    }
    const args = e.k === 'call' ? e.args : [], den = pass.den(e.k === 'call' ? e.p : e, scope);
    const each = to => args.forEach((a, k) => { if (a.e && !pass.isRange(a.e, scope)) this.settle(a.e, to(k), scope); });
    if (!den.fns) {
      // (an index or a slice, a conversion)
      if (den.value) { this.settle(e.p, null, scope); const of = den.value.length === 1 && den.value[0].kind === 'array' ? den.value[0] : null; each(k => of?.index[k] ?? null); } else each(() => null);
      return;
    }
    const fns = den.fns.filter(f => f.d === 'fn' && f.ret), fit = this.apart(fns.filter(f => (!t || unify(f.ret, t)) && pass.matches(f, args, scope)));
    if (fit.length !== 1) { each(() => null); return; }
    this.report(e, fit[0], fns, args);
    const pairs = pass.associate(fit[0], args);
    each(k => pairs?.find(([, a]) => a === args[k])?.[0].t ?? null);
  }
  /** The one type of an operator's k-th operand with which the operator gives a t (any, when null); null: none, or several. */
  operand(o, parts, k, t, scope) {
    const { pass } = this, sets = parts.map(x => pass.value(x, scope)), fns = pass.operatorsOf(o, parts.length, scope);
    if (sets.some(isAny)) return null;
    const gives = r => !t || unify(r, t);
    const own = pass.predefined, made = a => (parts.length === 1 ? own.unary(o, a) : sets[1 - k].flatMap(b => (k ? own.binary(o, b, a) : own.binary(o, a, b))));
    const able = sets[k].filter(a => made(a).some(gives) || fns.some(f => gives(f.ret) && f.params.every((p, i) => goes(i === k ? [a] : sets[i], p.t))));
    return able.length === 1 ? able[0] : null;
  }
  /** The selector of a case or a with … select: of the type its choices are. */
  selector(e, alts, scope) {
    const { pass } = this;
    if (!this.several.size || !holds(e, this.several)) return;
    const able = pass.value(e, scope).filter(t => alts.every(a => a.ch.every(c => c.k === 'others' || goes(pass.rangeTypes(c, scope), t))));
    this.settle(e, able.length === 1 ? able[0] : null, scope);
  }
}
