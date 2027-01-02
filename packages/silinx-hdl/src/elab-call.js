// Silinx elaboration - calls (#405: out of core/elab-expr.js): the built-in VHDL subprograms, std.textio's
// procedures, Verilog's system functions and calls, a subprogram's overload chosen, and a call bound to the
// subprogram it calls (constant ones evaluated).
import {
  BIT, BOOL, ElabError, FrameBuilder, INT, REAL, STR, Scope, TIME, bindBlock, bindDecl, bindLvalue, cI, collectRW, constOf,
  containsKind, ctxSize, defaultValue, diag, dimsOf, elabType, enumChar, evalRange, fitVal, fold, isConstNode, isLvalueExpr, stdTypeName, strVec, vecT, walk,
} from './elaborate.js';
import { SimError, opposed } from './interp.js';
import * as V from './values.js';
import { mapBits } from './vhdl/nodes.js';
import { asText, bindExpr, bindTo, hierResolve, lookupScoped, slvNum, strAsLogic } from './elab-expr.js';
import { looseString, strBounds, stringFor } from './vhdl-strings.js';
import { edgeOperand } from './bound-walk.js';
import { namedTask } from './elab-disable.js';
import { aliasBounds } from './elab-instance.js';
import { CALL_NESTING_MESSAGE, MAX_CALL_NESTING, MAX_VLOG_CALL_NESTING, callNestingMessage } from './util.js';
import { isPart } from './elab-aggregate.js';
import { bindLengths, bindTurns, chooseLength, ownKey, ownSlots } from './elab-length.js';
import { commonBounds, elementsFit, ofParts, sameSize, settled, stringResult, withBounds } from './elab-bounds.js';
import { argumentType, boundType, enumOf, indexedBy, oneResult, sharedCall, sharedChoice, sharedLiteral } from './elab-literal.js';
import { besideSigned, castSlice, fromArray, hasLength, lengthOf, markOf, movingResult, noLength, ofLength, openSigned, resultType, untyped, withLength } from './elab-sign.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';

// Calls nested in calls (#3508): the subprograms being bound, one inside another's body. A call past MAX_CALL_NESTING is
// an error at that call, in its file (callNesting: passed up through the functions being bound, to the statement or
// declaration of the design that makes the outermost call, which reports it once, rather than each body's statement
// reporting it and binding on).
// (chainBase: the depth of the call whose body, deferred, is being bound, drainDeferred)
let callDepth = 0, chainBase = 0;
export function checkCallNesting(E, loc) {
  const chain = E.lang === 'verilog' && chainBase + callDepth >= MAX_VLOG_CALL_NESTING;
  if (callDepth < MAX_CALL_NESTING && !chain) return;
  const e = new ElabError(chain ? callNestingMessage(MAX_VLOG_CALL_NESTING) : CALL_NESTING_MESSAGE, { ...loc, file: E.file });
  e.callNesting = true;
  throw e;
}

export function positional(args) { return args.map(a => (a && a.named !== undefined ? a.value : a)); }

// names of the built-in VHDL subprograms (bindBuiltin; finish / stop: std.env procedures)
export const BUILTIN_SUBPROGRAMS = new Set(`rising_edge falling_edge to_unsigned conv_unsigned to_signed conv_signed conv_std_logic_vector
to_integer conv_integer resize ext sxt to_stdlogicvector to_bitvector to_stdulogicvector to_01 to_x01 to_stdulogic to_bit
shl shr shift_left shift_right rotate_left rotate_right and_reduce or_reduce xor_reduce nand_reduce nor_reduce xnor_reduce
to_string to_bstring to_hstring minimum maximum now std_match finish stop`.split(/\s+/));

// std.textio (and std_logic_textio / VHDL-2008's hwrite, owrite, bwrite, hread…): writing lines to
// the simulator's console (OUTPUT, and files: their lines are shown with the file's name) and
// reading lines of the project's data files
export const TEXTIO_PROCS = new Set(['write', 'writeline', 'read', 'readline', 'deallocate', 'flush', 'hwrite', 'owrite', 'bwrite', 'hread', 'oread', 'bread']);
const TIME_UNITS = { __proto__: null, fs: 0.001, ps: 1, ns: 1e3, us: 1e6, ms: 1e9, sec: 1e12, min: 6e13, hr: 3.6e15 };
function textioFile(E, a, loc) {
  if (a && a.op === 'ref' && /^(output|input)$/i.test(a.name) && !E.sc.lookup(a.name)) return { k: 'c', val: { str: a.name.toLowerCase(), std: true }, t: STR };
  return bindExpr(E, a, null, loc);
}
export function bindTextio(E, name, rawArgs, loc) {
  const pos = [], named = {};
  for (const a of rawArgs) { if (a && a.named !== undefined) named[String(a.named).toLowerCase()] = a.value; else pos.push(a); }
  const need = (a, what) => { if (!a) throw new ElabError(`${name}: missing ${what}`, loc); return a; };
  switch (name) {
    case 'flush': return { k: 'null', loc };
    case 'deallocate': return { k: 'textio', op: name, line: bindLvalue(E, need(pos[0], 'the line'), loc), loc };
    case 'writeline': case 'readline':
      return { k: 'textio', op: name, file: textioFile(E, need(named.f ?? named.file ?? pos[0], 'the file'), loc), line: bindLvalue(E, need(named.l ?? pos[1], 'the line'), loc), loc };
    case 'write': case 'hwrite': case 'owrite': case 'bwrite': {
      const line = bindLvalue(E, need(named.l ?? pos[0], 'the line'), loc);
      const value = bindExpr(E, need(named.value ?? pos[1], 'the value'), null, loc);
      const jArg = named.justified ?? pos[2], fArg = named.field ?? pos[3], xArg = named.unit ?? named.digits ?? pos[4];
      let justified = 'right';
      if (jArg) {
        if (jArg.op !== 'ref' || !/^(left|right)$/i.test(jArg.name)) throw new ElabError(`${name}: justified is right or left`, loc);
        justified = jArg.name.toLowerCase();
      }
      const field = fArg ? bindExpr(E, fArg, INT, loc) : null;
      // (unit => ns: a time unit's name; digits => n)
      const extra = !xArg ? null : xArg.op === 'ref' && TIME_UNITS[xArg.name.toLowerCase()] !== undefined && !E.sc.lookup(xArg.name)
        ? { k: 'c', val: V.fromInt(TIME_UNITS[xArg.name.toLowerCase()] >= 1 ? TIME_UNITS[xArg.name.toLowerCase()] : 0, 64, true), t: TIME }
        : bindExpr(E, xArg, null, loc);
      return { k: 'textio', op: name, line, value, justified, field, extra, loc };
    }
    case 'read': case 'hread': case 'oread': case 'bread': {
      const g = named.good ?? pos[2];
      return { k: 'textio', op: name, line: bindLvalue(E, need(named.l ?? pos[0], 'the line'), loc), target: bindLvalue(E, need(named.value ?? pos[1], 'the variable'), loc), good: g ? bindLvalue(E, g, loc) : null, loc };
    }
  }
  throw new ElabError(`textio procedure '${name}' is not supported`, loc);
}

// the argument i of a call of a built-in one, which has to be there (#11414: to_unsigned(3), $clog2(), an `open`)
export function given(args, i, name, loc) {
  if (args[i] == null) throw new ElabError(`missing argument ${i + 1} in call to '${name}'`, loc);
  return args[i];
}

export function bindBuiltin(E, name, rawArgs, expect, loc) {
  const args = positional(rawArgs);
  const A = i => bindExpr(E, given(args, i, name, loc), argumentType(E, name, i, args[i], expect), loc);
  const C = i => V.toNum(constOf(E, A(i), loc));
  const conv = (a, w, s, ext = a.t.s, kind) => fold({ k: 'conv', a, ext, t: kind === 'int' ? INT : vecT(w, s) });
  // (std_logic_arith's conversions: an unknown bit makes the whole result X, #11150)
  const arith = (a, w, s, ext = a.t.s) => fold({ k: 'conv', a, ext, arith: true, t: vecT(w, s) });
  const slv = n => ({ ...n, t: { ...n.t, mark: 'std_logic_vector' } });
  switch (name) {
    case 'rising_edge': case 'falling_edge': {
      const a = A(0);
      if (!edgeOperand(a) || (edgeOperand(a).part && a.t.w !== 1)) throw new ElabError(`${name} requires a signal`, loc);
      return { k: 'edge', ...edgeOperand(a), pos: name === 'rising_edge', t: BOOL };
    }
    case 'to_unsigned': return conv(A(0), C(1), false, true);
    case 'to_signed': return conv(A(0), C(1), true, true);
    // std_logic_arith's: the argument's type says how it is extended, an unsigned's and a std_logic's with 0s (#10049)
    case 'conv_unsigned': case 'conv_signed': return arith(A(0), C(1), name === 'conv_signed');
    case 'conv_std_logic_vector': return slv(arith(A(0), C(1), false));
    // (unknown bits: numeric_std's to_integer gives 0, std_logic_arith's conv_integer takes each as a 0, #11109)
    case 'to_integer': case 'conv_integer': case 'integer': case 'natural': case 'positive': {
      const a = slvNum(E, A(0));
      return a.t.kind === 'logic' ? fold({ k: 'conv', a, ext: a.t.s, t: INT, known: name === 'conv_integer' ? 'bits' : 'all' }) : conv(a, 32, true, a.t.s, 'int');
    }
    case 'real': { const a = A(0); return fold({ k: 'conv', a, ext: a.t.s, t: REAL }); }
    // boolean(c): a conversion to the type it already has (NEORV32: boolean(BOOT_MODE_SELECT = 0))
    case 'boolean': { const a = A(0); if (a.t.kind !== 'bool') throw new ElabError(`cannot convert to boolean`, loc); return a; }
    case 'resize': {
      const a = A(0), w = C(1);
      if (a.t.s && a.t.kind === 'logic' && w < a.t.w) return fold({ k: 'conv', a, ext: true, sres: true, t: vecT(w, true) });
      return conv(a, w, a.t.s);
    }
    case 'ext': return slv(arith(A(0), C(1), false, false));
    case 'sxt': { const a = A(0); return slv(arith(hasLength(a) ? castSlice(a, vecT(a.t.w, true)) : a, C(1), false, true)); }
    case 'unsigned': case 'std_logic_vector': case 'std_ulogic_vector': case 'to_stdlogicvector': case 'to_bitvector': case 'to_stdulogicvector': case 'bit_vector': {
      const a = fromArray(A(0), name, loc);
      if (a.t.kind === 'int') throw new ElabError(`cannot convert an integer with ${name}(); use to_unsigned(x, n)`, loc);
      const n = conv(a, a.t.w, false);
      // (std_logic_vector(u) / bit_vector(…) keep their type mark: overloads on the type, #72)
      const mark = name === 'unsigned' ? null : /bit/.test(name) ? 'bit_vector' : 'std_logic_vector';
      if (mark === 'bit_vector' && n.k === 'conv') n.strong = true;
      if (mark === 'bit_vector' && n.k === 'c' && n.val.h) return { ...n, val: V.weak(n.val, 0n), t: { ...n.t, mark } };
      if (hasLength(a)) return ofLength(n, lengthOf(a), n.t, ...(mark ? [{ ...n.t, mark }] : []));
      return mark ? { ...n, t: { ...n.t, mark } } : n;
    }
    case 'signed': { const a = fromArray(A(0), name, loc); return hasLength(a) ? castSlice(a, vecT(a.t.w, true)) : conv(a, a.t.w, true); }
    case 'std_logic': case 'to_stdulogic': return A(0);
    // (strong: an L / H / W made 0 / 1 / X, #3926)
    case 'to_01': case 'to_x01': case 'to_bit': { const a = A(0), n = fold({ k: 'conv', a, ext: a.t.s, strong: true, t: a.t }); return hasLength(a) ? ofLength(n, lengthOf(a), a.t, a.t) : n; }
    // std_logic_arith's, std_logic_unsigned's and std_logic_signed's (#11149): the count unsigned, whatever its type; shr of a signed
    // value, or of a std_logic_vector in std_logic_signed, brings in its leftmost bit
    case 'shl': case 'shr': {
      if (!E.arith && !E.slvArith) throw new ElabError(`'${name}' is not declared`, loc);
      const a = A(0), b = A(1), s = a.t.s || ((!!a.t.mark || openSigned(a)) && E.slvArith === 'signed'), t = { ...vecT(a.t.w, s), ...(a.t.mark ? { mark: a.t.mark } : {}) };
      if (a.t.kind !== 'logic' || b.t.kind !== 'logic') throw new ElabError(`${name}: the value and the count are vectors`, loc);
      if (hasLength(a) || hasLength(b)) noLength(name, loc);
      const x = s === !!a.t.s ? a : { k: 'conv', a, ext: s, t: vecT(a.t.w, s) };
      const r = fold({ k: 'bin', o: name === 'shl' ? '<<' : s ? '>>>' : '>>', a: x, b, t: { ...t, s }, moved: true });
      return s === !!a.t.s ? r : slv(fold({ k: 'conv', a: r, ext: s, t: vecT(a.t.w, a.t.s) }));
    }
    case 'shift_left': case 'shift_right': case 'rotate_left': case 'rotate_right': {
      const a = A(0), b = A(1);
      if (hasLength(a) && /^rot/.test(name)) noLength(name, loc);
      const o = name === 'shift_left' ? '<<' : name === 'shift_right' ? (a.t.s ? '>>>' : '>>') : name === 'rotate_left' ? 'rol' : 'ror';
      return withLength(o, fold({ k: 'bin', o, a, b, t: a.t, moved: true }), loc);
    }
    case 'and_reduce': case 'or_reduce': case 'xor_reduce': case 'nand_reduce': case 'nor_reduce': case 'xnor_reduce': {
      const o = { and_reduce: '&', or_reduce: '|', xor_reduce: '^', nand_reduce: '~&', nor_reduce: '~|', xnor_reduce: '~^' }[name];
      let a = A(0);
      // (the bits past a slice of a run-time length are zeros: copies of its first bit, for and)
      if (hasLength(a)) a = castSlice(a, vecT(a.t.w, /^n?and/.test(name)));
      return fold({ k: 'un', o, a, t: BIT });
    }
    case 'to_string': case 'to_bstring': return { k: 'image', a: A(0), t: STR, ts: true };
    case 'endfile': return { k: 'textio_eof', file: textioFile(E, args[0], loc), t: BOOL };
    case 'to_hstring': return { k: 'image', a: A(0), t: STR, hex: true };
    // ieee.math_real: ceil, floor, round, trunc, sqrt, log2, log10, log (natural, or to a base), exp, sign,
    // realmax, realmin (on reals; folded when constant, as in `constant W : natural := integer(ceil(log2(real(N))));`)
    case 'ceil': case 'floor': case 'round': case 'trunc': case 'sqrt': case 'log2': case 'log10': case 'log': case 'exp': case 'sign': case 'realmax': case 'realmin': {
      const ra = args.map((_, i) => { const a = A(i); return a.t.kind === 'real' ? a : fold({ k: 'conv', a, ext: !!a.t.s, t: REAL }); });
      if (!ra.length || ra.length > 2) throw new ElabError(`'${name}' takes one or two real arguments`, loc);
      return fold({ k: 'rfn', f: name, a: ra[0], b: ra[1], t: REAL });
    }
    case 'minimum': case 'maximum': {
      const as = boundType(E, args[0], args[1], null, loc), B = i => (as ? bindExpr(E, given(args, i, name, loc), as, loc) : A(i));
      const a = besideSigned(B(0), B(1)), b = besideSigned(B(1), a);
      const c = { k: 'bin', o: name === 'minimum' ? '<' : '>', a, b, t: BOOL, meta: true };
      return fold({ k: 'cond', c, a, b, t: a.t });
    }
    case 'now': return { k: 'now', t: TIME, unit: 1 };
    // a '-' of either operand is a don't care (#9708)
    case 'std_match': { const a = A(0), b = A(1); return fold({ k: 'bin', o: '==', a: strAsLogic(a, b), b: strAsLogic(b, a), t: BOOL, vh: true, match: 'std' }); }
  }
  throw new ElabError(`'${name}' is not declared`, loc);
}

// A cast of a to the type t (IEEE 1800-2017 6.24.1): the value a variable of t assigned a would have, a's carry kept when t is wider
// (#11165). cast: so sized, whatever its context (ctxSize)
function castOf(a, t) {
  ctxSize(a, Math.max(a.t.w, t.w));
  return fold({ k: 'conv', a, ext: a.t.s, cast: true, t });
}

// what asks for the type of its first argument alone
const SHAPE_OF = new Set(['$bits', '$left', '$right', '$low', '$high', '$size', '$increment', '$dimensions', '$unpacked_dimensions']);

// The type of a keyword that a cast names, or undefined; two: a 2-state one's
const castType = tn => ({ __proto__: null, int: { ...INT, two: true }, byte: { ...vecT(8, true), two: true }, shortint: { ...vecT(16, true), two: true }, longint: { ...vecT(64, true), two: true },
  bit: { ...BIT, two: true }, integer: INT, time: vecT(64), logic: BIT, reg: BIT })[tn];

/** SystemVerilog's cast to a size, W'(x): the value of the node a at W bits, extended by its own sign, its signedness kept; size:
 *  the node of W, a constant (#11173). */
function sizeCast(E, size, a, loc) {
  if (!isConstNode(size)) throw new ElabError('the size of a cast is a constant expression', loc);
  const v = constOf(E, size, loc), w = v.x || v.str !== undefined || v.real !== undefined ? 0 : V.toNum(v);
  if (!(w >= 1)) throw new ElabError('the size of a cast is a number of bits, 1 or more', loc);
  return castOf(a, vecT(w, a.t.s));
}

export function bindVlogCall(E, e, expect, loc) {
  const name = e.name;
  if (name === 'process::self') return svClasses(ElabError, loc).processSelf(e.args, loc);   // (#8665)
  // (a SystemVerilog string's method, #8782: s.len(); one that changes s, s.itoa(n), a statement; a method of a call's
  // result, f().g(), or of an element's, m[a][b].exists(k), #8665)
  const sm = e.recv ? recvMethod(E, e.recv, name, e.args, loc)
    : name[0] !== '$' && !E.sc.lookup(name) ? svMethod(E, name, e.args, loc, e.path, e.with) : null;
  if (sm?.method) return sm.call(false);   // (a class's method, #8804)
  if (name === '$cast') return svClasses(ElabError, loc).castNode(E, e.args, loc, false);   // (a class handle's, #8804)
  if (sm?.assign) throw new ElabError(`${sm.node.k === 'svq' ? ({ assoc: 'an associative array' }[sm.node.args[0].t.kind] ?? (sm.node.args[0].t.dyn ? 'a dynamic array' : 'a queue')) : 'a string'}'s ${name.slice(name.lastIndexOf('.') + 1)}() changes it: a statement, not a value`, loc);
  if (sm) return sm.node;
  if (name[0] === '$') {
    if (E.shapes && SHAPE_OF.has(name) && e.args[0]) E = E.shapes.within(E, e.args[0]);   // (#11252)
    const A = i => bindTo(E, given(e.args, i, name, loc), null, loc);   // (each self-determined)
    // the type of an argument that may be a type's name ($bits(my_t))
    const T = i => { const a = e.args[i]; if (a?.op === 'type') return elabType(E, a.type); const te = a?.op === 'ref' ? E.sc.lookup(a.name) : null; return te?.kind === 'type' ? te.t : A(i).t; };
    switch (name) {
      case '$signed': { const a = A(0); return fold({ k: 'conv', a, ext: a.t.s, t: vecT(a.t.w, true) }); }
      case '$unsigned': { const a = A(0); return fold({ k: 'conv', a, ext: a.t.s, t: vecT(a.t.w, false) }); }
      // SystemVerilog size cast W'(expr): the value at W bits, extended by its own sign, signedness kept
      case '$__size_cast': return sizeCast(E, bindTo(E, e.args[0], null, loc), A(1), loc);
      // a cast to a type T'(expr): signed'(x), unsigned'(x), int'(x), my_t'(x) (IEEE 1800-2017 6.24.1)
      case '$__type_cast': {
        const tn = e.args[0].name, qt = e.args[1]?.op === 'stream' && E.sc.lookup(tn)?.t;
        if (qt?.kind === 'queue') return bindExpr(E, e.args[1], qt, loc);   // (a stream as a queue, bit_q_t'({<< {p}}), #8665)
        // (as an integral type's value, my_enum'({<< bit {a}}): of that type's width, UVM's unpack macros, #8665)
        if (qt && (qt.kind === 'logic' || qt.kind === 'int' || qt.kind === 'integer')) return fold({ k: 'conv', a: bindExpr(E, e.args[1], { ...qt, enum: undefined }, loc), ext: false, t: qt });
        // (string'(x): an integral value's bytes as text, string'(s[0]) a character, #8665)
        if (tn === 'string' || E.sc.lookup(tn)?.t?.kind === 'str') return stringOf(A(1));
        const a = strVec(E, A(1));
        if (tn === 'signed' || tn === 'unsigned') return fold({ k: 'conv', a, ext: a.t.s, t: vecT(a.t.w, tn === 'signed') });
        if (['real', 'realtime', 'shortreal'].includes(tn)) return a.t.kind === 'real' ? a : fold({ k: 'conv', a, ext: !!a.t.s, t: REAL });   // (real'(n), #8665)
        const te = E.sc.lookup(tn);
        if (te?.kind === 'const') return sizeCast(E, bindTo(E, e.args[0], null, loc), a, loc);   // (P'(x), P a parameter, #11173)
        const t = te?.kind === 'type' ? te.t : castType(tn);
        if (!t || t.kind === 'array' || t.kind === 'real' || t.kind === 'str') throw new ElabError(`cast to '${tn}' is not supported`, loc);
        return castOf(a, t);
      }
      case '$clog2': {
        diag(E, '$clog2 is not supported by XST (ISE 14.7); use a constant function instead', loc, 'warning', 'Silinx');   // (Silinx's own message)
        const a = A(0);
        if (isConstNode(a)) {
          const v = V.toBig(constOf(E, a, loc));
          let r = 0; while ((1n << BigInt(r)) < v) r++;
          return { k: 'c', val: V.fromInt(r), t: INT };
        }
        // a non-constant argument (a constant function's own argument, #59): the number of powers of
        // two below the value, sum of (a > 2**i) for i < its width; folds when the call is evaluated
        const w = Math.max(1, a.t.w), ut = vecT(w, false);
        const ua = { k: 'conv', a, ext: !!a.t.s, t: ut };
        let sum = cI(0);
        for (let i = 0; i < w; i++) {
          const p2 = { k: 'c', val: V.fromInt(1n << BigInt(i), w, false), t: ut };
          const gt = { k: 'bin', o: '>', a: ua, b: p2, t: BIT };
          sum = { k: 'bin', o: '+', a: sum, b: { k: 'conv', a: gt, ext: false, t: INT }, t: INT };
        }
        return fold(sum);
      }
      case '$bits': {   // (a string literal's: 8 for each character, 5.9; a string's, 8 for each it holds then, 20.6.2; each dimension of an array counted, #11209)
        const t = T(0), bits = u => (u.kind === 'array' && !u.fields ? u.len * bits(u.elem) : u.w);
        if (t.kind !== 'str') return cI(bits(t));
        const a = A(0), v = strVec(E, a);
        return v.t.kind === 'str' ? fold({ k: 'bin', o: '*', a: { k: 'svs', op: 'len', args: [a], t: INT }, b: cI(8), t: INT }) : cI(v.t.w);
      }
      case '$sscanf': return svClasses(ElabError, loc).bindScan(E, e.args, loc);
      // (the run's plusargs, Simulate's Simulation Properties, #9118)
      case '$test$plusargs': case '$value$plusargs': return svClasses(ElabError, loc).bindPlusargs(E, name, e.args, loc);
      case '$typename': return { k: 'str', value: svClasses(ElabError, loc).typeName(T(0)), t: STR };   // (IEEE 1800-2017 20.6.1, #8665)
      // array queries (IEEE 1800-2017 20.7) of dimension d (1: the first unpacked one, or the
      // first packed one of a vector)
      case '$left': case '$right': case '$low': case '$high': case '$size': case '$increment': {
        if (T(0).kind === 'queue' && (!e.args[1] || V.toNum(constOf(E, A(1), loc)) === 1)) return svClasses(ElabError, loc).queueQuery(name, A(0));   // (a queue's, #8782: foreach over it)
        if (T(0).kind === 'str') {   // (a string's characters, 0 to len() - 1: foreach (s[i]), #8665)
          const len = { k: 'svs', op: 'len', args: [A(0)], t: INT }, last = { k: 'bin', o: '-', a: len, b: cI(1), t: INT };
          return { $left: cI(0), $low: cI(0), $right: last, $high: last, $size: len, $increment: cI(-1) }[name];
        }
        const dims = dimsOf(T(0));
        const d = e.args[1] ? V.toNum(constOf(E, A(1), loc)) : 1;
        if (d < 1 || d > dims.length) throw new ElabError(`${name}: no dimension ${d}`, loc);
        const { left, right } = dims[d - 1];
        const v = { $left: left, $right: right, $low: Math.min(left, right), $high: Math.max(left, right), $size: Math.abs(left - right) + 1, $increment: left >= right ? 1 : -1 }[name];
        return cI(v);
      }
      case '$dimensions': return cI(dimsOf(T(0)).length);
      // $countbits(e, c…): the number of bits of e equal (===) to one of the control bits (20.9)
      case '$countbits': case '$countones': case '$onehot': case '$onehot0': {
        const a = A(0);
        if (name === '$countbits') given(e.args, 1, name, loc);
        const ctl = name === '$countbits'
          ? [...new Set(e.args.slice(1).map((_, k) => { const v = constOf(E, A(k + 1), loc); return V.toBin(V.resize(v, Math.max(1, v.w))).slice(-1); }))]
          : ['1'];
        const bitLit = b => ({ k: 'c', val: V.fromBits(b), t: BIT });
        let sum = cI(0);
        for (let i = 0; i < a.t.w; i++) {
          const bit = { k: 'slice', base: a, lo: i, t: BIT };
          const hit = ctl.map(c => ({ k: 'bin', o: '===', a: bit, b: bitLit(c), t: BIT })).reduce((x, y) => ({ k: 'bin', o: '|', a: x, b: y, t: BIT }));
          sum = { k: 'bin', o: '+', a: sum, b: { k: 'conv', a: hit, ext: false, t: INT }, t: INT };
        }
        if (name === '$onehot') return fold({ k: 'bin', o: '==', a: sum, b: cI(1), t: BIT });
        if (name === '$onehot0') return fold({ k: 'bin', o: '<=', a: sum, b: cI(1), t: BIT });
        return fold(sum);
      }
      // $isunknown(e): a bit of e is x or z (the reduction xor of e is x)
      case '$isunknown': { const a = A(0); return fold({ k: 'bin', o: '===', a: { k: 'un', o: '^', a, t: BIT }, b: { k: 'c', val: V.X1, t: BIT }, t: BIT }); }
      // real math functions of constant arguments (20.8)
      case '$floor': case '$ceil': case '$sqrt': case '$ln': case '$log10': case '$exp': case '$pow': case '$sin': case '$cos': case '$tan': case '$asin': case '$acos': case '$atan': case '$atan2': case '$hypot': case '$sinh': case '$cosh': case '$tanh': {
        // (an argument known at run time only: evaluated by the simulator)
        const ns = e.args.map((_, k) => A(k));
        if (!ns.every(isConstNode)) {
          const ra = ns.map(a => (a.t.kind === 'real' ? a : fold({ k: 'conv', a, ext: !!a.t.s, t: REAL })));
          return fold({ k: 'rfn', f: name, a: ra[0], b: ra[1], t: REAL });
        }
        const r = ns.map(n => { const v = constOf(E, n, loc); return n.t.kind === 'real' ? V.toReal(v) : Number(V.toDec(v, !!n.t.s)); });
        const f = { $floor: Math.floor, $ceil: Math.ceil, $sqrt: Math.sqrt, $ln: Math.log, $log10: Math.log10, $exp: Math.exp, $pow: Math.pow, $sin: Math.sin, $cos: Math.cos, $tan: Math.tan, $asin: Math.asin, $acos: Math.acos, $atan: Math.atan, $atan2: Math.atan2, $hypot: Math.hypot, $sinh: Math.sinh, $cosh: Math.cosh, $tanh: Math.tanh }[name];
        return { k: 'c', val: V.real(f(...r)), t: REAL };
      }
      case '$time': case '$stime': return { k: 'sys', name, args: [], t: vecT(64) };
      case '$realtime': return { k: 'sys', name, args: [], t: REAL };
      case '$fopen': return { k: 'sys', name, args: [], t: vecT(32) };   // (file output goes to the log)
      case '$sformatf': return { k: 'sys', name, args: e.args.map((_, i) => { const a = A(i); ctxSize(a, a.t.w); return a; }), t: STR };
      case '$random': return { k: 'sys', name, args: e.args.length ? [bindLvalue(E, e.args[0], loc)] : [], t: INT };
      case '$urandom': return { k: 'sys', name, args: [], t: vecT(32) };
      case '$urandom_range': return { k: 'sys', name, args: e.args.map((_, i) => A(i)), t: vecT(32) };
      case '$rtoi': { const a = A(0); return fold({ k: 'conv', a, ext: true, rtoi: true, t: INT }); }   // truncates
      case '$itor': { const a = A(0); return fold({ k: 'conv', a, ext: a.t.s, t: REAL }); }
      case '$realtobits': case '$bitstoreal': return A(0);
      case '$get_coverage': return svClasses(ElabError, loc).getCoverageNode();   // (the covergroups', #8829)
      case '$__interface': return svClasses(ElabError, loc).vifValue(E, e, loc);
      case '$__dpi': return svClasses(ElabError, loc).dpiCall(E, e, loc);   // (an imported function's body, #8852)   // (an instance as a virtual interface's value, #8836)
    }
    throw new ElabError(`system function ${name} is not supported`, loc);
  }
  let entry = lookupScoped(E, name, loc);   // (p::f(), T::f(), #8665)
  // a recursive call: inside the function its name is the return variable; find the function
  for (let sc = E.sc; entry && entry.kind !== 'func' && sc; sc = sc.parent) { const x = sc.local(name); if (x && x.kind === 'func') entry = x; }
  if (!entry && (e.path || name.includes('.'))) entry = hierResolve(E, name, e.path, loc)?.entry || null;   // top.f(x), blk.f(x)
  if (!entry && THIS_CALLS.has(name) && E.sc.lookup('this')) return thisCall(E, name, e.args, loc, false, e.with);
  if (name === 'std::randomize') return svClasses(ElabError, loc).stdRandomizeNode(E, e.args, e.with, loc, false);   // (#8821)
  if (!entry || entry.kind !== 'func') throw new ElabError(`function '${name}' is not declared`, loc);
  return bindCall(E, entry, e.args, name, loc);
}

// The VHDL type of a bound vector's expression, for the choice of an overload: { s: signed, mark: 'std_logic_vector' |
// 'bit_vector', none for unsigned and signed }, or null where its operands do not say (a literal, an & of bits). An
// operator's node has its value's width and sign alone, so its type is its operands' (#10477): `not x`, `x and y` and
// `x & y` are of x's type, with std_logic_unsigned or std_logic_signed `x + y` too; a function's result is of the declared
// one, a conversion of its own. Its comparisons too (elab-expr.js, #11109). (With a stack of its own: a chain of thousands of operators nests as deep, #3375.)
export function argType(n) {
  const todo = [n];
  let found = null;
  while (todo.length) {
    const x = todo.pop(), t = x.t;
    if (t.kind !== 'logic' || t.scalar) continue;
    if (t.mark) return { s: false, mark: t.mark };
    if (x.k === 'c' && x.src) todo.push(x.src);   // (a constant expression)
    else if (x.k === 'un' || (x.k === 'conv' && x.strong && t === x.a.t)) todo.push(x.a);   // (to_x01(x) is of x's type)
    else if (x.k === 'bin') todo.push(x.b, x.a);
    else if (x.k === 'cat') todo.push(...x.parts);
    else if (x.k === 'slice' || x.k === 'pslice' || x.k === 'dslice') todo.push(x.base);
    else if (x.k === 'call' && x.fn.retType?.mark) return { s: false, mark: x.fn.retType.mark };
    else if (x.k !== 'c' || x.strText === undefined || t.s) found ??= { s: !!t.s };
  }
  return found;
}

/** Whose operators compare the vectors a and b, or the one beside an integer (#11109): 'arith', std_logic_arith's (its unsigned and signed, and a
 *  std_logic_vector with std_logic_unsigned / _signed); true, numeric_std's; null: VHDL's own, value by value. */
export function vectorRule(E, a, b) {
  const t = [a, b].filter(x => x.t.kind === 'logic' && !untyped(x)).map(argType).find(Boolean);
  if (!t && E.slvArith === 'signed' && [a, b].some(x => x.t.kind === 'logic' && x.t.s)) return 'arith';   // (a literal beside an integer, #11670)
  return !t || (t.mark && !E.slvArith) ? null : t.mark || E.arith ? 'arith' : true;
}

export const sameType = (t, pt) => !!t?.s === !!pt.s && (t?.mark || '') === (pt.mark || '');
// (the name of an array's type: a slice's is its array's)
const arrayName = n => { while (n.k === 'aslice') n = n.base; return n.t.name; };
// (the elements of an array whose type has no name here: of a type like pt?)
const alike = (t, pt) => t?.kind === pt?.kind && (t.kind === 'logic' ? !!t.scalar === !!pt.scalar && sameType(t, pt) : !t.name || !pt.name || t.name === pt.name);

/** Is the expression x (the parser's) a character literal? */
export const isChar = x => !!(x && ((x.op === 'str' && x.char) || (x.op === 'lit' && x.scalar && x.ch)));

// VHDL overloaded subprogram: the alternative whose parameter types fit the actuals (first
// exactly - signedness, type marks -, then with what has no type of its own, a string literal or an array's slice, of any
// that it can have ('open', #12023), then by kind of type); the last declared one otherwise.
export function pickOverload(E, entry, rawArgs, loc, expect = null) {
  if (!entry.alts) return entry;
  let acts;
  try {
    acts = rawArgs.map(a => {
      const x = a?.named !== undefined ? a.value : a;
      const lits = sharedLiteral(E, x) ?? (sharedCall(E, x) && pickOverload(E, E.sc.lookup(x.name), x.args, loc, 'all').map(f => ({ t: elabType(f.E, f.decl.returnType, true) })));   // (nxt(idle): of the types it may give)
      return a == null ? null : x.op === 'aggregate' ? { named: a.named, items: x.items, shared: sharedChoice(E, x.items) } : lits ? { named: a.named, lits } : { named: a.named, n: bindExpr(E, x, null, loc), cat: x.op === 'concat' && x };
    });
  } catch (e) {
    if ((e instanceof ElabError || e instanceof SimError) && !e.callNesting && !e.whichCall) return expect === 'all' ? entry.alts : entry;
    throw e;
  }
  const fitsType = (n, pt, strict) => {
    const at = n.t;
    if (at.kind === 'str' && pt.kind === 'logic') return !pt.scalar && strAsLogic(n, { t: pt }) !== n;
    if (pt.kind !== at.kind) return false;
    switch (pt.kind) {
      case 'logic':
        if (pt.scalar ? !(at.w === 1 && at.scalar) : at.scalar) return false;
        if (!strict || pt.scalar) return true;
        { const own = n.bare ? null : argType(n); return (strict === 'open' && !own) || sameType(own, pt); }
      case 'enum': return at.name === pt.name;
      case 'array': {
        const name = arrayName(n);
        return !strict || !pt.name || name === pt.name || (strict === 'open' && !name && !pt.fields && alike(at.elem, pt.elem));
      }
      default: return true;
    }
  };
  // an aggregate, by its items (#10468): each an element's value of an array, a field's of a record, a bit of a vector
  const own = new Map();   // (an item's expression -> its node, with no context's type; null: it has none of its own)
  const itemFits = (x, pt, strict) => {
    if (x.op === 'aggregate') return aggFits(x.items, pt, strict);
    const lits = sharedLiteral(E, x);
    if (lits) return lits.some(l => fitsType(l, pt, strict));
    if (!own.has(x)) { let n = null; try { n = bindExpr(E, x, null, loc); } catch (e) { if (!(e instanceof ElabError || e instanceof SimError) || e.callNesting) throw e; } own.set(x, n); }
    const n = own.get(x);
    return !n || (isChar(x) && (pt.char || (pt.kind === 'logic' && pt.scalar))) || fitsType(n, pt, strict);
  };
  let withParts = false;   // (its items its elements first, as VHDL-93 has them: (x, x) is two words before it is a vector of x & x)
  // (one with parts, VHDL-2008's, #11965: each of the type itself, their elements as many as its own; null: no part among them)
  const partsFit = (items, pt, strict) => {
    const el = pt.kind === 'array' ? pt.elem : BIT, one = items.map(i => itemFits(i.value, el, strict)), text = n => (n?.t.kind === 'str' ? strAsLogic(n, { t: pt }) : n);
    const nodes = items.map(({ value: x }) => (isChar(x) || pt.kind !== 'logic' ? own.get(x) : text(own.get(x))));   // ("10": a vector's; v(0 downto 0) is one too)
    const rows = nodes.map(n => !!n && (isPart(E, n, pt) || (pt.kind === 'logic' && n.t.kind === 'logic' && !n.t.scalar))), size = t => (t.kind === 'array' ? t.len : t.w);
    if (!rows.includes(true)) return null;
    const known = !pt.unconstrained && items.every(i => !i.choices) && !nodes.some(n => n && (n.t.moving || hasLength(n)));
    if (known && nodes.reduce((a, n, k) => a + (rows[k] ? size(n.t) : 1), 0) !== size(pt)) return false;
    return rows.every((row, k) => (row ? fitsType(nodes[k], pt, strict || 'open') : one[k]));   // (never by its kind alone)
  };
  const aggFits = (items, pt, strict) => {
    const open = items.some(i => i.choices?.includes('others')), choices = items.flatMap(i => i.choices ?? [null]), F = pt.fields;
    if (F) {
      const at = (c, k) => (c === null ? F[k] : F.find(f => f.name === c.name)), given = choices.map((c, k) => (c === 'others' ? null : at(c, k)));
      if (choices.some((c, k) => c !== 'others' && !given[k]) || (!open && choices.length !== F.length)) return false;
      let k = 0;
      return items.every(i => (i.choices ?? [null]).every(c => {
        const f = given[k++];
        return (c === 'others' ? F.filter(x => !given.includes(x)) : [f]).every(x => itemFits(i.value, x.t, strict));
      }));
    }
    if ((pt.kind !== 'array' && (pt.kind !== 'logic' || pt.scalar)) || !indexedBy(E, choices, pt.ix)) return false;
    const parts = partsFit(items, pt, strict);
    if (parts !== null) return withParts && parts;
    if (pt.unconstrained ? open : !open && !choices.some(c => c?.range) && choices.length !== (pt.kind === 'array' ? pt.len : pt.w)) return false;
    return items.every(i => itemFits(i.value, pt.kind === 'array' ? pt.elem : BIT, strict));
  };
  // a character literal ('q') is a character, not a one-character string (it binds as either)
  const charLit = k => { const r = rawArgs[k]; const x = r && r.named !== undefined ? r.value : r; return isChar(x?.op === 'qualified' && x.type === 'character' ? x.expr : x); };
  let joined = expect === 'all' || acts.some(a => a?.lits || a?.shared);   // (an & of vectors may be an array of them: the function that gives the array wanted, or the only one, #12067)
  const fits = (alt, strict) => {
    const ps = alt.decl.params, used = new Set();
    if (acts.length > ps.length) return false;
    for (let k = 0; k < acts.length; k++) {
      const a = acts[k];
      if (!a) continue;
      const i = a.named !== undefined ? ps.findIndex(p => p.name === a.named) : k;
      if (i < 0) return false;
      used.add(i);
      let pt;
      try { pt = elabType(alt.E, ps[i].type, true); } catch { return false; }
      if (charLit(k)) { if (pt.char) continue; if (pt.kind === 'str' && strict) return false; }
      if (a.items ? !aggFits(a.items, pt, strict) : a.lits ? !a.lits.some(l => fitsType(l, pt, strict)) : !fitsType(a.n, pt, strict) && !(joined && joins(a.cat, pt) && a.n.t.kind === 'logic')) return false;
    }
    return ps.every((p, i) => used.has(i) || p.default);
  };
  const able = joined ? entry.alts.filter(a => fits(a, 'open')) : [];
  if (expect === 'all') return able;
  if (able.length) return oneResult(able, expect, loc);   // (by the type wanted of it, #12047)
  if (expect?.kind === 'array' && acts.some(a => a?.cat)) {
    joined = true;
    const it = entry.alts.filter(a => a.decl.returnType && alike(expect, elabType(a.E, a.decl.returnType, true)) && fits(a, 'open'));   // (a slice's type has no name)
    if (it.length === 1) return it[0];
    joined = false;
  }
  for (const [strict, parts] of [[true, false], ['open', false], [true, true], ['open', true], [false, false], [false, true]]) {
    withParts = parts;
    const alt = entry.alts.find(a => fits(a, strict));
    if (alt) return alt;
  }
  joined = true;
  const it = entry.alts.filter(a => fits(a, 'open'));
  return it.length === 1 ? it[0] : entry;
}

// The expected type of a subprogram's k-th actual when it is an aggregate: its parameter's type,
// if constrained (a function's or a procedure's, #4411) or, VHDL's, an unconstrained array of other than bits
// (#10459), or a vector with no range for named choices (#11617), or VHDL's & for a parameter of an array type (#10396); null otherwise
export function aggregateParamType(entry, k, a, E) {
  const text = entry.E?.lang === 'vhdl' && (a?.op === 'str' || a?.op === 'lit');   // (a string literal, #11311; a character, #12088)
  const several = a?.op === 'apply' && !a.pkg && entry.E?.lang === 'vhdl' && !!E.sc.lookup(a.name)?.alts;   // (a call that its result may settle, #12047)
  if (a?.op !== 'aggregate' && a?.op !== 'pattern' && a?.op !== 'concat' && !text && !several && !sharedLiteral(E, a)) return null;   // (an aggregate; a SystemVerilog '{…}, #8665)
  let at = null;
  try { at = elabType(entry.E, entry.decl.params[k].type, true); } catch { at = null; }
  if (text) return isText(a, at) || (isChar(a) && at?.kind === 'enum') ? at : null;
  if (several) return at?.kind === 'array' || sharedCall(E, a) ? at : null;
  if (a.op === 'ref') return enumOf(at);   // (a literal of more than one type, #11944)
  return at && (a.op === 'concat' ? joins(a, at) : !at.unconstrained || (a.op === 'aggregate' && (at.kind === 'array' || (at.kind === 'logic' && a.items.some(i => i.choices))))) ? at : null;
}

/** Parameter k's default value of subprogram entry's call (self: its first actual): a method's bound in its class, this
 *  the call's object (UVM's `trigger(T data = get_default_data())`, IEEE 1800-2017 13.5.3, #8665); others' as written. */
export function paramDefault(E, entry, k, self, loc) {
  const p = entry.decl.params[k], d = p?.default;
  if (!d || E.lang !== 'verilog' || entry.decl.params[0]?.name !== 'this' || self?.op !== 'bound' || !entry.E) return d;
  const sc = new Scope(entry.E.sc);
  sc.def('this', { kind: 'node', node: self.node });
  return { op: 'bound', node: bindExpr({ ...entry.E, sc, fb: E.fb, inProcess: E.inProcess }, d, null, p.loc ?? loc) };
}

// an actual (n: a bound) of a string parameter: a literal of std_logic characters is its text (#9637)
export const textActual = (E, n, a, pt, loc) => (pt?.kind === 'string' || (pt?.kind === 'named' && stdTypeName(pt.name)?.kind === 'string')
  ? asText(E, n, a, loc) : n);

/** n, an array's value (bound), where one of type t takes it: its elements turned when their directions are opposite, as
 *  they correspond left to right (#10271); its own bounds otherwise, and so of an unconstrained t's. */
export function turnTo(n, t) {
  if (!t || t.unconstrained || !opposed(n.t, t)) return n;
  const as = (a, b) => (!opposed(a, b) ? a : a.kind === 'queue' ? b : { ...a, ...(!!a.desc !== !!b.desc && { left: a.right, right: a.left, desc: !!b.desc }), elem: as(a.elem, b.elem) });
  return fold({ k: 'turn', a: n, t: as(n.t, t) });
}

export function bindCall(E, entry, rawArgs, name, loc, expect = null) {
  if (entry.method) return svClasses(ElabError, loc).callNode(E, bindExpr(E, { op: 'ref', name: 'this' }, null, loc), entry.mname, rawArgs, loc, false);   // (a class's method in another: this's, #8804)
  entry = pickOverload(E, entry, rawArgs, loc, expect);
  const decl = entry.decl;
  if (decl.kind === 'task') throw new ElabError(`'${name}' is a procedure/task, not a function`, loc);
  if (rawArgs.filter(a => !(a && a.named !== undefined)).length > decl.params.length) throw new ElabError(`too many arguments in call to '${name}'`, loc);
  // named association
  let argExprs = new Array(decl.params.length).fill(null);
  rawArgs.forEach((a, k) => {
    if (a && a.named !== undefined) {
      const idx = decl.params.findIndex(p => p.name === a.named);
      if (idx < 0) throw new ElabError(`'${name}' has no parameter '${a.named}'`, loc);
      if (argExprs[idx]) throw new ElabError(`parameter '${a.named}' of '${name}' is given twice`, loc);
      argExprs[idx] = a.value;
    } else argExprs[k] = a;
  });
  argExprs = argExprs.map((a, k) => a || paramDefault(E, entry, k, argExprs[0], loc) || null);   // (default values)
  const args = argExprs.map((a, k) => {
    if (!a) throw new ElabError(`missing argument '${decl.params[k].name}' in call to '${name}'`, loc);
    const n = strVec(E, bindExpr(E, a, aggregateParamType(entry, k, a, E), loc));
    // a std_logic string literal (kept as a string in report messages) for a vector parameter
    const pt = decl.params[k].type;
    if (E.lang === 'vhdl' && n.t.kind === 'str' && pt && (pt.kind === 'logic' || (pt.kind === 'named' && stdTypeName(pt.name)?.kind === 'logic'))) return openBounds(entry, k, strAsLogic(n, { t: { kind: 'logic' } }), a);
    return openBounds(entry, k, textActual(E, n, a, pt, loc), a);
  });
  checkCallNesting(E, loc);
  if (E.lang === 'vhdl' && args.some(hasLength)) return withLengthsOf(E, entry, args, loc);
  const fn = boundFunction(entry, args, loc);
  if (E.lang === 'vhdl' && (fn.recursive || fn.turns)) return withLengthsOf(E, entry, args, loc);   // (#10695)
  args.forEach((a, k) => { args[k] = turnTo(a, fn.params[k]?.t); });
  if (decl.kind === 'task' || !fn.retT) throw new ElabError(`'${name}' is a procedure/task, not a function`, loc);
  // (a value for a string parameter: its text, as an assignment's, #8812)
  args.forEach((a, k) => { if (E.lang === 'verilog' && fn.params[k].t.kind === 'str') args[k] = stringOf(a); else if (E.lang === 'verilog') ctxSize(a, fn.params[k].t.w); });
  // a function's output / inout arguments (SystemVerilog f(k, o) in an expression): the actuals
  // are assigned when it returns
  const outs = decl.params.map((p, k) => (p.dir === 'out' || p.dir === 'inout') && argExprs[k] && isLvalueExpr(argExprs[k]) ? bindLvalue(E, argExprs[k], loc) : null);
  if (outs.some(Boolean)) return { k: 'call', fn, args, t: resultType(fn, args), outTargets: outs, loc };
  const len = fn.lengthFn && fold({ k: 'call', fn: fn.lengthFn, args, t: INT });   // (its result's length, #10547)
  return fold({ k: 'call', fn, args, t: resultType(fn, args), ...(len && { len }) });
}

// a VHDL function's call with an actual of a run-time length, which its parameter knows (#10694)
function withLengthsOf(E, entry, args, loc) {
  const { decl } = entry, diags = entry.E.ctx.design.diags;
  const bound = bindLengths(E, args, a => boundFunction(entry, a, loc), openParam(entry), diags, a => bindTurns(E, a, x => boundFunction(entry, x, loc), x => boundFunction(entry, x, loc, null, true), diags, loc));
  const call = ({ fn, args: as }) => {
    if (decl.kind === 'task' || !fn.retT) throw new ElabError(`'${decl.name}' is a procedure/task, not a function`, loc);
    const own = as.map((a, k) => turnTo(a, fn.params[k]?.t));
    const len = fn.lengthFn && fold({ k: 'call', fn: fn.lengthFn, args: own, t: INT });
    return fold({ k: 'call', fn, args: own, t: resultType(fn, own), ...(len && { len }) });
  };
  return bound.lengths ? chooseLength(bound, call) : call(bound);
}

/** n, the actual (written a) of parameter k: with its bounds when the parameter has none of its own (#11339). */
export const openBounds = (entry, k, n, a) => (entry.E?.lang === 'vhdl' && n.t.kind === 'logic' && !n.t.scalar && openParam(entry)(k) ? withBounds(n, a) : n);

/** Whether parameter k of a VHDL subprogram takes its actual's length: an unconstrained vector it reads. */
export const openParam = entry => k => {
  const p = entry.decl.params[k];
  return !!p && p.dir !== 'out' && p.dir !== 'inout' && String(p.class || '').toLowerCase() !== 'signal' && !!elabType(entry.E, p.type, true).unconstrained;
};

// Bound function / procedure for these argument types (cached per argument types).
// VHDL: when the generic binding fails (e.g. a width depends on an integer parameter:
// `variable r : std_logic_vector(n-1 downto 0)`, `to_unsigned(i, w)`), the subprogram is bound
// again with its constant integer arguments known as constants (cached per argument value).
// The cache key of an argument's type: its kind, width and sign, and for a vector or an array its
// index range and direction (an unconstrained parameter takes them: 'range, 'left, indexing)
const argTypeKey = t => `${t.kind}${t.w}${t.s ? 's' : ''}${t.moving ? 'm' : ''}`
  + (t.kind === 'array' ? `[${t.left}:${t.right}${t.desc ? 'd' : ''}x${t.len}]{${t.elem ? argTypeKey(t.elem) : ''}}`
    : t.open ? (t.both ? 'ob' : t.sdesc ? 'od' : 'o') : t.sleft !== undefined ? `[${strBounds(t)}]` : t.kind === 'logic' && t.left !== undefined ? `[${t.left}:${t.right}${t.desc ? 'd' : ''}]` : '');

/** (exact: bound for the values of its constant integer arguments, whatever its generic binding.) */
export function boundFunction(entry, args, loc, sigActuals = null, exact = false) {
  const decl = entry.decl;
  const keyOf = as => as.map(a => argTypeKey(a.t) + (entry.E.lang === 'vhdl' ? ownKey(a) : '')).join(',');
  let key = keyOf(args); if (entry.turn && entry.E.lang === 'vhdl' && !entry.cache.has(key)) key = keyOf(args = args.map(looseString));
  const consts = new Map();
  if (entry.E.lang === 'vhdl') {
    decl.params.forEach((p, k) => {
      const a = args[k];
      if (!sigActuals?.[k] && a && a.k === 'c' && a.t.kind === 'int' && p.dir !== 'out' && p.dir !== 'inout' && String(p.class || '').toLowerCase() !== 'variable') consts.set(k, a.val);
    });
  }
  if (!exact && !sigActuals && entry.cache.has(key)) {
    const fn = entry.cache.get(key);
    if (!fn.needsConsts && !fn.body) fn.recursive = true;   // (called while it is bound; the synthesis tells it, synth-tables.js)
    if (!fn.needsConsts && !(consts.size && fn.lengthFn)) return fn;
  } else if (consts.size && !exact) {
    // try the generic binding; on errors, fall back to the per-constant one
    const diags = entry.E.ctx.design.diags, n0 = diags.length;
    let fn = null;
    try { fn = bindSubprogram(entry, args, key, sigActuals, null); } catch (e) { if ((!(e instanceof ElabError) && !(e instanceof SimError)) || e.callNesting) throw e; }
    const good = fn && !diags.slice(n0).some(d => d.severity === 'error');
    if (good && !fn.lengthFn) return fn;   // (one whose result's length is its arguments': bound with their values, #10547)
    if (!good) { diags.length = n0; if (!sigActuals) entry.cache.set(key, { needsConsts: true }); }
  } else if (!exact) {
    return bindSubprogram(entry, args, key, sigActuals, null);
  }
  if (!consts.size) {
    // (bound with constants alone until now, its body in error without them: bound again, its own errors told, #11414)
    const fn = entry.cache.get(key);
    return fn?.needsConsts ? bindSubprogram(entry, args, key, sigActuals, null) : fn;
  }
  const ckey = key + '|' + [...consts].map(([k, v]) => `${k}=${V.toDec(v, true)}`).join(',');
  if (!sigActuals && entry.cache.has(ckey)) {
    const fn = entry.cache.get(ckey);
    if (!fn.body) fn.recursive = true;
    return fn;
  }
  return bindSubprogram(entry, args, ckey, sigActuals, consts, exact);
}

function bindSubprogram(entry, args, key, sigActuals, consts, exact = false) {
  const { decl, E: DE } = entry;
  const fb = new FrameBuilder(DE.outerFb);
  const sc = new Scope(DE.sc);
  // inTask: a Verilog task or a VHDL procedure, which may assign the signals it sees (a function should not)
  const FE = { ...DE, sc, fb, inProcess: true, inFunction: true, inTask: decl.kind === 'task' || !decl.returnType, subName: decl.name, entry: DE.lang === 'vhdl' ? [] : null,
    // (an automatic one's static variables, static T m;: one per declaration, every binding's, #9093)
    autoStatics: DE.lang === 'verilog' && decl.automatic ? (entry.autoStatics ??= new Map()) : null };
  const fn = { name: decl.name, params: [], body: null, retSlot: null, retT: null, impure: false, level: fb.level, loc: decl.loc, file: DE.file, task: decl.kind === 'task', said: DE.ctx.design.diags.length };
  if (DE.lang === 'vhdl') { FE.boundFn = fn; FE.turn = exact || !!entry.turn; }   // (a turn of one that calls itself: elab-stmt.js)
  if (DE.inPackage) fn.scope = `${DE.inst.path}::${decl.name}`;   // (its %m: p::f, UVM's uvm_instance_scope, #8665)
  // a Verilog task or function that is not automatic: its variables are static (the simulator keeps
  // them from one call to the next; one set per declaration, so per instance of its module)
  if (DE.lang === 'verilog' && !decl.automatic) fn.static = entry.static ??= Symbol(decl.name);
  if (!sigActuals) entry.cache.set(key, fn);
  if (DE.lang === 'verilog') namedTask(DE, FE, fn);
  const fail = () => { if (!sigActuals && entry.cache.get(key) === fn) entry.cache.delete(key); };
  let ok = false;
  callDepth++;
  entry.turn = (entry.turn ?? 0) + 1;
  try {
    const lengths = [];   // (the lengths and bounds known at run time only, after the parameters, #10694)
    decl.params.forEach((p, k) => {
      if (sigActuals?.[k]) {
        const a = sigActuals[k];
        // (with the bounds and the direction its own subtype gives, its elements the actual's left to right, #10272)
        const own = n => n && aliasBounds(FE, p, n, decl.name), rv = own(a.rv);
        sc.def(p.name, { kind: 'alias', rv, lv: own(a.lv), t: rv.t });
        fn.params.push({ alias: true, dir: p.dir, name: p.name, lv: own(a.lv) });
        return;
      }
      let t = stringFor(elabType(FE, p.type, true), args[k]?.t), own = null;
      if (DE.lang === 'vhdl' && args[k]) elementsFit(t, args[k].t, `the parameter '${p.name}' of '${decl.name}'`, p.loc);
      if (t.partial) t = settled(t, args[k]?.t ?? t, `the parameter '${p.name}' of '${decl.name}'`, p.loc);   // (#11966)
      else if ((t.unconstrained || (t.kind === 'logic' && t.w === 1 && p.type.kind === 'logic' && !p.type.range && args[k] && args[k].t.w > 1 && DE.lang === 'vhdl')) && args[k]) {
        t = { ...args[k].t };
        delete t.unconstrained;
        if (DE.lang === 'vhdl' && p.dir !== 'out' && p.dir !== 'inout') own = ownSlots(fn, fb, args[k], p.name, lengths);
      }
      const i = fb.alloc(t, defaultValue(t, DE.lang), p.name);
      if (consts?.has(k)) sc.def(p.name, { kind: 'const', val: fitVal(consts.get(k), t), t });
      else sc.def(p.name, { kind: 'loc', i, t, lvl: fb.level, ...(own && { own }) });
      fn.params.push({ i, t, dir: p.dir, name: p.name, ...(own && { own: true }) });
    });
    fn.params.push(...lengths);
    let retOpen = false, retArray = false;
    if (decl.returnType) {
      let rt = entry.results?.get(key) ?? elabType(FE, decl.returnType, true);
      FE.retArray = fn.retType = rt;   // (as declared: an & returned, #10396; an overload's argument, #10477)
      if (rt.partial) retArray = true;   // (its elements' bounds: the returned values', #11966)
      else if (rt.unconstrained) {
        // provisional (recursive calls): refined from the return statements below
        retOpen = rt.kind === 'logic';
        retArray = rt.kind === 'array' && args[0]?.t.kind !== 'array';
        rt = args[0] ? { ...args[0].t } : vecT(1);
        delete rt.unconstrained;
        if (decl.returnType.signed !== undefined && rt.kind === 'logic') rt.s = !!decl.returnType.signed;
      }
      fn.retT = rt;
      if (!retOpen) FE.retT = rt;   // (aggregates in return statements)
      if (decl.retVar) {
        fn.retSlot = fb.alloc(rt, defaultValue(rt, DE.lang), decl.retVar);
        sc.def(decl.retVar, { kind: 'loc', i: fn.retSlot, t: rt, lvl: fb.level });
      }
    }
    const open = [];   // (an unconstrained vector's returned values)
    const body = () => {
      for (const d of decl.decls) bindDecl(FE, d);
      fn.body = bindBlock(FE, decl.body, decl.loc);
      if (FE.entry?.length) fn.body.stmts.unshift(...FE.entry);
      if (retOpen) {
        // unconstrained return type (VHDL): the width of the returned values, when they agree, with the declared type's sign and mark (#9955)
        const ws = new Set();
        walk(fn.body, x => { if (x.k === 'ret' && x.value && x.value.t) open.push(x.value), ws.add(x.value.t.kind === 'logic' ? x.value.t.w : -1); });
        // (its calls of itself had the provisional width)
        if (fn.recursive && (ws.size > 1 || !ws.has(fn.retT.w))) fn.differs = true;
        if (ws.size === 1 && !ws.has(-1)) fn.retT = { ...vecT([...ws][0], !!FE.retArray.s), ...commonBounds(open.filter(x => x.fn !== fn)), ...markOf(open.some(x => x.t.moving) ? { moving: true } : FE.retArray) };
      }
      if (retArray) {
        // (an unconstrained array's: the first returned one's bounds, the others' elements left to right with its, #10271)
        const rets = [];
        walk(fn.body, x => { if (x.k === 'ret' && x.value?.t.kind === 'array') rets.push(x); });
        if (fn.retT.partial && (!rets.length || fn.recursive || rets.some(x => !sameSize(x.value.t, rets[0].value.t)))) throw new ElabError(`'${decl.name}' returns no value whose elements' length is known, or values of two lengths: give its result a type with bounds, a subtype`, decl.loc);
        if (rets.length) fn.retT = fn.retT.partial ? settled(fn.retT, rets[0].value.t, `the result of '${decl.name}'`, decl.loc) : rets[0].value.t;
        for (const x of rets) x.value = turnTo(x.value, fn.retT);
      }
      stringResult(FE, entry, key, fn); finishFn(fn, fb, fail);
      if (open.some(hasLength) && open.every(x => x.t.kind === 'logic')) movingResult(fn, open, FE.retArray);
    };
    if (callDepth > DEFER_DEPTH && DE.lang === 'verilog' && !sigActuals && !consts) {
      fn.pending = fn.impure = true;   // (folded by no constant expression while it waits)
      deferred.push({ fn, body, depth: chainBase + callDepth, fail });
    } else body(); ok = true;
  } catch (e) {
    fail();
    throw e;
  } finally {
    callDepth--;
    entry.turn--;
    if (!callDepth && !draining && (deferred.length || dirty.length)) { if (ok) drainDeferred(); else abandon(); }
  }
  if (fn.again) { DE.ctx.design.diags.length = fn.said; fail(); return bindSubprogram(entry, args, key, sigActuals, consts, exact); }   // (#12196)
  return fn;
}

// Calls past DEFER_DEPTH (#8665: UVM's reach 51 levels, past MAX_CALL_NESTING): the Verilog subprogram's body bound
// once the outermost call's is, from that depth, not inside its caller's (JavaScript's stack, #3612); its callers'
// purity, outer frame and reads / writes, worked out while it waited, worked out again then.
const DEFER_DEPTH = 16;
// A body that fails: every subprogram bound meanwhile unbound (the callers it would have failed bound inside them), its
// error thrown to the outermost call's statement, which says it once.
let deferred = [], dirty = [], draining = false;
function finishFn(fn, fb, fail) {
  fn.frameInit = fb.makeInit();
  fn.varNames = fb.names; fn.varTypes = fb.types;   // (its variables, a debugger's stop's, #6650)
  if (deferred.length || draining) dirty.push({ fn, fail });
  impurity(fn);
}
function abandon() {
  for (const d of [...deferred, ...dirty]) d.fail();
  deferred = []; dirty = []; draining = false; chainBase = 0;
}
function impurity(fn) {
  const rw = collectRW(fn.body);
  // outer: the lowest level of an enclosing frame whose variables it (or a subprogram it calls) uses; waits: it calls a
  // subprogram whose body is still to be bound, or one that does (not folded: it would run it); calls: an impure one
  // (its effects, a class's property written, a $display, lost if it were folded, #9055)
  fn.waits = false;
  let calls = false;
  walk(fn.body, x => {
    const up = x.k === 'loc' ? x.up : (x.k === 'call' || x.k === 'task') && x.fn?.outer < fn.level ? x.fn.outer : null;
    if (up != null && !(fn.outer <= up)) fn.outer = up;
    if ((x.k === 'call' || x.k === 'task') && (x.fn?.pending || x.fn?.waits)) fn.waits = true;
    if ((x.k === 'call' || x.k === 'task') && x.fn !== fn && x.fn?.impure) calls = true;
  });
  fn.impure = fn.waits || calls || rw.reads.size > 0 || rw.writes.size > 0 || fn.outer != null || containsKind(fn.body, ['delay', 'event', 'wait', 'sys', 'fork', 'waitfork', 'svc']);
}
function drainDeferred() {
  draining = true;
  try {
    while (deferred.length) {
      const d = deferred.shift();
      chainBase = d.depth - 1; callDepth++;
      try { d.body(); delete d.fn.pending; } catch (e) { d.fail(); abandon(); throw e; } finally { callDepth--; chainBase = 0; }
    }
    // (what was worked out from a body still waiting: again, until no outer frame changes)
    const fns = dirty.map(d => d.fn);
    // (none waits now; each pure until its body or a callee says otherwise: a chain's impurity rises one caller a round)
    for (const f of fns) { delete f._rw; delete f._part; delete f._low; f.waits = false; f.impure = false; }
    for (let k = 0, was = null; k <= fns.length; k++) {
      fns.forEach(impurity);
      const now = fns.map(f => `${f.outer}${f.impure ? '!' : ''}`).join();
      if (now === was) break;
      was = now;
    }
  } finally { draining = false; dirty = []; deferred = []; }
}

// ---------------- SystemVerilog's string (#8782, #8664 phase 1; IEEE 1800-2017 6.16) ----------------
// A test bench's text, of any length, a value { str } as the VHDL front end's strings. Its operations, one node
// { k: 'svs', op, args: [operands], t } (evaluated by interp-format.js's evalSvs):
//   fromvec   an integral value as text: its bytes from the most significant, the zero bytes dropped
//   cat       {a, b, …}; rep {n{a}}
//   cmp       ==, !=, <, <=, >, >= (o): lexicographic, a 1-bit result
//   getc      s[i] and s.getc(i): the byte at i (from 0), 0 out of range
//   putc      s.putc(i, c): s with byte i replaced (no change out of range, nor for a 0)
//   len, toupper, tolower, compare, icompare, substr, atoi, atohex, atooct, atobin, atoreal: the methods
//   itoa, hextoa, octtoa, bintoa, realtoa: s.itoa(n)… — s replaced by the number's text (the method a statement)
/** Node n as a string: itself, or an integral value's text (fromvec). */
export const stringOf = n => (n.t.kind === 'str' ? n : { k: 'svs', op: 'fromvec', args: [n], t: STR });

/** s == t, s < t…: both strings (a literal is one): their comparison, or null (not strings). */
export function compareStrings(o, a, b) {
  if (!['==', '!=', '<', '<=', '>', '>=', '===', '!=='].includes(o) || (a.t.kind !== 'str' && b.t.kind !== 'str')) return null;
  return { k: 'svs', op: 'cmp', o: o.replace(/^(==|!=)=$/, '$1'), args: [stringOf(a), stringOf(b)], t: vecT(1) };
}

/**
 * A call s.m(args) (Verilog's call `name` 's.m') of a method of string s: { node[, assign] } as bindString's, s's
 * name as `base` (its path, `path`: a[i].len()); null when the name's prefix is not a string (a task of another
 * scope…).
 */
// h.x.rand_mode(…) / h.c.constraint_mode(…), or x's / c's of `this` in a method (#8821): the object's member's; null
// when pre is itself a handle (h.rand_mode(…): every member's, callNode's)
function memberMode(probe, E, pre, m, args, loc) {
  const tryBind = (n) => { try { return bindExpr(probe, { op: 'ref', name: n }, null, loc); } catch { return null; } };
  if (tryBind(pre)?.t.kind === 'class') return null;
  const d = pre.lastIndexOf('.'), hn = d > 0 ? pre.slice(0, d) : 'this', member = pre.slice(d + 1);
  const h = (d > 0 || E.sc.lookup('this')) ? tryBind(hn) : null;
  if (h?.t.kind !== 'class') return null;
  return { method: true, call: stmt => svClasses(ElabError, loc).modeNode(E, h, m, member, args, loc, stmt) };
}

/** randomize(), srandom(seed), rand_mode(on), constraint_mode(on) in a class's method, its object's (#8821): a call through `this`. */
export const THIS_CALLS = new Set(['randomize', 'srandom', 'rand_mode', 'constraint_mode']);
export function thisCall(E, name, args, loc, stmt, withC) {
  return svClasses(ElabError, loc).callNode(E, bindExpr(E, { op: 'ref', name: 'this' }, null, loc), name, args, loc, stmt, withC);
}

export function svMethod(E, name, args, loc, path, withE = null) {
  const dot = name.lastIndexOf('.');
  if (E.lang !== 'verilog' || dot < 1) {
    if (withE && !withE.constraints) throw new ElabError(`'with' follows an array's method (sum, find, sort…), not ${name}()`, loc);
    return null;
  }
  const pre = name.slice(0, dot), segs = path ? path.slice(0, -1) : segments(pre);
  let base = null, lv = null;
  const probe = E.implicitNets ? { ...E, implicitNets: false } : E;   // (a try declares no implicit net: dut.clk's dut is an instance, #8815)
  const mode = name.slice(dot + 1);
  if (mode === 'rand_mode' || mode === 'constraint_mode') { const r = memberMode(probe, E, pre, mode, args, loc); if (r) return r; }
  // the prefix as a hierarchical name (top.s), then as its elements and fields (names[0], r.s)
  for (const x of [{ op: 'ref', name: pre, ...(path ? { path: segs } : {}) }, segs && exprOf(segs)]) {
    try { base = x && bindExpr(probe, x, null, loc); } catch { base = null; }
    lv = x;
    if (['str', 'queue', 'assoc', 'array', 'class', 'null'].includes(base?.t.kind) || base?.t.enum) break;
  }
  const m = name.slice(dot + 1), at = { lv };
  // (a class's method through a handle, #8804: { method, args }, called by the caller)
  if (base?.t.kind === 'class' || base?.t.kind === 'null') {
    if (withE && !(withE.constraints && m === 'randomize')) throw new ElabError(`'with' follows an array's method (sum, find, sort…) or randomize(), not ${name}()`, loc);
    if (base.t.kind === 'null') throw new ElabError(`null has no method '${m}'`, loc);
    if (!base.t.cls.methods.has(m) && (base.t.cls.props.some(p => p.name === m) || base.t.cls.statics.has(m))) return null;   // (h.x: a property, fieldNode's)
    return { method: true, call: stmt => svClasses(ElabError, loc).callNode(E, base, m, args, loc, stmt, withE) };
  }
  if (withE?.constraints) throw new ElabError(`'with { … }' follows randomize(), not ${name}()`, loc);
  // (a dynamic array's or a queue's: sv-queue.js, #8782)
  const qm = ['queue', 'assoc', 'array'].includes(base?.t.kind) ? svClasses(ElabError, loc).bindQueue(E, base, m, args, loc, lv, withE) : null;
  if (qm) return { ...qm, ...at };
  if (withE) throw new ElabError(`'with' follows an array's method (sum, find, sort…), not ${name}()`, loc);
  if (base?.t.enum) return { node: svClasses(ElabError, loc).enumMethod(E, lv, base.t, m, args, loc) };
  if (base?.t.kind !== 'str') return null;
  return { ...svClasses(ElabError, loc).bindString(base, m, args.map(a => bindExpr(E, a, null, loc)), loc), ...at };
}

/** A method m of what expression recv gives (the parser's: f().g(), m[a][b].exists(k), #8665): as svMethod's, a class's,
 *  an array's or a string's, its target recv. */
export function recvMethod(E, recv, m, args, loc, withE = null) {
  const base = bindExpr(E, recv, null, loc);
  if (base.t.kind === 'class') return { method: true, call: stmt => svClasses(ElabError, loc).callNode(E, base, m, args, loc, stmt) };
  const qm = ['queue', 'assoc', 'array'].includes(base.t.kind) ? svClasses(ElabError, loc).bindQueue(E, base, m, args, loc, recv, withE) : null;
  if (qm) return { ...qm, lv: recv };
  if (base.t.kind === 'str') return { ...svClasses(ElabError, loc).bindString(base, m, args.map(a => bindExpr(E, a, null, loc)), loc), lv: recv };
  if (base.t.enum) return { node: svClasses(ElabError, loc).enumMethod(E, recv, base.t, m, args, loc) };
  throw new ElabError(recv.op === 'call' ? `${m}() is called on a call's result, which is not a class's object` : `${m}() is called on a value that is not a class's object, an array or a string`, loc);
}


// a.b[2].c's segments ({ name, index }), the indexes constant; null for another name
function segments(name) {
  const segs = [];
  for (const p of name.split('.')) {
    const m = /^([A-Za-z_][\w$]*)(?:\[(\d+)\])?$/.exec(p);
    if (!m) return null;
    segs.push({ name: m[1], index: m[2] === undefined ? null : { op: 'int', value: m[2] } });
  }
  return segs;
}
// the expression of segments: the first a name, each next one a field, each index an element
function exprOf(segs) {
  let e = null;
  for (const g of segs) {
    e = e ? { op: 'field', base: e, name: g.name } : { op: 'ref', name: g.name };
    if (g.index) e = { op: 'index', base: e, index: g.index };
  }
  return e;
}

// an aggregate's own type, of an unconstrained vector (no context's): its elements' number, or its choices' least to
// greatest (#9693: ranges too, 7 downto 0 => x), the least on the left whatever a range's direction, as the index subtype
// natural goes (IEEE 1076 7.3.2, array aggregates, #9727); null with others. An index between them with no element is an error (#11617)
export function ownVector(E, items, signed, loc) {
  const ch = items.flatMap(i => i.choices ?? [null]);
  if (!ch.length || ch.includes('others')) return null;
  if (ch.every(c => !c)) return { ...vecT(0, signed), unconstrained: true };   // (known once they are bound: one may be a vector, #11965)
  if (ch.includes(null)) throw new ElabError('an aggregate mixes positional and named elements', loc);
  let empty = null;   // (an empty range, 3 downto 4: of no element, 4 to 3, #11696)
  const at = ch.flatMap(c => {
    const r = c.range ? evalRange(E, c.range) : null, i = r ? 0 : V.toNum(constOf(E, bindExpr(E, c, null, loc), loc));
    if (r?.isNull) empty ??= { left: Math.max(r.left, r.right), right: Math.min(r.left, r.right), desc: false };
    return r ? (r.isNull ? [] : [[Math.min(r.left, r.right), Math.max(r.left, r.right)]]) : [[i, i]];
  }).sort((a, b) => a[0] - b[0]);
  if (!at.length) return { ...vecT(0, signed), ...empty };
  const left = at[0][0];
  let right = left - 1;
  for (const [lo, hi] of at) {
    if (lo > right + 1) throw new ElabError(`aggregate has no element for index ${right + 1}`, loc);
    right = Math.max(right, hi);
  }
  return { ...vecT(right - left + 1, signed), left, right, desc: false };
}

// VHDL's & of arrays that are not of bits (IEEE 1076, 9.2.5: arrays of one type and elements of it, #10396): the left
// operand's elements, then the right one's; rows: which parts are arrays. Null: no array among them, nor expected
export const nest = t => (t?.kind === 'array' && !t.fields ? 1 + nest(t.elem) : 0);
/** whether e is an & that gives an array of type t, not of bits (its operands may all be vectors: elements of it). */
export const joins = (e, t) => e?.op === 'concat' && nest(t) > 0;
/** The node of e, VHDL's & or SystemVerilog's {…} assigned to an unpacked array (IEEE 1800-2017 10.10, #10462): its parts bound. */
/** Is e a string literal (a bit string's too) whose characters may be elements of the VHDL array type t: std_logic, bit, character
 *  or an enumeration of characters (#11311)? */
export const isText = (e, t) => (e?.op === 'lit' ? !e.scalar : e?.op === 'str' && !e.char) && t?.kind === 'array' && !t.fields &&
  (t.elem?.kind === 'logic' ? !!t.elem.scalar : t.elem?.kind === 'enum');
/** The array type t with no bounds, those of a literal that has its own length: compared, joined by &. */
export const openText = t => ({ ...t, unconstrained: true, ileft: t.left, idesc: t.desc });
/** The literal e, isText(e, t), as the aggregate of its characters. */
export function textAggregate(e, t, loc) {
  const text = [...(e.op === 'str' ? e.value : e.text ?? e.bits)];
  if (!t.unconstrained && text.length !== t.len) throw new ElabError(`the string "${text.join('')}" has ${text.length} elements, and its array has ${t.len}`, loc);
  const value = c => {
    if (t.elem.kind === 'logic') {
      if (!/^[01uxzwlh-]$/i.test(c)) throw new ElabError(`'${c}' is not a std_logic value (in the string "${text.join('')}")`, loc);
      return Object.defineProperty({ op: 'lit', bits: mapBits(c), signed: false, sized: true, scalar: true }, 'ch', { value: c });
    }
    if (!t.elem.char && !enumChar(t.elem, c)) throw new ElabError(`'${c}' is not a value of the array's elements (in the string "${text.join('')}")`, loc);
    return { op: 'str', value: c, char: true };
  };
  return { op: 'aggregate', items: text.map(c => ({ value: value(c) })), loc };
}

export function arrayConcat(E, e, parts, expect, loc) {
  let T = expect;
  const vhdl = E.lang === 'vhdl', op = vhdl ? '&' : '{…}';
  if (!vhdl && !nest(expect)) {
    if (parts.some(p => nest(p.t))) throw new ElabError('an unpacked array in a concatenation of bits: only its elements can be', loc);
    return null;
  }
  for (const p of parts) if (nest(p.t) > nest(T)) T = p.t;
  if (!nest(T)) return null;
  if (T.partial) T = ofParts(T, parts, nest, loc);   // (#11966)
  if (vhdl) parts = parts.map((p, k) => (isText(e.parts[k], T) ? bindExpr(E, e.parts[k], openText(T), loc) : p));   // (#11311)
  const el = T.elem, rows = parts.map(p => nest(p.t) === nest(T));
  const ps = parts.map((p, k) => {
    // (a literal that is an element of another kind: an enumeration's character, a string)
    const n = !rows[k] && el.kind !== 'logic' && ['lit', 'str'].includes(e.parts[k].op) ? bindExpr(E, e.parts[k], el, loc) : p, t = rows[k] ? n.t.elem : n.t;
    // (SystemVerilog's element: sized as one assigned to it is)
    if (!vhdl && !rows[k] && ['logic', 'int', 'enum'].includes(el.kind) && ['logic', 'int', 'enum'].includes(t.kind)) { ctxSize(n, el.w); return n; }
    if (t.kind !== el.kind) throw new ElabError(`operand ${k + 1} of '${op}' is neither an array of the result's type nor an element of it`, loc);
    if (el.kind === 'logic' && t.w !== el.w && t.w && el.w) throw new ElabError(`operand ${k + 1} of '${op}' has elements of ${t.w} bits, and the array's have ${el.w}`, loc);
    return vhdl ? turnTo(n, rows[k] ? { ...n.t, elem: el } : el) : n;   // (its elements left to right, #12028)
  });
  // (its bounds: from the index subtype's left one, in its direction)
  const len = ps.reduce((a, p, k) => a + (rows[k] ? p.t.len : 1), 0), some = ps.some((p, k) => rows[k] && p.t.dynamic);
  if (!vhdl && expect.len !== undefined && !expect.dynamic && !some && len !== expect.len) throw new ElabError(`a concatenation of ${len} elements assigned to an array of ${expect.len}`, loc);
  const desc = !!expect?.idesc, left = expect?.ileft ?? 0, right = desc ? left - len + 1 : left + len - 1;
  return fold({ k: 'acat', parts: ps, rows, t: { kind: 'array', left, right, desc, lo: Math.min(left, right), len, elem: el, w: el.w, ...(some && { dynamic: true }) }, loc });
}
