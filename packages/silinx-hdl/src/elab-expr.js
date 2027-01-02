// Elaboration of expressions (#405: out of elaborate.js): an IR expression bound into an executable node (see the
// node kinds in elaborate.js's header): names resolved through the scopes (hierarchical ones too), operators typed and
// sized for Verilog and VHDL, slices, fields and packed elements, conversions, the built-in subprograms, function calls
// with their overloads and defaults, std.textio. elaborate.js imports bindExpr and the rest from here; this module
// takes the types, scopes and binders it needs from elaborate.js (the two only call each other: they load in either
// order).
import { bindBlock } from './elab-stmt.js';
import { markOutside } from './elab-turns.js';
import * as V from './values.js';
import { weakTold } from './interp-weak.js';
import { edgeOperand, partOf, walk, watched } from './bound-walk.js';
import { SimError, againstMessage, evalE, strToVal, bitpos, locFrame } from './interp.js';
import { dashBits, mapBits, weakBits } from './vhdl/parser.js';
import { MAX_ELEMENTS } from './util.js';
import {
  BIT, BOOL, CHAR, ElabError, INT, PHYS, REAL, STR, TIME, charConst, constOf, ctxSize, defaultValue, diag, elabType,
  enumChar, evalRange, exprText, fold, isConstNode, locNode, newSignal, packageScope, probeCtx, scalarBounds, stdTypeName, strVec, vecT, vsize,
} from './elaborate.js';
import { argType, arrayConcat, bindBuiltin, bindCall, bindVlogCall, compareStrings, given, isChar, isText, joins, openText, ownVector, positional, sameType, stringOf, svMethod, textAggregate, turnTo, vectorRule } from './elab-call.js';
import { packageCall } from './vhdl-overloaded.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { ofPrefix, ownAttr, ownIndex, ownSlice, withOwn } from './elab-length.js';
export { ofPrefix } from './elab-length.js';
import { divisionByInteger } from './elab-division.js';
import { noteBounds, ofElements, settled } from './elab-bounds.js';
import { positionAttr, positionOf } from './elab-position.js';
import { besideType, boundType, conditionType, elementType, enumOf, literalAlias, indexOf, literalNode, operandType, pairType, sharedLiteral, wantedOf, wholeType } from './elab-literal.js';
import { asSigned, besideEach, besideSigned, bitOf, castSlice, concatNode, cutInteger, equalLengths, hasLength, lengthOf, lengthsDiffer, looseOf, markOf, mixedSign, namesNone, oneMoving, openSigned, orderedArrays, signedPair, toArray, toRecord, withLength } from './elab-sign.js';
import { bindAggregate } from './elab-aggregate.js';
import { packedElem, packedSlice, partNode } from './elab-packed.js';
export { packedElem, partNode } from './elab-packed.js';
export { BUILTIN_SUBPROGRAMS, TEXTIO_PROCS, aggregateParamType, bindTextio, boundFunction, checkCallNesting, pickOverload, positional } from './elab-call.js';

const ARITH = new Set(['+', '-', '*', '/', '%', 'mod', 'rem', '**']);
const BITWISE = new Set(['&', '|', '^', '~^', 'nand', 'nor']);
const CMP = new Set(['==', '!=', '===', '!==', '<', '<=', '>', '>=']);
const SHIFT = new Set(['<<', '>>', '<<<', '>>>', 'rol', 'ror']);

function lookupOrErr(E, name, loc) {
  return lookupScoped(E, name, loc);
}

/** name's entry in E's scope; else, written p::x or T::x (#8665): package p's x (uvm_pkg::UVM_FATAL in uvm_pkg's own
 *  macros), or a static member of the class type T names (a type parameter, Tregistry::get(), or a typedef). */
export function lookupScoped(E, name, loc) {
  const e = E.sc.lookup(name);
  const q = !e && name.includes('::') ? name.split('::') : null;
  if (q?.length !== 2) return e ?? null;
  if (E.ctx?.lib?.packages?.has(q[0])) return packageScope(E.ctx, q[0], E.file, loc)?.lookup(q[1]) ?? null;
  const t = E.sc.lookup(q[0]);
  const cls = t?.kind === 'type' && t.t?.kind === 'class' ? t.t.cls : null;
  for (let c = cls; c; c = c.base) { const m = c.methods.get(q[1]) ?? c.statics.get(q[1]); if (m && (m.static || m.kind === 'sprop')) return m; }
  return null;
}

// VHDL subprogram alias: the alias name stands for the subprogram (a user subprogram: the same
// entry; a built-in one: calls are redirected to its name)
export function defSubAlias(E, name, target, result) {
  const te = E.sc.lookup(target);
  if (te?.lits) return void E.sc.def(name, literalAlias(E, te, result));   // (#11944)
  E.sc.def(name, te && (te.kind === 'func' || te.kind === 'subalias') ? te : { kind: 'subalias', target });
}

function refNode(E, entry, name) {
  switch (entry.kind) {
    case 'sig': return { k: 'sig', sig: entry.sig, t: entry.t || entry.sig.t, name };
    case 'const': return { k: 'c', val: entry.val, t: entry.t, name, ...(entry.turn && { turn: true }) };
    case 'loc': return entry.own ? withOwn(E, locNode(E, entry, name), entry.own, name) : locNode(E, entry, name);
    case 'alias': return entry.rv;   // VHDL signal parameter: the actual signal itself
    case 'prop': case 'sprop': return svClasses(ElabError).propRef(E, entry, name, E.at);   // (a class's property in its method, C::x, #8804)
    case 'super': return svClasses(ElabError).superRef(E, entry);   // (this, as its base class)
    case 'clocking': return svClasses(ElabError).clockingRef(entry);   // (a clocking block, #8836)
    case 'node': return entry.node;   // (a value bound to its node: a constraint's object, this, #8665)
  }
  return null;
}

// a time literal's value (IEEE 1800-2017 5.8): in the scope's time unit, rounded to its precision (in ps, as theirs)
const PS = Object.freeze({ __proto__: null, s: 1e12, ms: 1e9, us: 1e6, ns: 1e3, ps: 1, fs: 1e-3 });   // (no prototype: read by a key of the source, #9068)
function timeLiteral(E, e) {
  const prec = E.timePrec ?? E.timeUnit;
  return Math.round(e.value * PS[e.unit] / prec) * prec / E.timeUnit;
}

export function bindExpr(E, e, expect = null, loc) {
  if (e.spec) return bindExpr(...svClasses(ElabError, loc).specScope(E, e, loc), expect, loc);   // (C #(…)::m, #8665)
  // (SystemVerilog's dynamic arrays and queues, #8782: $ in a queue's index, {…} and new[] where one is expected)
  // (a queue's $, new[], '{…} or {…} as a queue: sv-queue.js's, loaded with the classes, #9074)
  const qn = E.lang === 'verilog' && queueHook(E, e, expect) ? svClasses(ElabError, e.loc || loc).bindQueueExpr(E, e, expect, e.loc || loc) : undefined;
  if (qn) return qn;
  if (E.lang === 'vhdl' && isText(e, expect)) e = textAggregate(e, expect, e.loc || loc);   // (an array of std_logic's "0110", #11311)
  if (expect?.kind === 'positions') return positionOf(expect, e, t => bindExpr(E, e, t, loc), { BIT, BOOL, INT, fold });   // (#12070)
  const n = bindExpr0(E, e, expect, loc);
  if (E.lang === 'vhdl') noteBounds(E, e, n);
  // (an integral value where a SystemVerilog string is expected, {3{"ab"}}, 8'h41: its text, #8782)
  if (expect?.kind === 'str' && E.lang === 'verilog' && (n.t.kind === 'logic' || n.t.kind === 'int')) return stringOf(n);
  return expect ? turnTo(n, expect) : n;   // (its elements left to right, #10271)
}

/** e bound where type t takes its value, as an assignment's (an element of an array, a property, a queue's push): sized
 *  by t in Verilog; t null: by its own operands (#9285). */
export function bindTo(E, e, t, loc) {
  const n = bindExpr(E, e, t, loc);
  if (E.lang === 'verilog') ctxSize(n, t?.w || n.t?.w);
  return n;
}

// the expressions sv-queue.js's bindQueueExpr binds (the others never load it: plain Verilog's, #9074)
const queueHook = (E, e, expect) => (e.op === 'ref' && e.name === '$' && E.dollar) || (e.op === 'new' && e.size) || e.op === 'pattern' ||
  (e.op === 'concat' && expect?.kind === 'queue');
function bindExpr0(E, e, expect, loc) {
  loc = e.loc || loc;
  switch (e.op) {
    case 'lit': {
      if (E.lang === 'vhdl' && expect && expect.char && e.scalar && e.ch) return charConst(e.ch);
      if (E.lang === 'vhdl' && expect && expect.kind === 'enum' && e.scalar && e.ch) { const c = enumChar(expect, e.ch); if (c) return c; }
      if (E.lang === 'vhdl' && expect && expect.kind === 'str' && e.text !== undefined) return { k: 'str', value: e.text, t: STR };
      if (E.lang === 'vhdl' && expect && expect.kind === 'str' && !e.scalar && /^[01]+$/.test(e.bits)) return { k: 'str', value: e.bits, t: STR };
      // (a VHDL std_logic literal's L H W: its weak bits, #3926; its -, #9708)
      const lt = E.lang === 'vhdl' ? e.ch ?? e.text : undefined;
      const val = lt ? V.weak(V.fromBits(e.bits, !!e.signed), weakBits(lt), dashBits(lt)) : V.fromBits(e.bits, !!e.signed);
      const t = e.scalar ? BIT : vecT(val.w, !!e.signed);
      if (E.lang === 'verilog' && e.sized === false && /^[xz]/.test(e.bits)) return { k: 'c', val, t, xext: e.bits[0] };
      if (E.lang === 'vhdl' && e.scalar && expect && expect.kind === 'logic' && expect.w > 1 && !expect.unconstrained) {
        // e.g. assigning '0' where a vector is expected is an error in VHDL; be lenient and extend
        return { k: 'c', val: V.resize(val, expect.w), t: expect };
      }
      if (E.lang === 'vhdl' && !e.scalar && e.sized) return { k: 'c', val, t, strText: e.text ?? e.bits };
      return { k: 'c', val, t };
    }
    case 'int': {
      const b = BigInt(e.value);
      if (E.lang === 'vhdl') return { k: 'c', val: V.mk(32, BigInt.asUintN(32, b), 0n, true), t: INT };
      let w = 32;
      while ((b >= 0n ? b >= 1n << BigInt(w - 1) : -b > 1n << BigInt(w - 1))) w += 32;
      // (neg: a negated literal, its value again at a wider context's width, ctxSize)
      return { k: 'c', val: V.mk(w, BigInt.asUintN(w, b), 0n, true), t: w === 32 ? INT : vecT(w, true), ...(e.neg ? { neg: b } : {}) };
    }
    case 'real': return { k: 'c', val: V.real(e.value), t: REAL };
    case 'time': return { k: 'c', val: V.real(timeLiteral(E, e)), t: REAL };   // (10ns: in the time unit, #8665)
    case 'phys': {
      const ps = Math.round(e.value * (PHYS[e.unit] ?? 1));
      return { k: 'c', val: V.fromInt(ps, 64, true), t: TIME };
    }
    case 'str': {
      if (E.lang === 'verilog' && expect && expect.kind === 'logic') return { k: 'c', val: strToVal(e.value), t: vecT(Math.max(8, e.value.length * 8)) };
      if (E.lang === 'vhdl' && e.char && expect && expect.char) return charConst(e.value);
      if (E.lang === 'vhdl' && e.char && expect && expect.kind === 'enum') { const c = enumChar(expect, e.value); if (c) return c; }
      // a string where a vector is expected: std_logic characters only (XST rejects "1020X01Q")
      if (E.lang === 'vhdl' && expect && expect.kind === 'logic' && !e.char) {
        const wrong = [...e.value].find(c => !/^[01uxzwlh-]$/i.test(c));
        if (wrong !== undefined) throw new ElabError(`'${wrong}' is not a std_logic value (in the string "${e.value}")`, loc);
        return strAsLogic({ k: 'str', value: e.value, t: STR }, { t: expect });
      }
      return { k: 'str', value: e.value, t: STR };
    }
    case 'fill': {
      const w = expect ? expect.w : 1;
      const bit = e.bit;
      // ('0 '1 'x 'z: in a context-determined expression the fill extends to the context width)
      return { k: 'c', val: V.fromBits(bit.repeat(w)), t: expect || BIT, fillBit: bit };
    }
    case 'bound': return e.node;   // (an operand already bound: a method's object, #8804)
    case 'new': return svClasses(ElabError, loc).newNode(E, e, expect, loc);   // (a class's object, #8804)
    case 'stream': return svClasses(ElabError, loc).bindStream(E, e, expect, loc);   // ({<< …}, #8665)
    case 'ref': {
      if (E.lang === 'verilog' && e.name === 'null' && !E.sc.lookup('null')) return { k: 'c', val: V.NULL_H, t: svClasses(ElabError, loc).NULL_T };
      const entry = e.pkg ? packageScope(E.ctx, e.pkg, E.file, loc, E)?.lookup(e.name) : lookupOrErr(E, e.name, loc);
      if (entry?.kind === 'subalias') return bindExpr0(E, { ...e, name: entry.target }, expect, loc);
      if (entry) {
        const n = entry.lits ? literalNode(entry, e.name, expect, e.pkg, loc) : refNode(E, entry, e.name);   // (#11944)
        if (n) return expect?.kind === 'logic' ? strVec(E, n) : n;
        if (entry.kind === 'func') return bindCall(E, entry, [], e.name, loc);
        if (entry.kind === 'type') throw new ElabError(`type '${e.name}' used as a value`, loc);
      }
      if (e.pkg) throw notDeclared(e.name, loc);
      if (E.lang === 'vhdl' && e.name === 'now') return { k: 'now', t: TIME, unit: 1 };
      if (!entry && E.lang === 'verilog' && (e.path || e.name.includes('.'))) {
        // (a method called with no parentheses, q.size or a.unique_index, #8782)
        const sm = svMethod(E, e.name, [], loc, e.path);
        if (sm?.method) return sm.call(false);   // (a class's, h.get, #8804)
        if (sm && !sm.assign && !sm.stmt) return sm.node;
        const r = hierResolve(E, e.name, e.path, loc);
        if (r?.node) return r.node;
        if (r?.entry) {
          const n = refNode(E, r.entry, e.name);
          if (n) return n;
          if (r.entry.kind === 'func') return bindCall(E, r.entry, [], e.name, loc);
        }
      }
      if (E.implicitNets && E.lang === 'verilog' && E.inst && !e.name.includes('.')) {
        diag(E, `implicit net '${e.name}' (declare it with 'wire')`, loc, 'warning');
        const sig = newSignal(E, E.prefix + e.name, BIT, V.allZ(1), 'signal', loc); sig.netZ = true;   // (z while nothing drives it, #11112)
        E.sc.def(e.name, { kind: 'sig', sig, t: BIT });
        return { k: 'sig', sig, t: BIT, name: e.name };
      }
      if (e.name.includes('.')) {
        // a signal of a generate block of this instance (blk[2].t)
        const gs = E.inst.signals.find(x => x.name === E.prefix + e.name) || E.inst.signals.find(x => x.name === e.name);
        if (gs) return { k: 'sig', sig: gs, t: gs.t, name: e.name };
        const hs = hierLookup(E, e.name);
        if (hs) return hs.k === 'xloc' ? { ...hs, loc } : hs;
      }
      throw notDeclared(e.name, loc);
    }
    case 'index': {
      const base = strVec(E, bindExpr(E, e.base, null, loc));
      return fold(indexNode(E, base, e.index, loc));
    }
    case 'slice': {
      const base = strVec(E, bindExpr(E, e.base, null, loc));
      return fold(sliceNode(E, base, e.left, e.right, loc, e.dir));
    }
    case 'pslice': {
      const base = strVec(E, bindExpr(E, e.base, null, loc));
      const w = V.toNum(constOf(E, bindExpr(E, e.width), loc));
      return fold(partNode(E, base, vsize(E, bindExpr(E, e.start, null, loc)), e.dir, w, loc));
    }
    case 'apply': return bindApply(E, e, expect, loc);
    case 'call': return bindVlogCall(E, e, expect, loc);
    case 'concat': {
      // (one with named choices beside &: a vector of its choices' length, #11696)
      const named = p => E.lang === 'vhdl' && p.op === 'aggregate' && expect?.kind !== 'array' && p.items.some(i => i.choices);
      const el = elementType(E, e, expect, loc);
      let parts = e.parts.map(p => bindExpr(E, p, named(p) ? { ...vecT(0), unconstrained: true } : sharedLiteral(E, p) ? el : null, loc)), rows = arrayConcat(E, e, parts, expect, loc);
      if (rows) return rows; else if (E.lang === 'vhdl' && (expect?.kind === 'str' || parts.some(p => p.t.kind === 'str' || p.t.char))) {
        // "ab" & "-" & 'c': the string literals made of std_logic characters are strings here
        parts = parts.map((p, k) => (p.k === 'c' && p.t.kind === 'logic' && !p.src && (p.strText !== undefined || e.parts[k].ch)
          ? { k: 'str', value: p.strText ?? e.parts[k].ch, t: STR } : p));
        return { k: 'strcat', parts, t: STR };
      }
      // (a SystemVerilog string among them, #8782: text, every other part's value made text)
      if (E.lang === 'verilog' && parts.some(p => svString(E, p))) return { k: 'strcat', parts: parts.map(stringOf), t: STR };
      if (E.lang === 'verilog') parts = parts.map(p => strVec(E, p));
      if (parts.some(p => p.t.kind === 'str')) return { k: 'strcat', parts, t: STR };
      if (parts.length === 1 && E.lang === 'verilog') return { k: 'conv', a: parts[0], ext: false, t: vecT(parts[0].t.w) };
      if (E.lang === 'vhdl') return openConcat(E, e, parts, expect, loc);
      return fold({ k: 'cat', parts, t: vecT(parts.reduce((a, p) => a + p.t.w, 0)), vl: true });
    }
    case 'repl': {
      const count = bindExpr(E, e.count, null, loc);
      let a = bindExpr(E, e.value, null, loc);
      // (a string's with a count set as it runs, {m{"-"}}: IEEE 1800-2017 11.4.12, #8665)
      if (E.lang === 'verilog' && !isConstNode(fold(count)) && (svString(E, a) || e.value.op === 'str')) return { k: 'svs', op: 'rep', args: [count, a], t: STR };
      const n = V.toNum(constOf(E, count, loc));
      // (a SystemVerilog string's: its text n times, #8782)
      if (E.lang === 'verilog' && svString(E, a)) return { k: 'strcat', parts: Array(n).fill(a), t: STR };
      a = E.lang === 'verilog' ? strVec(E, a) : a;
      return fold({ k: 'repl', count: { k: 'c', val: V.fromInt(n), t: INT }, a, t: vecT(n * a.t.w), ...(E.lang === 'verilog' ? { vl: true } : {}) });
    }
    case 'unary': {
      const v = unaryOperand(E, e, expect, loc), a = e.o === 'abs' || (e.o === '-' && openSigned(v)) ? slvNum(E, v) : v;
      let t;
      if (e.o === '+' && E.lang === 'vhdl') return a;
      if (a.t.kind === 'real' && (e.o === '-' || e.o === 'abs')) return fold({ k: 'un', o: e.o, a, t: REAL, fp: true });
      if (e.o === '~' || e.o === '-' || e.o === 'abs') t = a.t.kind === 'bool' ? BOOL : (a.t.kind === 'int' || a.t.kind === 'time' ? a.t : { ...vecT(a.t.w, a.t.s), ...markOf(a.t) });
      else t = E.lang === 'vhdl' && e.o === '!' ? BOOL : BIT;
      if (e.o === '~' && a.t.kind === 'logic' && a.t.scalar) t = bitOf(a.t.s);
      // (keep: std_logic_arith's and std_logic_signed's abs gives a value that starts with a 0 as it is, #11150)
      const keep = e.o === 'abs' && a.t.kind === 'logic' && (v.t.mark ? E.slvArith : E.arith);
      const n = withLength(e.o, fold({ k: 'un', o: e.o, a, t, ...(keep && { keep: true }), ...(signedOnly(E, e.o) && t.s && { ofSigned: true }) }), loc);
      return e.o === '~' && E.slvArith === 'signed' && openSigned(a) ? { ...n, bare: true } : looseOf(E, n, a);   // (not "10": as open as "10", #11670)
    }
    case 'binary': return fold(bindBinary(E, e, expect, loc));
    case 'incdec': return bindIncdec(E, e, loc);   // (n++, --n inside an expression, #8809)
    case 'cond': return bindCond(E, e, expect, loc);
    case 'attr': return bindAttr(E, e, loc);
    case 'field': return fold(fieldNode(E, bindExpr(E, e.base, null, loc), e.name, loc));
    case 'aggregate': return bindAggregate(E, e, ofElements(E, e, expect, loc), loc);
    case 'qualified': {
      const te = e.pkg ? packageScope(E.ctx, e.pkg, E.file, loc, E)?.lookup(e.type) : E.sc.lookup(e.type);
      const sn = stdTypeName(e.type);
      let t = te?.kind === 'type' ? te.t ?? (te.unconstrained && elabType(E, { kind: 'named', name: e.type, pkg: e.pkg }, true)) : null;   // (#10459)
      if (!te && E.lang === 'vhdl' && e.type === 'character') t = CHAR;   // (character'('A'), #12088)
      // unsigned'(0 => x) / std_logic_vector'(a, b): the aggregate's own length gives the width
      if (!t && sn?.kind === 'logic' && e.expr.op === 'aggregate') t = ownVector(E, e.expr.items, !!sn.signed, loc);
      if (t && sn && !te && e.expr.items?.some(i => i.choices)) t = { ...t, unconstrained: true };   // (its bounds are its choices', #11617)
      let inner = bindExpr(E, e.expr, t || expect, loc);
      if (sn && sn.kind === 'logic' && inner.t.kind === 'str') inner = strAsLogic(inner, { t: vecT(1) });
      if (sn?.signed && namesNone(inner)) inner = asSigned(E, inner, e.expr, vecT(1, true), loc);   // (signed'(resize("110", 5)), #12049)
      // (std_logic_vector'(…) / bit_vector'(…) carry their type mark: overloads on the type, #72)
      if (sn && inner.t.kind === 'logic') { const { mark: _m, ...it } = inner.t, to = { ...it, s: !!sn.signed, ...(sn.mark ? { mark: sn.mark } : {}) }; return hasLength(inner) ? castSlice(inner, to) : fold({ k: 'conv', a: inner, ext: inner.t.s, t: to }); }
      return inner;
    }
  }
  throw new ElabError(`unsupported expression '${e.op}'`, loc);
}

// VHDL record element selection r.f: the element of the record (an array of its fields)
export function fieldNode(E, base, name, loc) {
  // (a named event's e.triggered: triggered in this time step, #8814; its ref: the event read, so a wait wakes on it)
  if (name === 'triggered' && !base.t.event && !base.t.members && base.t.kind !== 'class') throw new ElabError(`'triggered' is a named event's: '${base.name ?? 'it'}' is not an event`, loc);
  if (base.k === 'svc' && base.op === 'prop' && base.t.event && name === 'triggered') return { k: 'svc', op: 'evtrd', a: base, t: { kind: 'logic', w: 1, s: false } };   // (a class's event, #8665)
  if (base.k === 'sig' && base.t.event && name === 'triggered') return { k: 'sigattr', a: 'triggered', sig: base.sig, ref: base, t: { kind: 'logic', w: 1, s: false } };
  if (base.t.kind === 'vif') return svClasses(ElabError, loc).vifSignal(base, name, loc);   // (a virtual interface's signal, #8836)
  if (base.t.kind === 'clocking') return svClasses(ElabError, loc).clockingVar(base, name, loc);   // (a clocking block's signal, #8836)
  if (base.t.kind === 'class' || base.t.kind === 'null') {   // (a class's property through a handle, #8804)
    const p = svClasses(ElabError, loc).propNode(E, base, name, loc);
    if (p) return p;
    throw new ElabError(`'${name}' is a method of class '${base.t.cls.name}': call it`, loc);
  }
  // a member of a SystemVerilog packed structure: its bits of the vector
  if (base.t.members) {
    const m = base.t.members.find(x => x.name === name);
    if (!m) throw new ElabError(`structure has no member '${name}'`, loc);
    return { k: 'slice', base, lo: m.lo, t: m.t };
  }
  const F = base.t.fields;
  if (!F) throw new ElabError(`'${name}' selected from an expression that is not a record`, loc);
  const k = F.findIndex(f => f.name === name);
  if (k < 0) throw new ElabError(`record has no field '${name}'`, loc);
  return { k: 'elem', base, index: { k: 'c', val: V.fromInt(k), t: INT }, t: F[k].t };
}

// (hier: a hierarchical name, which may name a generate block elaborated later)
export function notDeclared(name, loc) {
  const err = new ElabError(`'${name}' is not declared`, loc);
  if (name.includes('.')) err.hier = true;
  return err;
}

// the parts of a hierarchical name's text: a.b[2].c -> [{ name: 'a' }, { name: 'b', index: 2 }, { name: 'c' }]
function splitHier(name) {
  return name.split('.').map(p => {
    const m = /^(.*)\[(-?\d+)\]$/.exec(p);
    return m ? { name: m[1], index: { op: 'int', value: m[2] } } : { name: p, index: null };
  });
}

// A hierarchical name inside the module (IEEE 1364-2005 12.5-12.6, 1800-2017 23.6-23.9): the first
// name is found upwards in the enclosing scopes (a generate block, a named block, a generate loop
// indexed by a constant expression, the module itself by the module's name); each next name in the
// scope the name before it names, or a member of the packed structure it selects (s.a, s[1].b).
// Returns { entry } (what the scope declares under the last name: signal, constant, variable,
// function, task) or { node } (a member or element select), or null.
export function hierResolve(E, name, path, loc) {
  let segs = path || splitHier(name);
  if (segs.length < 2) return null;
  let cur = E.sc.lookup(segs[0].name), node = null;
  // (an interface's clocking block, flattened to bus.cb: bus.cb.x, #8836 part 3)
  const cb = !cur && segs.length > 2 && !segs[0].index && E.sc.lookup(`${segs[0].name}.${segs[1].name}`);
  if (cb?.kind === 'clocking') { cur = cb; segs = [{ name: `${segs[0].name}.${segs[1].name}`, index: segs[1].index }, ...segs.slice(2)]; }
  if (!cur && E.modSc && segs[0].name === E.inst?.module && !segs[0].index) cur = { kind: 'gen', sc: E.modSc };
  if (!cur) return null;
  const toNode = seg => {
    if (!node) node = refNode(E, cur, seg.name);
    if (!node) throw new ElabError(`'${seg.name}' is not a value`, loc);
  };
  const select = seg => {
    if (!seg.index) return true;
    if (!node && cur.kind === 'genarr') {
      const i = V.toNum(constOf(E, bindExpr(E, seg.index, null, loc), loc));
      cur = cur.elems.get(i);
      return !!cur;
    }
    toNode(seg);
    node = fold(indexNode(E, node, seg.index, loc));
    return true;
  };
  if (!select(segs[0])) return null;
  for (let k = 1; k < segs.length; k++) {
    const seg = segs[k];
    if (!node && cur.kind === 'gen') {
      cur = cur.sc.local(seg.name);
      if (!cur) return null;
    } else {
      if (!node && (cur.kind === 'genarr' || cur.kind === 'func')) return null;
      toNode(segs[k - 1]);
      node = fold(fieldNode(E, node, seg.name, loc));
    }
    if (!select(seg)) return null;
  }
  return node ? { node } : { entry: cur };
}

// Verilog hierarchical reference relative to the current instance or from the top: a signal
// (inst.sub.sig) or a variable of a named block of a process (inst.blk.v, a node reading the
// process's frame: #12). Returns a node, or null.
function hierLookup(E, name) {
  const parts = name.split('.');
  const findChild = (i, n) => i.children.find(c => c.name === n);
  const blockVar = (inst, key, nm) => {
    const bv = inst?.blockVars?.get(key);
    return bv ? { k: 'xloc', ref: bv.ref, i: bv.i, t: bv.t, name: nm } : null;
  };
  // a named block of this instance (blk.v from another process)
  const own = blockVar(E.inst, E.prefix + name, name) || blockVar(E.inst, name, name);
  if (own) return own;
  // walk up to find the first component
  let start = E.inst;
  while (start && !findChild(start, parts[0]) && start.name !== parts[0]) start = start.parent;
  if (!start) return null;
  let cur = start.name === parts[0] && !findChild(start, parts[0]) ? start : findChild(start, parts[0]);
  let k = 1;
  for (; k < parts.length - 1 && cur && findChild(cur, parts[k]); k++) cur = findChild(cur, parts[k]);
  if (!cur) return null;
  const rest = parts.slice(k);
  // a localparam of the instance or of one of its generate blocks (u.H, u.g[1].H, #11317)
  const constant = () => {
    const sc = E.ctx.scopes?.get(cur), entry = sc && (rest.length > 1 ? hierResolve({ ...E, sc, modSc: null }, rest.join('.'))?.entry : sc.get(rest[0]));
    return entry?.kind === 'const' ? refNode(E, entry, name) : null;
  };
  if (rest.length > 1) return blockVar(cur, rest.join('.'), name) ?? constant();
  const sig = cur.signals.find(s => s.name === rest[0]) || cur.ports.find(p => p.name === rest[0])?.sig;
  if (sig) return { k: 'sig', sig, t: sig.t, name };
  // a parameter of the instance (u.P): its value
  const prm = cur.params?.find(p => p.name === rest[0]);
  return prm && prm.value ? { k: 'c', val: prm.value, t: prm.t, name } : constant();
}

// a SystemVerilog string's value, not a literal (a literal is a vector of its characters, strVec)
const svString = (E, n) => n.t.kind === 'str' && strVec(E, n) === n;

function indexNode(E, base, idxExpr, loc) {
  if (base.t.kind === 'queue' || base.t.kind === 'assoc') return svClasses(ElabError, loc).queueElem(E, base, idxExpr, loc);   // (#8782)
  const index = vsize(E, bindExpr(E, idxExpr, base.t.ix ?? wholeType(E, idxExpr), loc));
  if (base.own) return ownIndex(base, index);
  const inPrefix = ofPrefix(base, b => ({ k: 'bit', base: b, index, t: BIT, chk: true }), index);
  if (inPrefix) return inPrefix;
  if (base.t.packed) return packedElem(base, index);
  // (chk: VHDL, an index outside the range of the array is a run-time error)
  if (base.t.kind === 'array') return { k: 'elem', base, index, t: base.t.elem, ...(E.lang === 'vhdl' ? { chk: true } : {}) };
  if (base.t.kind === 'str' && E.lang === 'verilog') return { k: 'svs', op: 'getc', args: [base, index], t: vecT(8) };   // (s[i]: its byte, #8782)
  if (base.t.kind === 'str') return { k: 'chr', base, index, t: CHAR };   // s(i): a CHARACTER
  if (index.k === 'c' && !index.val.x) {
    const p = bitpos(base.t, V.toNum(index.val));
    if (p < 0 || p >= base.t.w) {
      return markOutside(E, { k: 'bit', base, index, t: BIT, ...(E.lang === 'vhdl' ? { chk: true } : {}) }, `index ${V.toDec(index.val, true)} out of range for '${base.name || 'expression'}'`, loc, diag);
    }
  }
  return { k: 'bit', base, index, t: BIT, ...(E.lang === 'vhdl' ? { chk: true } : {}) };
}

// A bound that reads a signal or a variable (whose value at elaboration is its initial one, #4358, #9734), a loop's too
// (its first turn's, #10633)
function varBound(n) {
  let found = false;
  walk(n, x => { if (x.k === 'loc' || x.k === 'sig') found = true; return !found; });
  return found;
}

// The width of a slice whose bounds read signals or variables if it does not depend on them (`m(a * 8 + 7 downto a * 8)`,
// #4487): probed with those (a variable: an integer) at a few values, each its own (`c(h downto l)`, #10716), the same
// width each time; null if it depends on them, or one has no such value
function fixedWidth(E, left, right, dir) {
  const locs = [], sigs = new Map(), names = [];
  for (const b of [left, right]) walk(b, x => { if (x.k === 'loc') locs.push(x); else if (x.k === 'sig') sigs.set(x.sig, x.sig.val); return true; });
  if (locs.some(x => x.t.kind !== 'int') || [...sigs.keys()].some(x => x.t.kind !== 'int' && x.t.kind !== 'logic')) return null;
  let w = null;
  try {
    for (const [k, step] of [[0, 0], [1, 0], [5, 0], [1, 1], [2, 3]]) {
      const ctx = probeCtx(E), at = id => { if (!names.includes(id)) names.push(id); return k + step * names.indexOf(id); };
      for (const x of locs) locFrame(x, ctx)[x.i] = V.fromInt(at(`${x.up ?? ''}.${x.i}`));
      for (const x of sigs.keys()) x.val = V.fromInt(at(x), x.t.w, x.t.s);   // (its value put back below, #9734)
      const l = V.toNum(evalE(left, ctx)), r = V.toNum(evalE(right, ctx));
      const wk = (dir === 'downto' ? l < r : l > r) ? 0 : Math.abs(l - r) + 1;
      if (wk === 0 || (w != null && wk !== w)) return null;
      w = wk;
    }
  } catch { return null; } finally { for (const [x, v] of sigs) x.val = v; }
  return w;
}

export function sliceNode(E, base, leftE, rightE, loc, dir) {
  if (base.t.kind === 'queue') return svClasses(ElabError, loc).queueSlice(E, base, leftE, rightE, loc);   // (#8782)
  const ix = boundType(E, leftE, rightE, base.t.ix, loc), left = vsize(E, bindExpr(E, leftE, ix, loc)), right = vsize(E, bindExpr(E, rightE, ix, loc));
  // a slice of a string (s(1 to n), n known at run time too): a string
  if (base.t.kind === 'str') return { k: 'strslice', base, left, right, ...(dir ? { dir } : {}), t: STR };
  if (base.t.kind === 'array') return arraySliceNode(E, base, left, right, loc, dir);
  if (base.own) return ownSlice(E, base, left, right, loc, dir, () => [leftE, rightE].map(exprText));
  const inPrefix = ofPrefix(base, b => sliceNode(E, b, leftE, rightE, loc, dir), left, right, dir);
  if (inPrefix) return inPrefix;
  if (base.t.packed) return packedSlice(E, base, left, right, loc);
  if (left.k === 'c' && right.k === 'c') {
    // a VHDL null slice (`v(-1 downto 0)`, `v(0 to -1)`): no element
    if (E.lang === 'vhdl' && dir && (dir === 'downto' ? V.toNum(left.val) < V.toNum(right.val) : V.toNum(left.val) > V.toNum(right.val))) {
      return { k: 'slice', base, lo: 0, t: { ...vecT(0, base.t.kind === 'logic' ? base.t.s : false), ...(base.t.mark ? { mark: base.t.mark } : {}) } };
    }
    const p1 = bitpos(base.t, V.toNum(left.val)), p2 = bitpos(base.t, V.toNum(right.val));
    const lo = Math.min(p1, p2), w = Math.abs(p1 - p2) + 1;
    // a slice against its signal's direction (#1692): VHDL `a(1 to 2)` of a (3 downto 0) (a slice keeps its prefix's
    // direction), Verilog `a[1:2]` of a [3:0] (a part-select in the vector's order); XST refuses both
    if (base.k === 'sig' && p1 < p2) {
      const l = V.toNum(left.val), r = V.toNum(right.val), d = base.t.desc ? 'downto' : 'to';
      diag(E, E.lang === 'vhdl' ? `slice ${l} ${dir || (l > r ? 'downto' : 'to')} ${r} of '${base.name}' against its direction (${base.t.left} ${d} ${base.t.right})`
        : `part-select [${l}:${r}] of '${base.name}' in the opposite order of its range [${base.t.left}:${base.t.right}]`, loc);
    }
    const against = E.lang === 'vhdl' && dir && base.k !== 'sig' && w > 1 && againstMessage(base, dir, V.toNum(left.val), V.toNum(right.val));   // (an error where it is reached, #11339)
    // (Verilog: a part-select is unsigned, even of a signed vector; VHDL: a slice keeps the type)
    // (VHDL: a slice's indices are its own range's, `a(11 downto 4)(7)` is a(7), #9735)
    const own = E.lang === 'vhdl' && dir ? { left: V.toNum(left.val), right: V.toNum(right.val), desc: dir === 'downto' } : {};
    const node = { k: 'slice', base, lo, ...(against && { against }), t: { ...vecT(w, base.t.kind === 'logic' && E.lang === 'vhdl' ? base.t.s : false), ...own, ...(base.t.mark ? { mark: base.t.mark } : {}) } };
    return !against && (lo < 0 || lo + w > base.t.w) ? markOutside(E, node, `slice out of range for '${base.name || 'expression'}'`, loc, diag) : node;
  }
  // dynamic slice: width from a probe evaluation (loop variables at their initial values)
  // A VHDL slice keeps its direction: against it, it is null (`v(i + N - 1 downto i)` with N = 0,
  // #61): no element, nothing read or written
  const vdir = E.lang === 'vhdl' && dir ? dir : undefined;
  // (against its vector's direction, #11339: its bounds as they are written, for the synthesis's message)
  const written = vdir && againstMessage(base, vdir, 0, 0) ? { written: [exprText(leftE), exprText(rightE)] } : {};
  let w, l, r;
  try {
    // (probe: loop variables are not at real values yet, so no run-time checks)
    const ctx = probeCtx(E);
    l = V.toNum(evalE(left, ctx)); r = V.toNum(evalE(right, ctx));
    w = vdir && (vdir === 'downto' ? l < r : l > r) ? 0 : Math.abs(l - r) + 1;
  } catch {
    throw new ElabError('slice bounds must be constant (or depend only on loop variables)', loc);
  }
  // VHDL, a slice whose bounds come from a signal or a variable (a loop's too, #10633), probed at its initial value (an unknown
  // one is 0: `u(k + 3 downto k)` was of 1 bit, #9734; `l(w - 1 downto 0)` with w's integer'low, #4358): its width is known at run time only; its type
  // has the prefix's, and its value keeps the run-time width (an assignment takes the target's)
  // (in a function too, #10547; one that returns such a slice gives its length beside it, elab-sign.js's lengthFn, and is
  // bound again with its constant arguments' values, #4476)
  let moving = false;
  if (vdir && [left, right].some(varBound)) {
    // (unless its width does not depend on them: a 1-bit `par(a * 1 + 0 downto a * 1)` with a at integer'low, #4487)
    const fw = fixedWidth(E, left, right, vdir);
    moving = fw == null;
    if (moving) return { k: 'dslice', base, left, right, t: { ...vecT(base.t.w, base.t.s), ...markOf({ ...base.t, moving: false }), moving }, dir: vdir, dyn: true, ...written };
    w = fw;
  }
  return { k: 'dslice', base, left, right, t: { ...vecT(w, E.lang === 'vhdl' && base.t.s), ...markOf(base.t) }, ...(vdir ? { dir: vdir, ...written } : {}) };   // (VHDL: its prefix's type, #9952)
}

// A slice of an array (`mem(0 to 3)` of an array of vectors, #11): the elements of a constant
// range, as an array of the same element type (arrays are stored by ascending index, so the
// slice is the elements from its low bound on); a null range has none
function arraySliceNode(E, base, left, right, loc, dir) {
  const t = base.t;
  const desc = dir ? dir === 'downto' : t.desc;
  // bounds known at run time only (`br(n to size - 1) := (others => x"00")` in a function): the
  // elements are found when it is evaluated; its length here is the probe's (loop variables at their
  // first values), 0 when it cannot be probed
  if (left.k !== 'c' || right.k !== 'c') {
    let len = 0, l0 = t.lo, r0 = t.lo - 1;
    try {
      const ctx = probeCtx(E);
      l0 = V.toNum(evalE(left, ctx)); r0 = V.toNum(evalE(right, ctx));
      len = (E.lang === 'vhdl' && (desc ? l0 < r0 : l0 > r0)) ? 0 : Math.abs(l0 - r0) + 1;
    } catch { /* not probed */ }
    return { k: 'daslice', base, left, right, ...(E.lang === 'vhdl' ? { dir: desc ? 'downto' : 'to' } : {}),
      t: { kind: 'array', left: l0, right: r0, desc, lo: Math.min(l0, r0), len, elem: t.elem, w: t.elem.w, dynamic: true }, loc };
  }
  const l = V.toNum(left.val), r = V.toNum(right.val);
  const isNull = E.lang === 'vhdl' && (desc ? l < r : l > r);
  const lo = Math.min(l, r), len = isNull ? 0 : Math.abs(l - r) + 1, off = lo - t.lo;
  if (len > MAX_ELEMENTS) throw new ElabError(`array too large (${len} elements)`, loc);   // (#3555)
  const node = { k: 'aslice', base, off, t: { kind: 'array', left: l, right: r, desc, lo, len, elem: t.elem, w: t.elem.w }, loc };
  return len && (off < 0 || off + len > t.len) ? markOutside(E, node, `slice out of range for '${base.name || 'expression'}'`, loc, diag) : node;
}

// A VHDL string literal of std_logic characters (kept as a string inside report / assert
// messages) compared with a vector is a vector literal; a concatenation of them, with vectors too, a vector (#9640).
export function strAsLogic(n, other) {
  const cat = n.k === 'strcat' && other.t.kind === 'logic' && n.parts.filter(p => p.k !== 'str' || p.value).map(p => strAsLogic(p, other));
  if (cat && cat.length && cat.every(p => p.t.kind === 'logic')) return { ...fold({ k: 'cat', parts: cat, t: vecT(cat.reduce((w, p) => w + p.t.w, 0), other.t.s) }), ...(cat.every(p => p.bare) && { bare: true }) };
  if (n.k !== 'str' || other.t.kind !== 'logic' || !/^[01uxzwlh-]+$/i.test(n.value)) return n;
  const val = V.weak(V.fromBits(mapBits(n.value), !!other.t.s), weakBits(n.value), dashBits(n.value));
  return { k: 'c', val, t: vecT(val.w, other.t.s), bare: true };   // (bare: its text names no type, elab-sign.js; #10037)
}

// A literal of std_logic characters where VHDL has a string ("X1", "10" beside or for one): bound again, as its text (#9637)
export const asText = (E, n, e, loc) => (E.lang === 'vhdl' && n.k === 'c' && n.t.kind === 'logic' ? bindExpr(E, e, STR, loc) : n);

// An operand of VHDL's arithmetic or logic: a string has neither, so a literal kept as text (a report's) is its bits (#11618, #11624)
const asOperand = (E, n, beside) => (E.lang === 'vhdl' ? strAsLogic(n, beside?.t.kind === 'logic' ? beside : { t: vecT(1) }) : n);

// std_logic_signed: std_logic_vector operands of arithmetic and comparisons are signed
export function slvNum(E, n, beside) {
  if (E.slvArith === 'signed' && openSigned(n, beside)) return besideSigned({ ...n, bare: true }, { t: vecT(n.t.w, true) });
  if (E.slvArith !== 'signed' || n.t.kind !== 'logic' || n.t.mark !== 'std_logic_vector' || n.t.s || (n.t.moving && !hasLength(n)) || (n.t.made && beside?.t.moving && !hasLength(beside))) return n;
  if (hasLength(n)) return castSlice(n, vecT(n.t.w, true));
  return fold({ k: 'conv', a: n, ext: true, t: { ...n.t, s: true } });
}

function harmonizeVhdl(a, b) {
  // numeric_std: vector op integer -> integer converted to the vector's width
  if (a.t.kind === 'logic' && (b.t.kind === 'int')) b = { ...fold({ k: 'conv', a: b, ext: true, t: vecT(a.t.w, a.t.s) }), ofInt: true };
  else if (b.t.kind === 'logic' && (a.t.kind === 'int')) a = { ...fold({ k: 'conv', a, ext: true, t: vecT(b.t.w, b.t.s) }), ofInt: true };
  return [a, b];
}

// VHDL's & of the vectors and bits `parts`: one whose parts name no type is a signed where one is wanted, its parts too (#12049)
function openConcat(E, e, parts, expect, loc) {
  if (!parts.every(p => p.t.scalar || namesNone(p))) return concatNode(parts);
  const n = concatNode(parts.map((p, k) => asSigned(E, p, e.parts[k], expect, loc)));
  return expect?.kind === 'logic' && !expect.scalar ? besideSigned(n, { t: expect }) : looseOf(E, n, ...parts.filter(p => !p.t.scalar));
}

// The operand of VHDL's or Verilog's operator e of one: '1' a single bit (#12048); one that names no type a signed where one is wanted, and beside
// numeric_std's abs and -, which take no other (#12049)
function unaryOperand(E, e, expect, loc) {
  const one = E.lang === 'vhdl' && e.o === '~' && e.a.op === 'lit' && e.a.scalar && expect?.kind === 'logic';
  const n = asOperand(E, bindExpr(E, e.a, one ? null : operandType(E, expect, e.a), loc));
  return asSigned(E, n, e.a, signedOnly(E, e.o) ? vecT(1, true) : expect, loc);
}
/** Whether o is numeric_std's abs or - of one operand, which are a signed's alone: what they give is one, whatever its operand says. */
const signedOnly = (E, o) => E.lang === 'vhdl' && (o === 'abs' || o === '-') && !E.arith && !E.slvArith;

// A chain of conditional operators (c0 ? a0 : c1 ? a1 : …, x when c0 else y when c1 else …: each else another, as deep
// as the chain is long) bound in a loop (#3375): each condition and then value from the top down, the last else, then
// each operator from the deepest up with the one below it as its else
function bindCond(E, e, expect, loc) {
  const chain = [];
  let x = e, l = loc;
  for (;;) {
    chain.push([bindExpr(E, x.cond, conditionType(E, x.cond), l), bindExpr(E, x.then, expect, l)]);
    if (x.else.op !== 'cond') break;
    x = x.else;
    l = x.loc || l;
  }
  let b = bindExpr(E, x.else, expect, l);
  for (let i = chain.length - 1; i >= 0; i--) b = cond1(E, ...chain[i], b);
  return b;
}
function cond1(E, c, a, b) {
  // (a string's value and a literal, v == "" ? "\"\"" : v: a string, as a concatenation's, #9102)
  if (E.lang === 'verilog' && (svString(E, a) || svString(E, b))) return fold({ k: 'cond', c, a: stringOf(a), b: stringOf(b), t: STR, vh: false });
  if (E.lang === 'verilog' && (a.t.kind === 'str' || b.t.kind === 'str')) { a = strVec(E, a); b = strVec(E, b); }
  if (E.lang === 'verilog' && (a.t.kind === 'real') !== (b.t.kind === 'real')) {
    // Verilog: an operand of type real makes the whole ?: real (IEEE 1364-2005 4.8.1)
    const toReal = x => (x.t.kind === 'real' ? x : fold({ k: 'conv', a: x, ext: !!x.t.s, t: REAL }));
    a = toReal(a); b = toReal(b);
  }
  const w = Math.max(a.t.w, b.t.w);
  // (Verilog: signed only when both operands are, even at the same width)
  const sameSign = !!a.t.s === !!b.t.s || E.lang === 'vhdl';
  let t = a.t.kind === b.t.kind && a.t.w === b.t.w && sameSign ? a.t : vecT(w, a.t.s && b.t.s);
  if (a.t.kind === 'array' || a.t.kind === 'str') { t = a.t; b = turnTo(b, t); }
  // (handles, c ? h : null: the class's handle, #8665)
  if (['class', 'null', 'vif'].includes(a.t.kind) || ['class', 'null', 'vif'].includes(b.t.kind)) t = a.t.kind === 'null' ? b.t : a.t;
  // VHDL `x when c else y`: a condition that is not true selects the else value
  // (dflt: what an unknown condition gives the elements that differ, interp.js's combine)
  return fold({ k: 'cond', c, a, b, t, vh: E.lang === 'vhdl', ...(E.lang === 'verilog' && t.kind === 'array' && { dflt: defaultValue(t, E.lang) }) });
}

// A chain of binary operators (a + b + c + …: each left operand a binary operator, as deep as the chain is long) bound
// in a loop (#3375): the left operands' expectations and locations from the top down, then each operator from the
// deepest up, its left operand the one bound before (folded, as bindExpr folds it)
function bindBinary(E, e, expect, loc) {
  const chain = [[e, expect, loc]];
  for (let x = e, ex = expect, l = loc; x.a.op === 'binary';) {
    ex = ARITH.has(x.o) || BITWISE.has(x.o) ? ex : null;
    l = x.a.loc || l;
    x = x.a;
    chain.push([x, ex, l]);
  }
  let a = null;
  for (let i = chain.length - 1; i >= 0; i--) {
    const [x, , l] = chain[i], n = withLength(x.o, bindBinary1(E, ...chain[i], a), l);
    a = i ? fold(n) : n;
  }
  return a;
}

// one binary operator (a: its left operand bound, or null)
function bindBinary1(E, e, expect, loc, a) {
  const o = e.o;
  let b;
  if (a) b = bindExpr(E, e.b, a.t.kind === 'logic' ? a.t : (ARITH.has(o) || BITWISE.has(o) ? operandType(E, besideType(E, a.t, e.b, o), e.b) : besideType(E, a.t, e.b, o)), loc);
  else if (e.a.op === 'aggregate' && e.b.op !== 'aggregate') { b = bindExpr(E, e.b, null, loc); a = bindExpr(E, e.a, b.t, loc); }
  else { a = bindExpr(E, e.a, (ARITH.has(o) || BITWISE.has(o)) && (expect || !wantedOf(E, e.a, BOOL)) ? operandType(E, expect, e.a) : pairType(E, e.a, e.b, loc, o), loc); b = bindExpr(E, e.b, a.t.kind === 'logic' || joins(e.b, a.t) ? a.t : (ARITH.has(o) || BITWISE.has(o) ? operandType(E, besideType(E, a.t, e.b, o), e.b) : besideType(E, a.t, e.b, o)), loc); if (E.lang === 'vhdl' && a.t.kind === 'logic' && joins(e.a, b.t)) a = bindExpr(E, e.a, b.t, loc); }
  if (E.lang === 'vhdl' && isText(e.b, a.t)) b = bindExpr(E, e.b, openText(a.t), loc);   // (m = "01", of any length)
  else if (E.lang === 'vhdl' && isText(e.a, b.t)) a = bindExpr(E, e.a, openText(b.t), loc);
  if (E.lang === 'vhdl' && CMP.has(o) && b.t.kind === 'enum' && a.t.kind !== 'enum' && isChar(e.a)) a = bindExpr(E, e.a, b.t, loc);   // ('B' = state, #11944)
  if (CMP.has(o)) { if (a.t.kind === 'str') b = asText(E, b, e.b, loc); else if (b.t.kind === 'str') a = asText(E, a, e.a, loc); }
  if (E.lang === 'vhdl' && (BITWISE.has(o) || ARITH.has(o))) { a = asOperand(E, a, b); b = asOperand(E, b, a); }
  // (SystemVerilog's string variable compared, #8782: as text, a literal one too)
  if (E.lang === 'verilog' && (svString(E, a) || svString(E, b))) { const c = compareStrings(o, a, b); if (c) return c; }
  if (E.lang === 'verilog' && (a.t.w === 0 || b.t.w === 0) && (a.t.kind === 'class' || a.t.kind === 'null' || b.t.kind === 'class' || b.t.kind === 'null' || a.t.kind === 'vif' || b.t.kind === 'vif')) return svClasses(ElabError, loc).compareHandles(o, a, b, loc);   // (#8804)
  if (E.lang === 'verilog') { a = strVec(E, a); b = strVec(E, b); }
  if (E.lang === 'vhdl' && (ARITH.has(o) || CMP.has(o))) { const l = a; a = slvNum(E, a, b); b = slvNum(E, b, l); }
  if (E.lang === 'vhdl' && (ARITH.has(o) || CMP.has(o) || BITWISE.has(o))) [a, b] = signedPair(E, e, a, b, CMP.has(o) ? null : expect, loc);
  if (E.lang === 'vhdl' && BITWISE.has(o)) {   // (v and en, v and '1': each element with the single one, #11964; '1' and b, of one bit whatever is wanted, #12048)
    const single = (x, n, other) => (x.op === 'lit' && x.scalar && other.t.kind === 'logic' ? bindExpr(E, x, null, loc) : n);
    [a, b] = besideEach(o, single(e.a, a, b), single(e.b, b, a), loc);
  }
  // REAL operands: floating point (time * real, real / real, comparisons...)
  const fp = a.t.kind === 'real' || b.t.kind === 'real';
  if (fp && CMP.has(o)) return { k: 'bin', o, a, b, t: E.lang === 'vhdl' ? BOOL : BIT, fp };
  if (fp && (ARITH.has(o))) return { k: 'bin', o, a, b, t: a.t.kind === 'time' || b.t.kind === 'time' ? TIME : REAL, fp };
  if (CMP.has(o)) {
    if (E.lang === 'vhdl' && o !== '==' && o !== '!=' && (a.t.kind === 'array' || b.t.kind === 'array')) return orderedArrays(o, a, b, loc);
    if (a.t.kind === 'array' || a.t.kind === 'queue') b = turnTo(b, a.t); else if (E.lang === 'vhdl' && a.t.kind === 'enum' && b.k === 'c') b = { ...b, t: a.t };
    if (E.lang === 'vhdl') { a = strAsLogic(a, b); b = strAsLogic(b, a); [a, b] = mixedSign(a, b); }
    // std_logic_1164 '=' on std_logic_vector (no std_logic_unsigned / _signed): arrays of
    // different lengths are never equal (IEEE 1076 §9.2.3)
    if (E.lang === 'vhdl' && !E.slvArith && (o === '==' || o === '!=') && a.t.kind === 'logic' && b.t.kind === 'logic' &&
        !oneMoving(a, b) && lengthsDiffer(a.t, b.t)) return { k: 'c', val: V.fromBool(o === '!='), t: BOOL };
    // VHDL '=' / '/=' compare the enumeration values exactly ('X' = 'X' is true, 'U' /= '1' too);
    // the matching ?= / ?/= treat the '-' bits as don't cares
    if (E.lang === 'vhdl') {
      const eq = o === '==' || o === '!=', n = { k: 'bin', o, a, b, t: BOOL, vh: eq, ...(e.match && a.t.kind === 'logic' ? { match: true } : {}) };
      const rule = vectorRule(E, a, b); if (!eq || (!n.match && rule)) n.meta = rule ?? true;   // (a boolean, never unknown: interp.js unknownCompare, #11109)
      if (n.meta === 'arith') cutInteger(E, n, loc);
      if (!n.match && !rule && a.t.kind === 'logic') Object.assign(n, weakTold(E, loc));
      return n.vh && !n.match && !E.slvArith && oneMoving(a, b) ? equalLengths(n) : n;
    }
    return { k: 'bin', o, a, b, t: BIT };
  }
  if (o === '&&' || o === '||') return { k: 'bin', o, a, b, t: BIT };
  if (SHIFT.has(o)) {
    const n = { k: 'bin', o, a, b, t: a.t.kind === 'int' ? a.t : { ...vecT(a.t.w, a.t.s), ...markOf(a.t) } };
    // VHDL sll/srl/sla/sra/rol/ror: a negative count shifts the other way; bit_vector sla / sra
    // replicate the rightmost / leftmost bit (numeric_std's sla / sra are shift_left / shift_right)
    if (E.lang === 'vhdl') { n.vs = true; if (a.t.mark === 'bit_vector') n.fill = true; }
    return n;
  }
  const wider = E.lang === 'vhdl' && (o === '/' || o === 'mod' || o === 'rem') && divisionByInteger(E, o, a, b);   // (#11206)
  if (wider) return wider;
  if (E.lang === 'vhdl' && (ARITH.has(o) && o !== '**')) [a, b] = harmonizeVhdl(a, b);
  if (E.lang === 'vhdl' && ARITH.has(o) && o !== '**') [a, b] = mixedSign(a, b);
  const s = a.t.s && b.t.s;
  if (a.t.kind === 'int' && b.t.kind === 'int') {
    // VHDL INTEGER: division by zero and results outside the 32-bit range are run-time errors
    const chk = E.lang !== 'vhdl' ? {} : o === '/' || o === 'mod' || o === 'rem' ? { dz: true } : o === '+' || o === '-' || o === '*' ? { ov: true } : {};
    return { k: 'bin', o, a, b, t: INT, ...chk };
  }
  if (a.t.kind === 'time' && b.t.kind === 'time' && o === '/') return { k: 'bin', o, a, b: { ...b, t: { ...b.t, s: true } }, t: { ...INT, w: 64 } };   // time / time: universal integer
  if (a.t.kind === 'time' || b.t.kind === 'time') return { k: 'bin', o, a, b, t: TIME };
  if (o === '**') return { k: 'bin', o, a, b, t: a.t.kind === 'int' ? INT : vecT(a.t.w, a.t.s) };
  let w = Math.max(a.t.w, b.t.w);
  if (o === '*' && E.lang === 'vhdl') w = a.t.w + b.t.w;
  // (VHDL boolean and / or / nand / nor are short-circuit operators: sc)
  if (BITWISE.has(o) && a.t.kind === 'bool' && b.t.kind === 'bool') return { k: 'bin', o, a, b, t: BOOL, ...(o !== '^' && o !== '~^' ? { sc: true } : {}) };
  const t = BITWISE.has(o) && w === 1 && (a.t.scalar || b.t.scalar) ? bitOf(s) : { ...vecT(w, s), ...(BITWISE.has(o) && !s && markOf(a.t, b.t)) };
  // (numeric_std: a quotient has the dividend's length, rem and mod the divisor's, #9345)
  const own = E.lang !== 'vhdl' ? w : o === '/' ? a.t.w : o === 'rem' || o === 'mod' ? b.t.w : w;
  if (own < w) return looseOf(E, fold({ k: 'conv', a: { k: 'bin', o, a, b, t }, ext: s, t: vecT(own, s) }), a, b);
  const n = { k: 'bin', o, a, b, t };
  return BITWISE.has(o) && E.slvArith === 'signed' && openSigned(a, b) && openSigned(b, a) ? { ...fold(n), bare: true } : looseOf(E, n, a, b);   // (#11670)
}

const NEED_ARGUMENT = new Set(['image', 'value', 'pos', 'val', 'succ', 'pred', 'leftof', 'rightof']);
function bindAttr(E, e, loc) {
  const at = e.attr.toLowerCase();
  if (NEED_ARGUMENT.has(at)) given(e.args, 0, `${e.prefix.name ?? ''}'${at}`, loc);   // (#11414)
  if (at === 'image' || at === 'to_string') {
    const pe = e.prefix.op === 'ref' ? (e.prefix.pkg ? packageScope(E.ctx, e.prefix.pkg, E.file, loc, E)?.lookup(e.prefix.name) : E.sc.lookup(e.prefix.name)) : null;
    const it = pe && pe.kind === 'type' && pe.t && (pe.t.kind === 'enum' || pe.t.kind === 'bool') ? pe.t
      : e.prefix.op === 'ref' && /^boolean$/i.test(e.prefix.name) ? BOOL : e.prefix.op === 'ref' && /^character$/i.test(e.prefix.name) ? CHAR : null;
    // T'image(x): formatted as a value of T (boolean / enumeration prefixes)
    const a = bindExpr(E, e.args[0], sharedLiteral(E, e.args[0]) ? it : wantedOf(E, e.args[0], it ?? (/^(integer|natural|positive)$/i.test(e.prefix.name ?? '') ? INT : pe?.t ?? null)), loc);
    if (it === CHAR && a.k === 'str' && a.value.length === 1) return { k: 'image', a: charConst(a.value), t: STR, it };
    return { k: 'image', a, t: STR, ...(it ? { it } : {}), ...(at === 'to_string' ? { ts: true } : {}) };
  }
  // prefix could be a type name
  let t, node = null;
  if (e.prefix.op === 'ref') {
    const ent = e.prefix.pkg ? packageScope(E.ctx, e.prefix.pkg, E.file, loc, E)?.lookup(e.prefix.name) : E.sc.lookup(e.prefix.name);
    if (ent && ent.kind === 'type') t = ent.t;
    else if (!ent && stdTypeName(e.prefix.name)) t = elabType(E, stdTypeName(e.prefix.name));
  }
  if (!t) { node = bindExpr(E, e.prefix, null, loc); t = node.t; }
  const cint = n => ({ k: 'c', val: V.fromInt(n, 32, true), t: INT }), own = ownAttr(node, at);
  if (own) return own;
  const ofBit = !node && E.lang === 'vhdl' && t.kind === 'logic' && t.scalar && positionAttr(at, t, as => bindExpr(E, e.args[0], as, loc), { BIT, BOOL, INT, fold }, () => evalRange(E, t.sub, indexOf(t)));   // (#11438)
  if (ofBit) return ofBit;
  // A'length(N) ... of a multi-dimensional array (an array of arrays): dimension N
  if (e.args.length && t.kind === 'array' && ['length', 'left', 'right', 'high', 'low', 'ascending'].includes(at)) {
    const dim = V.toNum(constOf(E, bindExpr(E, e.args[0], null, loc), loc));
    for (let k = 1; k < dim; k++) { if (t.elem?.kind !== 'array' && t.elem?.kind !== 'logic') throw new ElabError(`'${at}(${dim}): no dimension ${dim}`, loc); t = t.elem; }
  }
  if (t.kind === 'str' && at === 'length' && node) return { k: 'strlen', a: node, t: INT };
  // the bounds of a string (strings index from 1 here): 'low / 'left 1, 'high / 'right its length
  if (t.kind === 'str' && ['left', 'low'].includes(at)) return cint(1);
  if (t.kind === 'str' && ['right', 'high'].includes(at)) return t.slen !== undefined ? cint(t.slen) : node ? { k: 'strlen', a: node, t: INT } : cint(0);
  if (t.kind === 'str' && at === 'ascending') return { k: 'c', val: V.fromBool(true), t: BOOL };
  if (t.kind === 'str' && at === 'length' && t.slen !== undefined) return cint(t.slen);
  if (t.kind === 'str' && at !== 'event') throw new ElabError(`'${at} of a string is not supported (use std_logic_vector)`, loc);
  if ((t.kind === 'int' || t.kind === 'enum' || t.kind === 'bool') && ['left', 'right', 'high', 'low'].includes(at)) {
    // scalar types: bounds of the range; T'low is T'left of an ascending range, T'right of a
    // descending one (a null range too: `range 5 to 3` has 'low 5, 'high 3; IEEE 1076-2008 16.2.2)
    const [l, r] = scalarBounds(t);
    const down = !!t.rdown;
    const v = { left: l, right: r, low: down ? r : l, high: down ? l : r }[at];
    return t.kind === 'int' ? cint(v) : { k: 'c', val: V.fromInt(v, t.w, false), t };
  }
  switch (at) {
    case 'event':
      if (!edgeOperand(node)) throw new ElabError("'event requires a signal", loc);
      return { k: 'event', ...edgeOperand(node), t: BOOL };
    case 'length': return cint(t.kind === 'array' ? t.len : t.w);   // (a slice's of run-time bounds, #4358: ownAttr)
    case 'ascending': return { k: 'c', val: V.fromBool(['int', 'enum', 'bool'].includes(t.kind) ? !t.rdown : !t.desc), t: BOOL };
    case 'left': return cint(t.left);
    case 'right': return cint(t.right);
    // (by the direction: a null range `3 downto 5` has 'high 3, 'low 5)
    case 'high': return cint(t.desc === undefined ? Math.max(t.left, t.right) : t.desc ? t.left : t.right);
    case 'low': return cint(t.desc === undefined ? Math.min(t.left, t.right) : t.desc ? t.right : t.left);
    case 'pos': return fold({ k: 'conv', a: bindExpr(E, e.args[0], t, loc), ext: false, t: INT });
    case 'val': return fold({ k: 'conv', a: bindExpr(E, e.args[0], wholeType(E, e.args[0]), loc), ext: true, t });
    case 'succ': case 'pred': case 'leftof': case 'rightof': {
      // ('leftof is 'pred, 'rightof is 'succ; the other way round for a descending integer subtype)
      const a = bindExpr(E, e.args[0], sharedLiteral(E, e.args[0]) ? t : wantedOf(E, e.args[0], t), loc);
      const up = at === 'succ' || (at === 'rightof') !== !!t.rdown;
      if (t.kind === 'int') return fold({ k: 'bin', o: up ? '+' : '-', a, b: cint(1), t: INT });
      return fold({ k: 'bin', o: up ? '+' : '-', a, b: { k: 'c', val: V.fromInt(1, a.t.w, false), t: vecT(a.t.w) }, t });
    }
    case 'value': {   // T'value("text") of a constant string
      const a = bindExpr(E, e.args[0], STR, loc);
      const str = a.k === 'str' ? a.value : a.k === 'c' && a.val.str !== undefined ? a.val.str : null;
      if (str === null) throw new ElabError("'value needs a constant string", loc);
      const txt = str.trim().toLowerCase();
      if (t.kind === 'enum') {
        const i = t.names.indexOf(txt);
        if (i < 0) throw new ElabError(`'${str}' is not a value of type '${t.name}'`, loc);
        return { k: 'c', val: V.fromInt(i, t.w, false), t };
      }
      if (t.kind === 'bool' && (txt === 'true' || txt === 'false')) return { k: 'c', val: V.fromBool(txt === 'true'), t: BOOL };
      if (t.kind === 'int' && /^[-+]?\d+$/.test(txt)) return cint(Number(txt));
      throw new ElabError(`'value of '${str}' is not supported`, loc);
    }
    case 'stable':
      if (!edgeOperand(node)) throw new ElabError("'stable requires a signal", loc);
      if (e.args.length) {   // S'stable(T): no event during the last T
        if (!partOf(node)) throw new ElabError("'stable(T) requires a whole signal", loc);
        return { k: 'sigattr', a: 'stable', ...watched(node), T: bindExpr(E, e.args[0], TIME, loc), t: BOOL };
      }
      return { k: 'un', o: '!', a: { k: 'event', ...edgeOperand(node), t: BOOL }, t: BOOL };
    case 'last_value': case 'last_event':
      if (!node || !partOf(node)) throw new ElabError(`'${at} requires a whole signal`, loc);
      return { k: 'sigattr', a: at, ...watched(node), t: at === 'last_event' ? TIME : node.t };
  }
  throw new ElabError(`attribute '${e.attr} is not supported`, loc);
}

// (an error of the design's own, not of a call nested too deep)
const refused = e => (e instanceof ElabError || e instanceof SimError) && !e.callNesting;

// VHDL name(args): index, call, or conversion
function bindApply(E, e, expect, loc) {
  const name = e.name;
  const args = e.args.slice();
  const entry = e.pkg ? packageScope(E.ctx, e.pkg, E.file, loc, E)?.lookup(name) : E.sc.lookup(name);
  if (entry?.kind === 'subalias') return bindApply(E, { ...e, name: entry.target }, expect, loc);
  if (entry && (entry.kind === 'sig' || entry.kind === 'const' || entry.kind === 'loc' || entry.kind === 'alias')) {
    let base = refNode(E, entry, name);
    // m(i, j) of a multi-dimensional array (an array of arrays): one index per dimension
    while (args.length > 1 && base.t.kind === 'array') {
      const a = args.shift();
      base = fold({ k: 'elem', base, index: bindExpr(E, a.named !== undefined ? a.value : a, base.t.ix ?? wholeType(E, a.named !== undefined ? a.value : a), loc), t: base.t.elem });
    }
    if (args.length !== 1) throw new ElabError(`'${name}' indexed with ${args.length} indices`, loc);
    const a = args[0].named !== undefined ? args[0].value : args[0];
    if (a.op === 'slice' && a.base == null) return fold(sliceNode(E, base, a.left, a.right, loc, a.dir));
    return fold(indexNode(E, base, a, loc));
  }
  if (entry && entry.kind === 'func') return !e.pkg && packageCall(E, entry, name, args, { bind: a => bindExpr(E, a, null, loc), elabType, argType, sameType, refused }) ? bindBuiltin(E, name, args, expect, loc) : bindCall(E, entry, args, name, loc, expect);
  if (entry && entry.kind === 'type') {
    const a = bindExpr(E, positional(args)[0], null, loc);
    const t = entry.t ?? (entry.unconstrained && elabType(E, { kind: 'named', name: e.name, pkg: e.pkg }, true));
    if (t.kind === 'array') return (t.fields ? toRecord : toArray)(a, t.partial ? settled(t, a.t, `the conversion to '${name}'`, loc) : t, name, loc);   // (#11852, #11320)
    return fold({ k: 'conv', a, ext: a.t.s, t: t.unconstrained ? { ...a.t } : t });
  }
  if (e.pkg) throw notDeclared(name, loc);
  return bindBuiltin(E, name, args, expect, loc);
}

// SystemVerilog's n++, n--, ++n, --n inside an expression (#8809; IEEE 1800-2017 11.4.2), e the parser's { op: 'incdec',
// o: '+' | '-', pre, a }: bound with the statement n++;'s own assignment (n = n ± 1, blocking), interp-locals.js's
// evalIncdec doing it when the expression is evaluated, from left to right (the standard leaves the order open)
function bindIncdec(E, e, loc) {
  const read = bindExpr(E, e.a, null, loc);
  const value = { op: 'binary', o: e.o, a: e.a, b: { op: 'int', value: '1' } };
  const asg = bindBlock(E, [{ kind: 'assign', target: e.a, value, nonblocking: false, delay: null, loc }], loc).stmts[0];
  return { k: 'incdec', read, asg, pre: !!e.pre, o: e.o, t: read.t };
}
