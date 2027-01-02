// Interpreter for bound (elaborated) expressions and statements.
// Statements run as generators so processes can suspend on delays / waits.
//
// Bound expression nodes (produced by elaborate.js) all carry `t` (ElType) and optionally `ew`
// (evaluation width from Verilog context sizing). See elaborate.js for the node catalogue.
import { stdPosition, weakApart, weakCase, weakOrder } from './interp-weak.js';
import * as V from './values.js';
import { ITERATIONS_MESSAGE, MAX_ELEMENTS, MAX_ITERATIONS } from './util.js';
import { mathReal, textFile, textio } from './interp-textio.js';
import { returned, strAt, strBound, strFill, strPart, withLeft } from './vhdl-strings.js';
import { evalSvs, formatDisplay, imageOf, setTimeFormat, strToVal, toStr } from './interp-format.js';
import { svClasses } from './verilog/sv-interfaces-lazy.js';
import { resolveExcept } from './simulator.js';
import { dynTriggers, evalIncdec, forkFrame, mapCopy } from './interp-locals.js';
import { doAssign, doAssignIntra, writeNow } from './interp-assign.js';
export { applyElem, applyWrite, doAssign, resolveTarget } from './interp-assign.js';
export { formatDisplay, formatTime, imageOf, strToVal, toStr } from './interp-format.js';
export { mathReal } from './interp-textio.js';

// A VHDL slice against its direction (`v(-1 downto 0)`, `v(i + N - 1 downto i)` with N = 0): null
const MAX_CALL_DEPTH = 1000;   // nested function calls (recursion)
export const nullSlice = (dir, l, r) => (dir === 'downto' ? l < r : l > r);
// The elements of a slice of an array with run-time bounds: { off, len } (null: an unknown bound)
export function dasliceRange(n, ctx) {
  const l = evalE(n.left, ctx), r = evalE(n.right, ctx);
  if (l.x || r.x) return null;
  const a = V.toNum(l), b = V.toNum(r);
  if (n.dir && nullSlice(n.dir, a, b)) return { off: 0, len: 0 };
  checkSlice(n, a, b, ctx);
  // (its elements, each a value or a write of its own, within MAX_ELEMENTS: #3555)
  if (Math.abs(a - b) >= MAX_ELEMENTS) throw new SimError(`array too large (${Math.abs(a - b) + 1} elements)`);
  return { off: Math.min(a, b) - (n.base.t.lo ?? 0), len: Math.abs(a - b) + 1 };
}

/** What is said of the slice l dir r of the vector `base` whose direction is the other one: null when it is its own, or not known. */
export const againstMessage = ({ t, name, k, dyn }, dir, l, r) => (t.kind !== 'logic' || t.left === undefined || t.moving || dyn || (dir === 'downto') === !!t.desc ? null
  : `slice ${l} ${dir} ${r} of '${name ?? (k === 'call' ? 'the result' : 'the value')}' against its direction (${t.left} ${t.desc ? 'downto' : 'to'} ${t.right})`);

/** Whether the slice x is one against its vector's direction. */
export const againstSlice = x => !!x.against || (x.k === 'dslice' && !!x.dir && !!againstMessage(x.base, x.dir, 0, 0));

export class SimError extends Error {
  constructor(msg, loc) { super(msg); this.loc = loc; }
}

// One evaluation's count of loop iterations and calls (#3525): ctx.budget, shared by the contexts of the calls in it
// (a fresh one for each constant evaluated, set to 0 at each run of a process). Past MAX_ITERATIONS, an error at the
// loop or the call (budget: an elaboration reports it once, at the loop, rather than as a constant that is not one).
// Every 2**16 the clock: a simulation's deadline (sim.deadline, the MCP's timeout_s) stops a run that does not wait.
export const newBudget = () => ({ n: 0 });
function tick(ctx, s) {
  const b = ctx.budget;
  if (!b) return;
  const loc = () => (s.file && s.loc ? { ...s.loc, file: s.file } : s.loc);   // (the loop's file: a package's)
  if (++b.n > MAX_ITERATIONS) { const e = new SimError(ITERATIONS_MESSAGE, loc()); e.budget = true; throw e; }
  if ((b.n & 0xFFFF) === 0 && ctx.sim?.deadline && Date.now() > ctx.sim.deadline) {
    ctx.sim.timedOut = true;
    throw new SimError('the simulation\'s time limit was reached in a process that does not wait', loc());
  }
}

// Bit position of logical index i within a vector type.
export function bitpos(t, i) {
  return t.desc ? i - t.right : t.right - i;
}

// the bit of an edge's or an event's signal: its constant one, or that of its index evaluated (#6784); -1 for
// an index of X or out of the signal's range
function edgeBit(n, ctx) {
  if (!n.index) return n.bit;
  const i = evalE(n.index, ctx);
  const p = i.x ? -1 : bitpos(n.ixt, V.toNum(i));
  return p >= 0 && p < n.sig.t.w ? p : -1;
}

export const isStr = v => v && v.str !== undefined;

// The frame of a variable: the running process's or subprogram's own, or (up: a subprogram declared
// in a process or in another subprogram using their variables, #182) that of the enclosing one
export const locFrame = (n, ctx) => (n.fk ? ctx.fk[n.fk] : n.up == null ? ctx.frame : ctx.outer[n.up]);   // (a fork's variable: its run's frame, #9062)

// A subprogram's frame: a new one, at its declarations' initial values, for each call; that of a
// Verilog task or function that is not automatic is static (kept by the simulator from one call to
// the next), except in a call while it runs (recursion, another process), which gets its own
function calleeFrame(f, ctx) {
  const st = f.static && ctx.sim?.statics;
  if (!st) return { frame: f.frameInit() };
  let s = st.get(f.static);
  if (!s) st.set(f.static, s = { frame: f.frameInit(), busy: false });
  if (s.busy) return { frame: f.frameInit() };
  s.busy = true;
  return { frame: s.frame, done: () => { s.busy = false; } };
}

// A subprogram's context: its frame, and the frames of the process and subprograms it is declared
// in (outer, by level: those of the caller's chain, the caller being declared inside them)
const calleeCtx = (f, frame, ctx) => ({ ...ctx, frame, outer: f.level ? [...(ctx.outer || []), ctx.frame].slice(0, f.level) : [], ...(f.scope ? { scopeName: f.scope } : {}) });

export function evalE(n, ctx) {
  switch (n.k) {
    case 'c': return n.val;
    case 'sig': {
      // a Verilog port connected straight to its actual (one signal) reads with the port's own sign
      const v = n.sig.val;
      return n.t !== n.sig.t && v && v.s !== undefined && !!v.s !== !!n.t.s && n.t.kind === 'logic' ? V.withSign(v, !!n.t.s) : v;
    }
    case 'resx': return resolveExcept(n.sig, n.except, n.path);   // (an inout's glue, #4360)
    case 'loc': return locFrame(n, ctx)[n.i];
    // a variable of another process's named block (dut.blk.v, #12): its current value in that
    // process's frame (its initial value before the process has run)
    case 'xloc': {
      const p = n.ref.proc, f = p && ctx.sim?.frameOf(p);
      if (f) return f[n.i];
      return p?.frameInit ? p.frameInit()[n.i] : V.allX(n.t.w, n.t.s);
    }
    case 'bit': {
      if (n.inRange) checkWithin(n.inRange, ctx);
      const b = evalE(n.base, ctx), i = evalE(n.index, ctx);
      if (i.x) return V.X1;
      const p = bitpos(n.base.t, V.toNum(i));
      if (n.chk && (p < 0 || p >= b.w) && !ctx.probe) {
        const [at, left, right] = n.own ? [n.own.index, n.own.left, n.own.right].map(x => V.toNum(evalE(x, ctx))) : [];
        throw n.own ? indexError(at, { left, right, desc: n.own.desc }) : indexError(V.toNum(i), n.base.t);
      }
      return V.getBits(b, p, 1);
    }
    case 'elem': {
      const arr = evalE(n.base, ctx), i = evalE(n.index, ctx);
      const et = n.t;
      if (i.x) return V.allX(et.w, et.s);
      const k = V.toNum(i) - n.base.t.lo;
      if (k < 0 || k >= arr.length) { if (n.chk && !ctx.probe) throw indexError(V.toNum(i), n.base.t); return V.allX(et.w, et.s); }
      return arr[k];
    }
    case 'slice': {
      if (n.inRange) checkWithin(n.inRange, ctx);
      if (n.against && !ctx.probe) throw new SimError(n.against);
      const v = V.getBits(evalE(n.base, ctx), n.lo, n.t.w);
      return { ...(n.t.two && v.x ? V.twoState(v) : v), s: n.t.s };   // (a 2-state member of a 4-state struct, IEEE 1800-2017 7.2.1, #10529)
    }
    case 'aslice': {   // a slice of an array (#11): its elements (unknown outside the array)
      const arr = evalE(n.base, ctx), et = n.t.elem;
      return Array.from({ length: n.t.len }, (_, j) => arr[n.off + j] ?? (et.kind === 'array' ? [] : V.allX(et.w, et.s)));
    }
    case 'daslice': {   // a slice of run-time bounds
      const arr = evalE(n.base, ctx), et = n.t.elem, r = dasliceRange(n, ctx);
      if (!r) return [];
      return Array.from({ length: r.len }, (_, j) => arr[r.off + j] ?? (et.kind === 'array' ? [] : V.allX(et.w, et.s)));
    }
    case 'turn': return turnVal(evalE(n.a, ctx), n.a.t, n.t);   // (an array's value for one of the opposite direction, #10271)
    case 'acat': {   // VHDL's & of arrays and elements (#10396): left to right, kept from the lowest index
      const et = n.t.elem, out = n.parts.flatMap((p, k) => {
        const v = evalE(p, ctx);
        if (n.rows[k]) return p.t.desc ? [...v].reverse() : v;
        return [Array.isArray(v) ? v.slice() : isStr(v) || V.isObj(v) || et.kind === 'array' ? v : V.resize(v, et.w)];
      });
      return n.t.desc ? out.reverse() : out;
    }
    // (an array's bits as a vector, and back: left to right; an array is kept from its lowest index, #11320)
    case 'arrbits': { const v = evalE(n.a, ctx); return V.withSign(V.concat(n.a.t.desc ? [...v].reverse() : v), false); }
    case 'bitsarr': { const v = evalE(n.a, ctx); return Array.from({ length: n.t.len }, (_, k) => V.getBits(v, n.t.desc ? k : n.t.len - 1 - k, 1)); }
    case 'afill': return evalE(n.a, ctx);   // (others => v) into a slice of run-time bounds: each element
    case 'dslice': {
      if (n.inRange) checkWithin(n.inRange, ctx);
      const b = evalE(n.base, ctx), l = evalE(n.left, ctx), r = evalE(n.right, ctx);
      if (l.x || r.x) return V.allX(n.t.w);
      if (n.dir && nullSlice(n.dir, V.toNum(l), V.toNum(r))) return V.resize(V.mk(0, 0n, 0n), n.t.w);   // (VHDL null slice)
      checkSlice(n, V.toNum(l), V.toNum(r), ctx);
      const p1 = bitpos(n.base.t, V.toNum(l)), p2 = bitpos(n.base.t, V.toNum(r));
      const lo = Math.min(p1, p2), w = Math.abs(p1 - p2) + 1;
      const bits = V.withSign(V.getBits(b, lo, w), !!n.t.s);
      return n.dyn ? bits : V.resize(bits, n.t.w);   // (dyn: its run-time width, #4358)
    }
    case 'pslice': {
      const b = evalE(n.base, ctx), st = evalE(n.start, ctx);
      if (st.x) return V.allX(n.t.w);
      const lo = psliceLo(n.base.t, V.toNum(st), n.t.w, n.dir);
      return V.getBits(b, lo, n.t.w);
    }
    case 'rfn': return V.real(mathReal(n.f, V.toReal(evalE(n.a, ctx)), n.b ? V.toReal(evalE(n.b, ctx)) : undefined));
    case 'un': return evalUn(n, ctx);
    case 'bin': return evalBin(n, ctx);
    case 'cond': return evalCond(n, ctx);
    case 'cat': return V.withSign(joined(n, V.concat(n.parts.map(p => V.resize(evalE(p, ctx), p.t.w)))), !!n.t.s);   // (VHDL's, of a signed part: signed, #9952)
    case 'repl': {
      const c = evalE(n.count, ctx);
      return V.withSign(joined(n, V.repl(V.toNum(c), V.resize(evalE(n.a, ctx), n.a.t.w))), !!n.t.s);
    }
    case 'conv': { // resize/sign conversion; ext = signedness used for extension
      if (n.std && !ctx.hardware) return stdPosition(n.std, evalE(n.std.pos ?? n.std.val, ctx));
      const a = evalE(n.a, ctx);
      if (n.t.kind === 'real') return a.real !== undefined ? a : V.real(V.toNum(V.withSign(a, n.ext)));
      // (round: a real assigned to an integer rounds, halves away from zero; $rtoi truncates)
      if (n.rtoi && a.real !== undefined) return V.fromInt(n.round ? Math.sign(a.real) * Math.round(Math.abs(a.real)) : Math.trunc(a.real), n.t.w, true);
      if (n.sres && n.t.w < a.w) { // numeric_std resize(signed): sign bit + low bits
        const w = n.t.w, low = w > 1 ? V.getBits(a, 0, w - 1) : V.mk(0);
        return V.withSign(V.concat([V.getBits(a, a.w - 1, 1), low]), true);
      }
      if (n.arith) return a.x ? V.allX(n.t.w, n.t.s) : V.withSign(V.weak(V.resize(V.withSign(a, n.ext), n.t.w), 0n), n.t.s);   // (#11150)
      if (n.known && a.x) return n.known === 'all' ? V.mk(n.t.w, 0n, 0n, true) : V.withSign(V.resize(V.mk(a.w, a.v & ~a.x, 0n, n.ext), n.t.w), true);   // (to_integer, #11109)
      const r = V.withSign(V.resize(V.withSign(a, n.ext), n.t.w), n.t.s);
      if (n.cast && n.t.two && r.x) return V.withSign(V.twoState(r), n.t.s);   // (int'(x): as a variable of the type holds it, #11174)
      return n.strong && (r.h || r.d || r.x & r.v) ? V.mk(r.w, r.v & ~r.x, r.x, r.s) : r;   // (to_X01's: a Z an X too, #11184)
    }
    case 'textio_eof': {   // endfile(f): no line left to read
      const f = evalE(n.file, ctx);
      if (f.std) return V.fromBool(true);
      const tf = textFile(f, ctx);
      return V.fromBool(!tf || tf.pos >= tf.lines.length);
    }
    case 'call':
      try { return callFunction(n, ctx); } catch (e) {
        // (the JavaScript stack ran out first: a recursion too deep for the simulator)
        if (e instanceof RangeError) throw new SimError(`recursion too deep in function ${n.fn?.name || ''}`);
        throw e;
      }
    case 'sys': return evalSys(n, ctx);
    case 'edge': {
      const s = n.sig;
      if (!ctx.sim || s.evStamp !== ctx.sim.stamp) return V.ZERO;
      const [now, was] = n.part ? [partAt(n.part, s, s.val, ctx), s.prev && partAt(n.part, s, s.prev, ctx)] : [s.val, s.prev];   // (#11310)
      const b = BigInt(edgeBit(n, ctx) ?? 0);
      if (b < 0n) return V.ZERO;
      const one = x => !!x && !!((x.v >> b) & 1n) && !((x.x >> b) & 1n);
      const zero = x => !!x && !((x.v >> b) & 1n) && !((x.x >> b) & 1n);
      // VHDL rising_edge: '0' -> '1' only (not 'X'/'U' -> '1'); falling_edge: '1' -> '0'
      return V.fromBool(n.pos ? (one(now) && zero(was)) : (zero(now) && one(was)));
    }
    case 'event': {
      if (!ctx.sim || n.sig.evStamp !== ctx.sim.stamp) return V.ZERO;
      if (n.part) return V.fromBool(!n.sig.prev || !sameDeep(partAt(n.part, n.sig, n.sig.prev, ctx), partAt(n.part, n.sig, n.sig.val, ctx)));
      const bit = edgeBit(n, ctx);
      if (bit == null) return V.ONE ?? V.fromBool(true);
      if (bit < 0) return V.ZERO;
      const b = BigInt(bit), p = n.sig.prev, c = n.sig.val;
      return V.fromBool(!p || ['v', 'x', 'h'].some(k => (((p[k] || 0n) ^ (c[k] || 0n)) >> b) & 1n));
    }
    case 'sigattr': {   // VHDL S'last_value, S'last_event, S'stable(T)
      const s = n.watch ?? n.sig, sim = ctx.sim;
      if (n.a === 'last_value') return s.prev ?? (n.watch ? evalE(n.watch.part, ctx) : s.val);
      const now = sim ? sim.now : 0, lt = s.lastT;
      if (n.a === 'triggered') return V.fromBool(lt !== undefined && lt === now);   // (a SystemVerilog event's, #8814)
      if (n.a === 'last_event') return V.fromInt(lt === undefined ? 2 ** 53 - 1 : now - lt, 64, true);
      const T = V.toNum(evalE(n.T, ctx));
      if (T === 0 || lt === now) return V.fromBool(!(sim && s.evStamp === sim.stamp) && (T === 0 || lt !== now));
      return V.fromBool(lt === undefined || now - lt >= T);
    }
    case 'str': return { str: n.value };
    case 'chr': {   // VHDL string indexing
      const of = evalE(n.base, ctx), str = toStr(of), i = evalE(n.index, ctx);
      const k = i.x ? -1 : strAt(n.base.t, V.toNum(i), of);
      if (k < 0 || k >= str.length) throw new SimError(`index ${i.x ? 'X' : V.toNum(i)} out of range for a string of length ${str.length}`);
      return V.fromInt(str.charCodeAt(k) & 255, 8, false);
    }
    case 'strlen': return V.fromInt(n.at ? strBound(n.a.t, evalE(n.a, ctx), n.at) : toStr(evalE(n.a, ctx)).length);   // (at: 'left, 'right, #12182)
    case 'strfill': return strFill(n, evalE(n.n, ctx), n.left && evalE(n.left, ctx));   // (#12171)
    case 'strslice': {   // s(l to r) of a string; null: ''
      const of = evalE(n.base, ctx), str = toStr(of), l = evalE(n.left, ctx), r = evalE(n.right, ctx);
      if (l.x || r.x) throw new SimError('a string slice with an unknown bound');
      const a = V.toNum(l), b = V.toNum(r), part = strPart(n.base.t, n.dir, a, b, of), left = n.t.open && { left: a };
      if (!part) return { str: '', ...left, ...(left && { right: b }) };
      if (part.from < 0 || part.to >= str.length) throw new SimError(`slice ${a} to ${b} out of range for a string of length ${str.length}`);
      return { str: str.slice(part.from, part.to + 1), ...left };
    }
    case 'image': {
      const v = evalE(n.a, ctx);
      if (n.hex && !Array.isArray(v) && !isStr(v)) return { str: V.toHex(v).padStart(Math.ceil(v.w / 4), '0').toUpperCase() };
      const t = n.it || n.a.t;
      // to_string of a scalar std_logic / bit: the character alone (no quotes, unlike 'image)
      if (n.ts && t && t.kind === 'logic' && t.scalar && !isStr(v) && !Array.isArray(v)) return { str: V.toLogic(v) };
      return { str: imageOf(v, t) };
    }
    case 'strcat': return { str: n.parts.map(p => toStr(evalE(p, ctx), p.t)).join('') };
    case 'svs': return evalSvs(n, x => evalE(x, ctx));   // (SystemVerilog's string, #8782)
    case 'svq': return svClasses(SimError).evalSvq(n, ctx);   // (its dynamic arrays and queues)
    case 'incdec': return evalIncdec(n, ctx);   // (n++, --n inside an expression, #8809)
    case 'svc': return svClasses(SimError).evalSvc(n, ctx);   // (its classes, #8804)
    case 'arr': {
      // record: one type per element; arrays of arrays: no resize. A record or an array among them is copied: a signal's or
      // a variable's own is written in place later (#10458)
      const F = n.t.fields;
      return n.elems.map((e, k) => { const v = evalE(e, ctx), et = F ? F[k].t : n.t.elem; return Array.isArray(v) ? v.slice() : isStr(v) || V.isObj(v) || et.kind === 'array' || et.kind === 'str' ? v : V.resize(v, et.w); });
    }
    case 'now': {
      const ps = ctx.sim ? ctx.sim.now : 0;
      return V.fromInt(Math.round(ps / (n.unit || 1)), 64, true);
    }
    default: throw new SimError(`cannot evaluate node '${n.k}'`);
  }
}

// an assigned value at the width of its target: extended by its own sign (Verilog extends the
// right-hand side of an assignment as the right-hand side is signed)
function fit(v, w, s) { return V.withSign(V.resize(v, w), s); }
// an operand at the width and sign of its operator (Verilog comparisons, shifts, ?:): the operand
// takes the sign of the expression first, then is extended (IEEE 1364-2005 5.5.4: a signed operand
// of an unsigned expression is zero-extended)
// the value v of a concatenation or a replication n: Verilog's (vl) has no weak bits, as a net that a pull drives is read (#11178)
const joined = (n, v) => (n.vl && v.h ? V.weak(v, 0n, v.d) : v);
function fitOp(v, w, s) { return V.resize(V.withSign(v, s), w); }
// the sign an operator evaluates with: the context's (Verilog, elaborate.js ctxSize), else its own
const esign = n => n.es ?? n.t.s;

// VHDL: a slice n, not a null one, whose bounds l and r are not all in the range of its array or vector is an error, said before any of its
// bits is made (#11432); one read or written, as an index outside it is
export function checkSlice(n, l, r, ctx) {
  if (!n.dir || ctx.probe) return;
  const against = l !== r && againstMessage(n.base, n.dir, l, r);
  if (against) throw new SimError(against);
  const { t } = n.base, size = t.kind === 'array' ? t.len : t.w, at = i => (t.kind === 'array' ? i - t.lo : bitpos(t, i));
  if ([l, r].every(i => at(i) >= 0 && at(i) < size)) return;
  throw sliceError(l, r, n.dir, t);
}
const sliceError = (l, r, dir, t) => new SimError(`slice ${l} ${dir} ${r} out of range ${t.left} ${t.desc ? 'downto' : 'to'} ${t.right}`);

// the bounds (or the index) w of a part of a vector of a run-time length, in that vector's own ones (elab-length.js's within, #11434, #11435)
export function checkWithin(w, ctx) {
  if (ctx.probe) return;
  if (w.outer) checkWithin(w.outer, ctx);
  const at = [w.left, w.right, w.l, w.r].map(x => evalE(x, ctx));
  if (at.some(x => x.x)) return;
  const [l, r, left, right] = at.map(x => V.toNum(x));
  if (w.dir && nullSlice(w.dir, l, r)) return;
  if (w.dir && l !== r && (w.dir === 'downto') !== w.desc) throw new SimError(`slice ${l} ${w.dir} ${r} of '${w.name ?? 'the value'}' against its direction (${left} ${w.desc ? 'downto' : 'to'} ${right})`);
  const [lo, hi] = w.desc ? [right, left] : [left, right];
  if ([l, r].every(i => i >= lo && i <= hi)) return;
  throw w.dir ? sliceError(l, r, w.dir, { left, right, desc: w.desc }) : indexError(l, { left, right, desc: w.desc });
}

// VHDL: index outside the range of an array / vector
export function indexError(i, t) {
  const [l, r] = t.kind === 'array' ? [t.left, t.right] : [t.left, t.right];
  return new SimError(`index ${i} out of range ${l} ${(t.desc ? 'downto' : 'to')} ${r}`);
}

/** What the node, a part of the signal sig, is when sig is v (its value before its event, or after). */
export function partAt(node, sig, v, ctx) {
  const was = sig.val;
  sig.val = v;
  try { return evalE(node, ctx); } finally { sig.val = was; }
}
const PROBE = { probe: true };
/** Whether the part of sig a trigger waits for is the same in its values old and nv (#11318). */
export const samePart = (of, sig, old, nv) => old != null && sameDeep(partAt(of, sig, old, PROBE), partAt(of, sig, nv, PROBE));

// equality of values, arrays (and records, arrays of arrays) element by element
const ASSOC_DFLT = Symbol.for('silinx.assoc-default');   // (sv-queue.js's DFLT)
export function sameDeep(a, b) {
  // (an associative array's: the same keys, and their elements, #8782; and its default, '{default: v}, #8665)
  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map && b instanceof Map) || (a[ASSOC_DFLT] !== b[ASSOC_DFLT] && !(a[ASSOC_DFLT] && b[ASSOC_DFLT] && sameDeep(a[ASSOC_DFLT], b[ASSOC_DFLT])))) return false;
    return a.size === b.size && [...a].every(([k, [, e]]) => b.has(k) && sameDeep(e, b.get(k)[1]));
  }
  if (Array.isArray(a) || Array.isArray(b)) return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((e, i) => sameDeep(e, b[i]));
  if (isStr(a) || isStr(b)) return isStr(a) && isStr(b) && a.str === b.str;
  if (V.isObj(a) || V.isObj(b)) return a === b;   // (a class's handle, a virtual interface's: the same one, #8836)
  return V.same(a, b) && a.w === b.w;
}

// Arrays whose elements correspond left to right (IEEE 1076 on assignments and associations, 1800-2017 7.6), of opposite
// directions, or arrays of such arrays: a value is kept from its lowest index, so one's is the other's turned (#10271)
// (a SystemVerilog dynamic array or queue: its elements from 0 up)
export const opposed = (a, b) => isRow(a) && isRow(b) && (turnsAt(a, b) || opposed(a.elem, b.elem));
const isRow = t => t?.kind === 'queue' || (t?.kind === 'array' && !t.fields && t.desc !== undefined);
const turnsAt = (a, b) => !!a.desc !== !!b.desc && (a.len > 1 || a.kind === 'queue' || !!a.dynamic);
/** v, a value of array type a, as one of type b keeps it. */
export function turnVal(v, a, b) {
  if (!Array.isArray(v) || !opposed(a, b)) return v;
  const r = v.map(e => turnVal(e, a.elem, b.elem));
  return turnsAt(a, b) ? r.reverse() : r;
}

export function psliceLo(t, start, w, dir) {
  const a = start, b = dir === '+' ? start + w - 1 : start - w + 1;
  return Math.min(bitpos(t, a), bitpos(t, b));
}

// A chain of conditional operators (c0 ? a0 : c1 ? a1 : …, each else another, as deep as the chain is long) in a loop
// (#3375): down the chain while the conditions choose the else (an unknown one: its then value first, as both are
// merged), then each operator up with the value below it as its else
function evalCond(n, ctx) {
  const up = [];   // [operator, its then value fitted (an unknown condition) or null]
  let x = n, v;
  for (;;) {
    const c = V.truth(evalE(x.c, ctx));
    // VHDL, a Verilog ?: of strings (c ? "A" : "B"), of unpacked arrays or structs or of values with no width: the value
    // chosen as it is
    const as = x.vh || x.t.kind === 'str' || HANDLE_KINDS.has(x.t.kind) || x.t.kind === 'array' || !x.t.w, real = !as && x.t.kind === 'real';
    if (real ? c !== 0 : c === 1) { v = condValue(x, evalE(x.a, ctx)); break; }
    up.push([x, x.dflt && c !== 0 ? evalE(x.a, ctx) : !as && !real && c !== 0 ? fitOp(evalE(x.a, ctx), x.ew || x.t.w, esign(x)) : null]);
    x = x.b;
    if (x.k !== 'cond') { v = evalE(x, ctx); break; }
  }
  for (let i = up.length - 1; i >= 0; i--) {
    const [x, a] = up[i];
    if (!a) { v = condValue(x, v); continue; }
    if (x.dflt) { v = combine(a, v, x.dflt); continue; }
    const w = x.ew || x.t.w, s = esign(x), b = fitOp(v, w, s);
    const m = a.x | b.x | (a.v ^ b.v);
    v = V.mk(w, a.v & ~m, m, s);
  }
  return v;
}
// (two unpacked arrays or structs under an unknown condition: each element or member that is the same in both, its
// type's default where they differ, IEEE 1800-2017 11.4.11, #9730)
const combine = (a, b, d) => (Array.isArray(a) && Array.isArray(b) && Array.isArray(d) && a.length === b.length && a.length === d.length
  ? a.map((e, i) => combine(e, b[i], d[i])) : sameDeep(a, b) ? a : d);
// (the value an operator chose, as it returns it)
const HANDLE_KINDS = new Set(['class', 'null', 'vif']);
function condValue(x, r) {
  const w = x.ew || x.t.w;
  // (a handle's, c ? h : null, #8665; a value with no width, #9100; a Verilog array or struct kept member by member, whatever
  // its members' widths, #9730)
  if (HANDLE_KINDS.has(x.t.kind) || !w || (!x.vh && x.t.kind === 'array')) return r;
  if (x.vh || x.t.kind === 'str') return Array.isArray(r) || isStr(r) ? r : fit(r, w, x.t.s);
  if (x.t.kind === 'real') return r;
  return fitOp(r, w, esign(x));
}

function evalUn(n, ctx) {
  const a = evalE(n.a, ctx);
  if (n.fp) { const x = V.toReal(a); return V.real(n.o === '-' ? -x : Math.abs(x)); }
  const w = n.ew || n.t.w, s = esign(n);
  switch (n.o) {
    case '~': return V.not(V.resize(V.withSign(a, s), w), w, s);
    case '-': return V.neg(V.withSign(a, s), w, s);
    case '!': { const t = V.truth(a); return t < 0 ? V.X1 : V.fromBool(!t); }
    case 'abs': {
      if (n.keep && !(((a.v | a.x) >> BigInt(a.w - 1)) & 1n)) return V.withSign(a, !!n.t.s);
      if (a.x) return V.allX(w, true);
      const v = V.toBig(a);
      return V.mk(w, BigInt.asUintN(w, v < 0n ? -v : v), 0n, n.t.s);
    }
    default: return V.reduce(n.o, a);
  }
}

// A comparison of std_logic_arith's vectors, or of std_logic_unsigned / _signed's, with an unknown bit in a or in b (#11109).
// Two unknown operands are equal, and in no order; an unknown one and a known one differ. Their order: of unsigned, <= and >=
// hold when they do for every value the unknown one could have at the comparison's width (#11156); of signed, a negative known
// one is the lesser, and so it is of a vector and an integer, both signed at the width the integer is cut to (n.cut).
function unknownCompare(n, o, a, b) {
  if (a.x && b.x) return o === '==';
  if (o === '==' || o === '!=') return o === '!=';
  const [known, t] = a.x ? [b, n.b.t] : [a, n.a.t], value = V.toBig(n.cut ? V.withSign(V.resize(known, n.cut, true), true) : V.withSign(known, !!t.s));
  const lesser = (o[0] === '<') === !a.x;   // (whether the comparison says that the known one is the lesser)
  if (o.length === 1 || n.cut || [n.a.t, n.b.t].some(u => u.kind === 'logic' && u.s)) return lesser && value < 0n;
  return lesser ? value <= 0n : value >= V.mask(Math.max(a.w, b.w));
}

// A chain of binary operators (a + b + c …, each left operand a binary operator, as deep as the chain is long) in a
// loop (#3375): every operator evaluates its left operand first, so the deepest one's, then each operator up with the
// value below it as its left operand
function evalBin(n, ctx) {
  if (n.a.k !== 'bin') return evalBin1(n, ctx, evalE(n.a, ctx));
  const chain = [n];
  while (chain[chain.length - 1].a.k === 'bin') chain.push(chain[chain.length - 1].a);
  let v = evalE(chain[chain.length - 1].a, ctx);
  for (let i = chain.length - 1; i >= 0; i--) v = evalBin1(chain[i], ctx, v);
  return v;
}

// VHDL's order of two arrays of a discrete type, their elements from the left (#11321): the first that differ, in the order of
// their type (std_logic's values are an enumeration's), or the shorter array first
const LOGIC_ORDER = 'UX01ZWLH-';
function orderOf(a, b) {
  const rank = x => (x.w === 1 && !x.s ? LOGIC_ORDER.indexOf(V.toLogic(x)) : V.toNum(x));
  for (let k = 0; k < a.length && k < b.length; k++) { const d = rank(a[k]) - rank(b[k]); if (d) return d; }
  return a.length - b.length;
}

// one binary operator, a the value of its left operand
function evalBin1(n, ctx, a) {
  const o = n.o;
  if (o === '&&' || o === '||') {
    a = V.truth(a);
    if (o === '&&' && a === 0) return V.ZERO;
    if (o === '||' && a === 1) return V.ONE;
    const b = V.truth(evalE(n.b, ctx));
    if (o === '&&') return a === 1 && b === 1 ? V.ONE : (b === 0 ? V.ZERO : V.X1);
    return b === 1 ? V.ONE : (a === 0 && b === 0 ? V.ZERO : V.X1);
  }
  if (n.sc) {   // VHDL boolean and / or / nand / nor: the right operand only when needed
    const x = V.truth(a);
    if (x === 0 && (o === '&' || o === 'nand')) return V.fromBool(o === 'nand');
    if (x === 1 && (o === '|' || o === 'nor')) return V.fromBool(o === '|');
  }
  let b = evalE(n.b, ctx);
  // (arrays, records and strings have no bits: v is undefined)
  if ((a.v === undefined || b.v === undefined) && (Array.isArray(a) || Array.isArray(b))) {   // arrays / records (VHDL): element-wise equality
    // (and SystemVerilog's case equality of two unpacked arrays, queues or dynamic arrays: each element's, #9103)
    if (['==', '!=', '===', '!=='].includes(o)) return V.fromBool(sameDeep(a, b) === (o === '==' || o === '==='));
    if (n.order) {
      const c = orderOf(n.a.t.desc ? [...a].reverse() : a, n.b.t.desc ? [...b].reverse() : b);
      return V.fromBool(o === '<' ? c < 0 : o === '<=' ? c <= 0 : o === '>' ? c > 0 : c >= 0);
    }
    throw new SimError(`operator ${o} on arrays`);
  }
  if ((a.v === undefined || b.v === undefined) && (isStr(a) || isStr(b))) { // string comparison (VHDL)
    if (o === '==') return V.fromBool(toStr(a) === toStr(b));
    if (o === '!=') return V.fromBool(toStr(a) !== toStr(b));
    if (o === '<' || o === '<=' || o === '>' || o === '>=') {   // VHDL strings: lexicographic order
      const x = toStr(a), y = toStr(b);
      return V.fromBool(o === '<' ? x < y : o === '<=' ? x <= y : o === '>' ? x > y : x >= y);
    }
    throw new SimError(`operator ${o} on strings`);
  }
  if (n.fp) return evalReal(n, a, b);
  const w = n.ew || n.t.w, s = esign(n);
  switch (o) {
    case '==': case '!=': case '===': case '!==': case '<': case '<=': case '>': case '>=': {
      const os = n.a.t.s && n.b.t.s;
      const cw = Math.max(n.cw || 0, a.w, b.w);
      if (n.exact && !n.vh && (a.h || b.h) && !a.x && !b.x) return weakOrder(n, a, b, V.cmp(o, fitOp(a, cw, os), fitOp(b, cw, os)), ctx);
      if (n.meta && (a.x || b.x)) return V.fromBool(n.meta === 'arith' ? unknownCompare(n, o, a, b) : o === '!=');   // (VHDL: an unknown bit in either, #11109)
      if (n.vh) { // VHDL '=': exact comparison of the values (?=, ?/=, std_match: a '-' of either a wildcard, #9708)
        const A = fitOp(a, cw, os), B = fitOp(b, cw, os);
        // (numeric_std's std_match: false for operands of different lengths, or of none)
        if (n.match === 'std' && (a.w !== b.w || !a.w)) return V.ZERO;
        if (n.match) {
          const m = V.matchEq(A, B);
          return m.x ? (n.match === 'std' ? V.ZERO : m) : o === '==' ? m : V.fromBool(!m.v);   // (std_match: a boolean)
        }
        const eq = A.v === B.v && A.x === B.x && (A.d || 0n) === (B.d || 0n) && !(n.exact && (A.h || B.h) && weakApart(n, A, B, ctx));
        return V.fromBool(o === '==' ? eq : !eq);
      }
      return V.cmp(o, fitOp(a, cw, os), fitOp(b, cw, os));
    }
    case '<<': case '<<<': case '>>': case '>>>': case 'rol': case 'ror':
      if (n.vs) return vhShift(o, fitOp(a, w, s), b, w, n.fill);
  }
  switch (o) {
    case '<<': case '<<<': return n.moved ? V.moved(a, b, V.shl) : V.shl(fitOp(a, w, s), b, w);
    case '>>': return n.moved ? V.moved(a, b, V.shr) : V.shr(fitOp(a, w, s), b, w, false);
    case '>>>': return n.moved ? V.moved(a, b, (p, k, c) => V.shr(p, k, c, true)) : V.shr(fitOp(a, w, s), b, w, true);
    case 'rol': return V.moved(fitOp(a, w, s), b, V.rotl);
    case 'ror': return V.moved(fitOp(a, w, s), b, V.rotr);
  }
  a = V.withSign(a, s); b = V.withSign(b, s);
  if (n.dz && !b.x && b.v === 0n && !ctx.probe) throw new SimError(`division by zero (operator ${o === '/' ? '/' : o})`);
  if (n.ov && !a.x && !b.x && !ctx.probe && ctx.sim && !n.warned) {
    // VHDL INTEGER overflow: reported once per operator (as simulators that do not check it, the
    // result wraps around and the simulation goes on)
    const x = V.toBig(a), y = V.toBig(b), r = o === '+' ? x + y : o === '-' ? x - y : x * y;
    if (r > 2147483647n || r < -2147483648n) { n.warned = true; ctx.sim.report('warning', `integer overflow: ${r} is outside the range of INTEGER`, ctx.loc); }
  }
  switch (o) {
    case '+': return V.add(a, b, w, s);
    case '-': return V.sub(a, b, w, s);
    case '*': return V.mul(a, b, w, s);
    case '/': return V.div(a, b, w, s);
    case '%': case 'rem': return V.rem(a, b, w, s);
    case 'mod': return V.mod(a, b, w, s);
    case '**': return V.pow(a, V.withSign(evalE(n.b, ctx), n.b.t.s), w, s);
    case '&': return V.and(a, b, w, s);
    case '|': return V.or(a, b, w, s);
    case '^': return V.xor(a, b, w, s);
    case '~^': return V.not(V.xor(a, b, w, s));
    case 'nand': return V.not(V.and(a, b, w, s));
    case 'nor': return V.not(V.or(a, b, w, s));
  }
  throw new SimError(`unknown operator ${o}`);
}

// VHDL shift operators: the count is an integer (negative: the opposite shift); fill: bit_vector
// sla / sra (the vacated bits copy the rightmost / leftmost bit).
const OPPOSITE = { '<<': '>>', '>>': '<<', '<<<': '>>>', '>>>': '<<<', rol: 'ror', ror: 'rol' };
function vhShift(o, a, b, w, fill) {
  if (b.x) return V.allX(w, a.s);
  let k = V.toBig(b);
  if (k < 0n) { o = OPPOSITE[o]; k = -k; }
  const cnt = V.fromInt(Number(o === 'rol' || o === 'ror' ? k % BigInt(w || 1) : k > BigInt(w) ? BigInt(w) : k), 32, false);
  switch (o) {
    case '<<': return V.moved(a, cnt, V.shl);
    case '>>': return V.moved(a, cnt, V.shr);
    case 'rol': return V.moved(a, cnt, V.rotl);
    case 'ror': return V.moved(a, cnt, V.rotr);
  }
  const right = (p, k, c) => V.shr(p, k, c, true);
  if (!fill) return V.moved(a, cnt, o === '<<<' ? V.shl : right);
  const m = Number(cnt.v);
  const edge = o === '<<<' ? V.getBits(a, 0, 1) : V.getBits(a, w - 1, 1);
  const r = V.moved(V.withSign(a, false), cnt, o === '<<<' ? V.shl : V.shr);
  return V.setBits(r, o === '<<<' ? 0 : w - m, m, V.repl(m, edge));
}

// Floating point: operands of type REAL (and TIME / integer values mixed with them).
function evalReal(n, a, b) {
  if (a.x || b.x) return n.t.kind === 'real' || n.t.kind === 'time' ? V.allX(64, true) : V.X1;
  const x = V.toReal(V.withSign(a, n.a.t.s || n.a.t.kind === 'time')), y = V.toReal(V.withSign(b, n.b.t.s || n.b.t.kind === 'time'));
  let r;
  switch (n.o) {
    case '==': case '===': return V.fromBool(x === y);
    case '!=': case '!==': return V.fromBool(x !== y);
    case '<': return V.fromBool(x < y);
    case '<=': return V.fromBool(x <= y);
    case '>': return V.fromBool(x > y);
    case '>=': return V.fromBool(x >= y);
    case '+': r = x + y; break;
    case '-': r = x - y; break;
    case '*': r = x * y; break;
    case '/': r = x / y; break;
    case '**': r = x ** y; break;
    default: throw new SimError(`operator ${n.o} on real values`);
  }
  return n.t.kind === 'time' ? V.fromInt(Math.round(r), 64, true) : V.real(r);
}

// ---------------- system functions ----------------
function evalSys(n, ctx) {
  const sim = ctx.sim;
  switch (n.name) {
    case '$time': case '$stime':
      return V.fromInt(Math.round((sim ? sim.now : 0) / (ctx.timeUnit || 1000)), 64, false);
    case '$realtime': return V.real((sim ? sim.now : 0) / (ctx.timeUnit || 1000));
    case '$fopen': return V.fromInt(0x40000000, 32, false);
    case '$sformatf': return { str: formatDisplay(n.args, ctx) };
    case '$random': case '$urandom': {
      if (n.args.length) {   // $random(seed): the seed variable is the state of a generator of its own
        const L = n.args[0];
        const cur = evalE(L, ctx);
        let x = (cur.x ? 0 : Number(cur.v & 0xFFFFFFFFn)) || 0x2545F491;
        x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
        const nv = V.fromInt(x | 0, L.t.w, L.t.s);
        writeNow(L, nv, ctx);
        return V.fromInt(x | 0, 32, true);
      }
      const r = sim ? sim.random() : 0;
      return V.fromInt(r, 32, n.name === '$random');
    }
    case '$urandom_range': {
      const hi = V.toNum(evalE(n.args[0], ctx)), lo = n.args[1] ? V.toNum(evalE(n.args[1], ctx)) : 0;
      const r = sim ? sim.random() >>> 0 : 0;
      return V.fromInt(lo + (r % (hi - lo + 1)), 32, false);
    }
    case '$feof': return V.ONE;
    default: throw new SimError(`system function ${n.name} not supported`);
  }
}

// ---------------- user functions ----------------
export function runSync(gen) {
  let r = gen.next();
  while (!r.done) {
    throw new SimError('wait/delay statement not allowed inside a function');
  }
  return r.value;
}

function callFunction(n, ctx) {
  const f = n.fn; // { frameInit(), params:[{i, t}], body, retSlot, retT }
  const { frame, done } = calleeFrame(f, ctx);
  n.args.forEach((a, k) => {
    const p = f.params[k];
    if (!p) return;
    const v = evalE(a, ctx);
    frame[p.i] = Array.isArray(v) ? v.slice() : v instanceof Map ? mapCopy(v) : (p.t.kind === 'str' || V.isObj(v) ? (p.t.open ? withLeft(v, a.t) : v) : fit(v, p.t.w, p.t.s));
  });
  // (the depth counts in the callee's context too: it was copied before the increment, so a function
  // calling itself without end overflowed the JavaScript stack instead of this error)
  tick(ctx, n);
  if (++ctx.depth > MAX_CALL_DEPTH) { ctx.depth--; throw new SimError(`recursion too deep in function ${f.name} (more than ${MAX_CALL_DEPTH} nested calls)`); }
  const sub = { ...calleeCtx(f, frame, ctx), inFn: true };
  try {
    const r = runSync(exec(f.body, sub));
    let val;
    if (r && r.brk === 'ret') val = r.value;
    else if (f.retSlot != null) val = frame[f.retSlot];
    else throw new SimError(`function ${f.name} ended without return`);
    if (val === undefined) throw new SimError(`function ${f.name} returned nothing`);
    // output / inout arguments: their final values into the actuals (blocking)
    if (n.outTargets) f.params.forEach((p, k) => {
      const L = n.outTargets[k];
      if (L && p.i != null) doAssign({ target: L, value: { k: 'c', val: turnVal(frame[p.i], p.t, L.t), t: p.t }, nb: false }, ctx);
    });
    return Array.isArray(val) || val instanceof Map || isStr(val) || V.isObj(val) ? val : fit(val, f.retT.w, f.retT.s);
  } finally { ctx.depth--; done?.(); }
}

// ---------------- statements ----------------
// Loop control after a body that ended with r ({ brk, label }): 0 next iteration, 1 leave this
// loop, 2 pass r on (return, or exit / next of an enclosing labelled loop).
function loopCtl(r, s) {
  if (r.brk !== 'exit' && r.brk !== 'next') return 2;
  if (r.label && r.label !== s.label) return 2;
  return r.brk === 'exit' ? 1 : 0;
}

const severities = { note: 0, warning: 1, error: 2, failure: 3 };

function* block(s, ctx) {
  for (const x of s.stmts) {
    const r = yield* exec(x, ctx);
    if (r) return r.brk === 'disable' && r.label === s.label ? undefined : r;   // disable <this block>
  }
}

// run: the statements of the block, fork or task t, which a disable of another thread, or of a branch of its own fork, may end
// (#11134): the simulator marks its run (off) and resumes its thread, which goes on after it.
function* guarded(t, ctx, run) {
  const act = ctx.sim.entered(t);
  try {
    let r = run.next();
    while (!r.done) {
      const val = yield r.value;
      if (act.off) { run.return(); return undefined; }
      r = run.next(val);
    }
    return r.value;
  } finally { ctx.sim.left(t, act); }
}
const guards = (t, ctx) => !ctx.inFn && !!ctx.sim?.disabled?.has(t);
function* started(s, ctx) { yield { fork: s, ctx }; }

export function* exec(s, ctx) {
  // (a debugger's stop before the statement, #6650: sim-debug.js; a function's statements run at once, never stopped)
  const dbg = ctx.sim?.dbg, cov = ctx.sim?.cov;
  if (dbg?.on && !ctx.inFn) { const at = dbg.check(s, ctx); if (at) yield { stop: at }; }
  if (cov) cov.st(s);   // (its coverage, #8661: sim-coverage.js)
  switch (s.k) {
    case 'blk':
      if (s.label) return yield* (guards(s, ctx) ? guarded(s, ctx, block(s, ctx)) : block(s, ctx));
      for (const x of s.stmts) {
        const r = yield* exec(x, ctx);
        if (r) return r;
      }
      return;
    case 'disable': {
      const d = ctx.sim?.design.disables?.get(s);
      if (!d || (d.own && ctx.inFn)) return { brk: 'disable', label: s.label };
      if (ctx.inFn) ctx.sim.disable(d.to, d.mine); else yield { disable: d.to, mine: d.mine };
      return;
    }
    case 'asg':
      ctx.loc = s.loc;
      if (s.intra) { yield* doAssignIntra(s, ctx); return; }
      doAssign(s, ctx);
      return;
    case 'if':   // (an elsif / else if chain followed in a loop: thousands of branches, #2577)
      if (s.q) return yield* execUnique(s, ctx);
      for (let n = s; ;) {
        if (V.truth(evalE(n.c, ctx)) === 1) { cov?.ifArm(n, 0); return yield* exec(n.then, ctx); }
        const e = n.else;
        if (!e || e.k !== 'if' || e.q) { cov?.ifArm(n, 1); return e ? yield* exec(e, ctx) : undefined; }   // (an else's unique if: its own chain, #8034)
        n = e;
      }
    case 'case': {
      const sel = evalE(s.sel, ctx);
      // (a unique, unique0 or priority case's choices all compared, #8034: the first matching one's body run)
      let body = null, hits = 0, at = 0;
      if (s.exact && sel.h) weakCase(s, sel, ctx);
      for (let i = 0; i < s.items.length; i++) {
        const it = s.items[i];
        for (const ch of it.choices) {
          if (!caseHit(s, sel, ch, ctx)) continue;
          if (!s.q) { cov?.caseArm(s, i); return yield* exec(it.body, ctx); }
          if (!hits++) { body = it.body; at = i; }
        }
      }
      if (s.q) {
        violation(s, hits, !!s.def, ctx);
        if (body) { cov?.caseArm(s, at); return yield* exec(body, ctx); }
      }
      cov?.caseArm(s, s.items.length);
      if (s.def) return yield* exec(s.def, ctx);
      return;
    }
    case 'for': {
      yield* exec(s.init, ctx);
      while (V.truth(evalE(s.cond, ctx)) === 1) {
        const r = yield* exec(s.body, ctx);
        if (r) { const c = loopCtl(r, s); if (c === 1) break; if (c === 2) return r; }
        yield* exec(s.step, ctx);
        tick(ctx, s);
      }
      return;
    }
    case 'forrange': {
      const a = V.toNum(evalE(s.from, ctx)), b = V.toNum(evalE(s.to, ctx));
      const step = s.down ? -1 : 1;
      for (let i = a; s.down ? i >= b : i <= b; i += step) {
        ctx.frame[s.var] = V.fromInt(i, s.varT.w, s.varT.s);
        tick(ctx, s);
        const r = yield* exec(s.body, ctx);
        if (r) { const c = loopCtl(r, s); if (c === 1) break; if (c === 2) return r; }
      }
      return;
    }
    case 'while': {
      while (V.truth(evalE(s.cond, ctx)) === 1) {
        const r = yield* exec(s.body, ctx);
        if (r) { const c = loopCtl(r, s); if (c === 1) break; if (c === 2) return r; }
        tick(ctx, s);
      }
      return;
    }
    case 'repeat': {
      const n = evalE(s.count, ctx);
      const cnt = n.x ? 0 : V.toNum(n);
      for (let i = 0; i < cnt; i++) {
        tick(ctx, s);
        const r = yield* exec(s.body, ctx);
        if (r) { const c = loopCtl(r, s); if (c === 1) break; if (c === 2) return r; }
      }
      return;
    }
    case 'forever': {
      for (;;) {
        const t0 = ctx.sim ? ctx.sim.now : 0, st0 = ctx.sim ? ctx.sim.stamp : 0;
        const r = yield* exec(s.body, ctx);
        if (r) { const c = loopCtl(r, s); if (c === 1) break; if (c === 2) return r; }
        if (!ctx.sim || (ctx.sim.now === t0 && ctx.sim.stamp === st0)) {   // an iteration without waiting
          if (ctx.sim && !s.hasWait) throw new SimError('infinite loop without wait/delay', s.loc);
          tick(ctx, s);
        }
      }
      return;
    }
    case 'exit': case 'next':
      if (!s.c || V.truth(evalE(s.c, ctx)) === 1) return { brk: s.k, label: s.label };
      return;
    case 'ret': { const v = s.value ? evalE(s.value, ctx) : null; return { brk: 'ret', value: s.own ? returned({ ...v, str: toStr(v) }, s.value.t) : v }; }   // (own: #12196)
    case 'null': return;
    case 'delay': {
      const amt = evalE(s.amount, ctx);
      const ps = s.prec ? Math.round((amt.real ?? V.toNum(amt)) * s.unit / s.prec) * s.prec : Math.round((amt.real ?? V.toNum(amt)) * s.unit);
      yield { delay: ps };
      if (s.stmt) return yield* exec(s.stmt, ctx);
      return;
    }
    case 'event':
      yield { triggers: s.dyn ? dynTriggers(s.triggers, ctx) : s.triggers };   // (a virtual interface's, #8836; a local's, #8895)
      if (s.stmt) return yield* exec(s.stmt, ctx);
      return;
    case 'wait': {
      const triggers = s.dyn ? dynTriggers(s.triggers, ctx) : s.triggers;   // (a virtual interface's, #8836; a local's, #8895)
      if (s.level && s.until) { // Verilog wait(cond): no wait if already true
        while (V.truth(evalE(s.until, ctx)) !== 1) yield { triggers };
        return;
      }
      if (s.forT && !s.until && !triggers.length) { yield { delay: V.toNum(evalE(s.forT, ctx)) }; return; }
      if (!s.forT && !s.until && !triggers.length) { yield { forever: true }; return; }
      const deadline = s.forT ? ctx.sim.now + V.toNum(evalE(s.forT, ctx)) : null;
      for (;;) {
        const r = yield { triggers, deadline };
        if (r === 'timeout') return;
        if (!s.until || V.truth(evalE(s.until, ctx)) === 1) return;
      }
    }
    case 'task': {
      const f = s.fn;
      tick(ctx, s);
      const { frame, done } = calleeFrame(f, ctx);
      try {
        s.args.forEach((a, k) => {
          const p = f.params[k];
          if (p && !p.alias && (p.dir !== 'out' || p.t.open) && a) {
            const v = evalE(a, ctx);
            frame[p.i] = Array.isArray(v) ? v.slice() : v instanceof Map ? mapCopy(v) : (isStr(v) || p.t.kind === 'str' || V.isObj(v) ? (p.t.open ? withLeft(v, a.t) : v) : fit(v, p.t.w, p.t.s));
          }
        });
        const sub = calleeCtx(f, frame, ctx);
        // (its call, a debugger's call stack and steps', #6650)
        Object.assign(sub, { fn: f, up: ctx, callAt: s, calls: (ctx.calls ?? 0) + 1 });
        const r = yield* (guards(f, sub) ? guarded(f, sub, exec(f.body, sub)) : exec(f.body, sub));
        if (r && r.brk === 'disable' && r.label !== f.name) return r;   // (disable of an enclosing block)
        // copy back outputs
        s.args.forEach((a, k) => {
          const p = f.params[k];
          if (p && !p.alias && p.dir !== 'in' && s.outTargets[k]) {
            doAssign({ target: s.outTargets[k], value: { k: 'c', val: turnVal(frame[p.i], p.t, s.outTargets[k].t), t: p.t }, nb: p.sigNb || false }, ctx);
          }
        });
        return;
      } finally { done?.(); }
    }
    case 'sys': return yield* execSys(s, ctx);
    case 'textio': textio(s, ctx); return;
    // Verilog fork / join: the simulator starts one child thread per branch (sharing this frame)
    // and resumes this one when all (join) / any (join_any) / none (join_none) of them are done.
    case 'fork': {
      ctx.loc = s.loc;
      if (s.fk) ctx = yield* forkFrame(s, ctx);   // (its variables', #9062)
      if (s.branches.length) yield* (guards(s, ctx) ? guarded(s, ctx, started(s, ctx)) : started(s, ctx));
      return;
    }
    case 'waitfork': yield { waitFork: true }; return;
    case 'disablefork': yield { disableFork: true }; return;
    case 'svtask': return yield* svClasses(SimError).execBuiltin(s, ctx);   // (a mailbox's or a semaphore's put, get, peek: they wait, #8814)
    case 'report': {
      const msg = toStr(evalE(s.msg, ctx), s.msg.t);
      ctx.sim?.report(s.sev, msg, s.loc);
      if (severities[s.sev] >= 3) { ctx.sim?.finish('failure'); if (ctx.sim && !ctx.inFn) yield { forever: true }; }
      return;
    }
    case 'assert': {
      const c = V.truth(evalE(s.c, ctx));
      // (quiet: a Verilog assertion's else action reports it)
      if (c !== 1 && !s.quiet) {
        const msg = s.msg ? toStr(evalE(s.msg, ctx), s.msg.t) : 'Assertion violation.';
        ctx.sim?.report(s.sev, msg, s.loc);
        if (severities[s.sev] >= 3) { ctx.sim?.finish('failure'); if (ctx.sim && !ctx.inFn) yield { forever: true }; }
      }
      return;
    }
    default: throw new SimError(`cannot execute '${s.k}'`);
  }
}

// whether the case `s`'s choice `ch` matches its expression's value `sel`
export function caseHit(s, sel, ch, ctx) {
  if (ch.range) {
    if (sel.x) return false;
    const v = V.toBig(V.withSign(sel, s.sel.t.s));
    const a = V.toBig(evalE(ch.range.lo, ctx)), b = V.toBig(evalE(ch.range.hi, ctx));
    return v >= (a < b ? a : b) && v <= (a < b ? b : a);
  }
  const cv = evalE(ch, ctx);
  if (isStr(sel) || isStr(cv)) return toStr(sel) === toStr(cv);   // (a string's: its text, as == compares it, #9155)
  const w = Math.max(sel.w, cv.w, s.cw || 0);
  if (s.match) return V.isTrue(V.matchEq(V.resize(sel, w), V.resize(cv, w)));   // (VHDL's case?, #9785)
  if (s.exact && ctx.sim && (sel.h || 0n) !== (cv.h || 0n)) return false;   // ('H' is not '1', #11184)
  // Verilog: extended as signed only when the case expression and all items are
  return s.ss === undefined ? V.caseMatch(V.resize(sel, w), V.resize(cv, w), s.variant) : V.caseMatch(fitOp(sel, w, s.ss), fitOp(cv, w, s.ss), s.variant);
}

// A unique, unique0 or priority if … else if chain (IEEE 1800-2017 12.4.2, #8034): every condition evaluated, the first
// true one's branch run, else its else; a chain of its own (an else's qualified if) ends it.
function* execUnique(s, ctx) {
  let taken = null, hits = 0, els = null, last = s;
  for (let n = s; ;) {
    if (V.truth(evalE(n.c, ctx)) === 1 && !hits++) taken = n;
    const nx = n.else;
    if (!nx || nx.k !== 'if' || nx.q) { els = nx; last = n; break; }
    n = nx;
  }
  violation(s, hits, !!els, ctx);
  const cov = ctx.sim?.cov;
  if (taken) { cov?.ifArm(taken, 0); return yield* exec(taken.then, ctx); }
  cov?.ifArm(last, 1);
  if (els) return yield* exec(els, ctx);
}

// A qualified if's or case's violation (`hits` conditions true or choices matching; `other` an else or a default): a
// unique or unique0 one's more than one, a unique or priority one's none with no else or default; a deferred warning,
// dropped if its process runs again in the same time step (IEEE 1800-2017 §12.4.2, its deferred reports: no glitch reported)
function violation(s, hits, other, ctx) {
  const c = s.k === 'case' || s.of === 'case';
  const what = `${s.q} ${s.k === 'case' ? s.variant : c ? 'case' : 'if'} violation`;
  if (hits > 1 && s.q !== 'priority') ctx.sim?.defer('warning', `${what}: ${c ? 'more than one case item matches' : 'more than one condition is true'}`, s.loc);
  else if (!hits && !other && s.q !== 'unique0') ctx.sim?.defer('warning', `${what}: ${c ? 'no case item matches' : 'no condition is true'}`, s.loc);
}

function* execSys(s, ctx) {
  const sim = ctx.sim;
  switch (s.name) {
    case '$display': case '$displayb': case '$displayh': case '$write': case '$strobe': {
      const radix = s.name === '$displayb' ? 'b' : s.name === '$displayh' ? 'h' : 'd';
      const text = formatDisplay(s.args, ctx, radix);
      if (s.name === '$strobe') sim?.strobe(() => formatDisplay(s.args, ctx, radix));
      else sim?.print(text, s.name !== '$write');
      return;
    }
    case '$monitor': sim?.monitor(s.args, ctx); return;
    // file output: there are no files in the simulation; the text goes to the log
    case '$fdisplay': case '$fwrite': case '$fstrobe': {
      const text = formatDisplay(s.args.slice(1), ctx);
      if (s.name === '$fstrobe') sim?.strobe(() => formatDisplay(s.args.slice(1), ctx));
      else sim?.print(text, s.name !== '$fwrite');
      return;
    }
    case '$fclose': case '$fflush': return;
    case '$sformat': case '$swrite': {   // $sformat(target, format, args...): the text into a variable
      const L = s.args[0];
      const str = formatDisplay(s.args.slice(1), ctx);
      const v = isStr(evalE(L, ctx)) ? { str } : V.resize(strToVal(str), L.t.w);
      writeNow(L, v, ctx);
      return;
    }
    case '$finish': case '$stop': case 'finish': case 'stop': sim?.finish(s.name.replace('$', '')); yield { forever: true }; return;
    case '$error': case '$warning': case '$info': case '$fatal': {
      const args = s.name === '$fatal' && s.args.length && s.args[0].k === 'c' && !isStr(s.args[0].val) ? s.args.slice(1) : s.args;
      const sev = { $error: 'error', $warning: 'warning', $info: 'note', $fatal: 'failure' }[s.name];
      sim?.report(sev, formatDisplay(args, ctx), s.loc);
      if (sev === 'failure') { sim?.finish('fatal'); yield { forever: true }; }
      return;
    }
    case '$readmemh': case '$readmemb': {
      const file = toStr(evalE(s.args[0], ctx));
      sim?.readmem(file, s.args[1], s.name === '$readmemh' ? 16 : 2, ctx);
      return;
    }
    case '$timeformat': return void setTimeFormat(s.args, ctx);
    case '$dumpfile': case '$dumpvars': case '$dumpon': case '$dumpoff': case '$printtimescale': case '$dumpall': case '$dumpflush':
      return;
    default:
      sim?.report('warning', `system task ${s.name} not supported (ignored)`, s.loc);
  }
}
