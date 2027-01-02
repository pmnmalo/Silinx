// A call whose function, or procedure, is one that Silinx does not call (#11989, #11990, #11991): the front end chooses among the
// declarations of a name by the kinds of the arguments, and takes the first one whose parameters look the same to it: a bit and a
// std_logic, two integer types, two functions that differ in their result alone. The type pass (core/vhdl-types.js) knows which one
// VHDL calls (IEEE 1076-1993, 2.3 and 10.5): when it is another, the call is an error, not a wrong value with no word. Isomorphic.
//
//   new Called(pass)   .settle(e, type, scope)   e where a value of `type` is wanted (null: not known), its calls looked at
//                      .procedure(p, args, found, fns, scope)   p a procedure's call, `found` those of `fns` that take it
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

/** Whether an expression names one of `names`, a call's, a function's with no arguments or an operator's. */
function holds(e, names) {
  if (!e || typeof e !== 'object') return false;
  if (Array.isArray(e)) return e.some(x => holds(x, names));
  if ((e.k === 'id' || e.k === 'sel') && names.has(e.n)) return true;
  if (e.o && names.has(`"${e.o}"`)) return true;   // (an operator of the design's own, #12114)
  for (const key of ['p', 'e', 'first', 'ops', 'args', 'items']) if (e[key] && holds(e[key], names)) return true;
  return false;
}

export class Called {
  constructor(pass) {
    this.pass = pass;
    this.declared = new Map();   // name -> its declarations read, a package's too
    this.message = false;   // a report's message is being read
    this.several = new Set();   // the names with two or more that are not one, a design's among them, and the design's operators: alone looked at
  }
  /** A subprogram's declaration read (core/vhdl-types-scope.js). */
  add(f) {
    const all = this.declared.get(f.name) ?? [];
    if (!this.several.has(f.name) && ((f.file && f.name.startsWith('"')) || all.some(g => (f.file || g.file) && !homographs(f, g)))) this.several.add(f.name);
    all.push(f);
    this.declared.set(f.name, all);
  }

  /** The one that the front end calls in place of f, or null: the first of the design's that looks the same for these arguments. */
  instead(f, fns, args, scope) {
    const { pass } = this, pairs = pass.associate(f, args);
    if (!pairs || fns.length < 2) return null;
    // (a vector's literal, with no type of its own, #12047: the front end has it of an unsigned first, or, in a report's message, of the first vector declared)
    const lits = pairs.map(([p, a]) => (VECTOR.test(p.t.name) || (ownArray(p.t) && isLogic(p.t.elem)) ? this.literal(a.e, scope) : null));
    const literal = (kind, t, e, strict) => goes(pass.value(e, scope), t) && (kind === 'aggregate' ? VECTOR.test(t.name) || (ownArray(t) && isLogic(t.elem)) : kind === 'text' ? VECTOR.test(t.name) : (strict ? /^unsigned$/ : VECTOR).test(t.name));
    // (an & of vectors that is an array of them in VHDL, #12067: the front end has it of a vector before)
    const rows = pairs.map(([p, a]) => joined(a.e) && ownArray(p.t) && !isLogic(p.t.elem));
    const vector = rows.includes(true) && fns.find(g => g.file && pass.associate(g, args)?.every(([p, a], k) => (rows[k] ? VECTOR.test(p.t.name) || p.t === pairs[k][0].t : goes(pass.value(a.e, scope), p.t))) && pass.associate(g, args).some(([p], k) => rows[k] && VECTOR.test(p.t.name)));
    if (vector) return vector;
    const several = rows.includes(true) ? fns.filter(g => g.file && pass.associate(g, args)?.every(([p, a], k) => (rows[k] ? ownArray(p.t) : goes(pass.value(a.e, scope), p.t)))) : [];
    if (several.length > 1) { const last = fns.findLast(g => g.file); return last === f ? null : last; }
    const takes = (g, strict, last, kind) => g.file && (() => {
      const own = pass.associate(g, args);
      return own && own.length === pairs.length && own.every(([p, a], k) => (lits[k] ? literal(lits[k], p.t, a.e, strict) || (last && joined(a.e) && ownArray(p.t))
        : alike(p.t, pairs[k][0].t, joined(a.e)) || (kind && VECTOR.test(p.t.name) && VECTOR.test(pairs[k][0].t.name)) || (logicChar(a.e) && ofChar(p.t) && ofChar(pairs[k][0].t))));
    })();
    const taken = strict => fns.find(g => takes(g, strict));
    // (then one that takes them by kind alone, any vector; what none takes: the one that has it as an array of the design's own, when it is the only one, or the last declared)
    const late = () => { const it = fns.filter(g => takes(g, false, true)); return it.length === 1 ? it[0] : fns.findLast(g => g.file); };
    const first = taken(true) ?? (lits.some(Boolean) ? taken(false) ?? fns.find(g => takes(g, false, false, true)) ?? late() : null) ?? (f.file || (PACKAGE_OVERLOADED.has(f.name) && !args.some(a => a.f)) ? null : fns.find(g => g.file));   // (a package's not known by its types: the design's hides it)
    return first && first !== f && !homographs(first, f) ? first : null;
  }
  /** What vector's literal that says no type e is: 'bits', "010" or an & of bits ('text' in a report's message, where the
   *  front end keeps a string's characters), an 'aggregate' of bits; or null. */
  literal(e, scope) {
    while (e?.k === 'paren') e = e.e;
    const bit = x => this.pass.value(x, scope).every(t => isLogic(t) || t.name === 'character');
    if (e?.k === 'str') return this.message ? 'text' : 'bits';
    if (e?.k === 'bits') return 'bits';
    if (e?.k === 'agg') return e.items.length > 1 && e.items.every(i => !i.ch?.includes('others') && bit(i.e)) ? 'aggregate' : null;
    if (!joined(e)) return null;
    const parts = [e.first, ...e.ops.map(o => o.e)].map(x => (bit(x) ? 'bits' : this.literal(x, scope)));
    return parts.some(x => !x || x === 'aggregate') ? null : parts.includes('text') ? 'text' : 'bits';
  }
  /** A literal of more than one enumeration, `idle`: the front end chooses by the type wanted of the call then, or says that it cannot (#12047). */
  shared(x, scope) {
    let e = x;
    while (e?.k === 'paren') e = e.e;
    if (e?.k === 'call') return e.args.some(a => this.shared(a.e, scope)) && this.pass.den(e.p, scope).fns?.filter(g => g.file).length > 1;   // (one call in another: of the design's own, the front end's choice)
    const fns = e?.k === 'id' ? this.pass.den(e, scope).fns : null;
    return fns?.length > 1 && fns.every(d => d.d === 'lit');
  }
  /** An & given to a function whose result is an array of the design's own: the front end takes the one that gives the array wanted (#12067). */
  joins(f, fns, args, scope) {
    if ((this.pass.associate(f, args) ?? []).some(([p, a]) => ownArray(p.t) && !joined(a.e) && this.literal(a.e, scope))) return false;
    return !!f.ret && ownArray(f.ret) && args.some(a => joined(a.e)) && fns.filter(g => g.ret && alike(g.ret, f.ret, !g.ret.name) && this.pass.matches(g, args, scope)).length === 1;
  }
  report(e, f, fns, args, scope) {
    const own = (this.pass.associate(f, args) ?? []).some(([p, a]) => ownArray(p.t) && this.literal(a.e, scope));   // (the front end has no literal of the design's own array)
    if ((!own && args.some(a => this.shared(a.e, scope))) || this.joins(f, fns, args, scope)) return;
    const g = this.instead(f, fns, args, scope);
    if (g) this.pass.once('other-overload', e, { called: f, first: g, here: this.pass.file });
  }

  procedure(p, args, found, fns, scope) {
    const own = this.apart(found);
    if (own.length === 1) this.report(p, own[0], fns, args, scope);
  }
  /** The declarations with no two of one signature: the inner one hides the other, a body's is its declaration's. */
  apart(fns) { return fns.filter((f, k) => !fns.slice(0, k).some(g => g === f || homographs(g, f))); }

  settle(e, t, scope) {
    if (!this.several.size || t?.kind === 'any' || !holds(e, this.several)) return;
    const { pass } = this;
    switch (e.k) {
      case 'paren': this.settle(e.e, t, scope); return;
      case 'un': case 'chain': {
        if (t) pass.operatorWanted(e, t, scope);
        const parts = e.k === 'un' ? [e.e] : [before(e), e.ops.at(-1).e], o = e.k === 'un' ? e.o : e.ops.at(-1).o;
        parts.forEach((x, k) => { if (holds(x, this.several)) this.settle(x, this.operand(o, parts, k, t, scope), scope); });
        return;
      }
      case 'attr': { const of = pass.den(e.p, scope).type; for (const a of e.args) if (a.e && !pass.isRange(a.e, scope)) this.settle(a.e, (e.a !== 'val' && e.a !== 'value' && of) || null, scope); return; }
      case 'sel': if (!pass.den(e, scope).fns) { this.settle(e.p, null, scope); return; } break;
      case 'id': case 'call': break;
      case 'agg': this.elements(e, t, scope); return;
      default: return;   // (a qualified expression, where its own type is wanted: expect)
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
    this.report(e, fit[0], fns, args, scope);
    const pairs = pass.associate(fit[0], args);
    each(k => pairs?.find(([, a]) => a === args[k])?.[0].t ?? null);
  }
  /** The elements of an aggregate of type t, an argument of an overloaded function (#12077). */
  elements(e, t, scope) {
    const { pass } = this, fields = t?.kind === 'record' && [...t.fields.values()];
    const of = (it, k) => (fields ? (it.ch ? t.fields.get(it.ch.find(c => c.k === 'id')?.n) : fields[k]) : t?.kind === 'array' && t.index.length === 1 ? t.elem : null);
    e.items.forEach((it, k) => { const el = of(it, k); if (el && !pass.isRange(it.e, scope) && (it.e.k === 'agg' || goes(pass.value(it.e, scope), el))) this.settle(it.e, el, scope); });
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
