// Silinx HLS (#1528): the C simulation: a C source's main() (its test bench) run by an interpreter of Silinx HLS, as Vitis
// HLS's "C simulation" runs it compiled: printf's output, main()'s return value, and each call of the top function
// with its arguments and results (what C/RTL co-simulation replays on the generated HDL, core/c-cosim.js).
// Isomorphic ES module: no DOM and no Node APIs.
//
//   simulateC(source, { file, maxSteps, entry = 'main' }) ->
//     { ok, output, exitCode, calls, error, steps, top, diagnostics }
//     calls: [{ args: { name: BigInt }, ptrIn: { name: BigInt }, ptrOut: { name: BigInt }, memIn: { name: [BigInt] },
//              memOut: { name: [BigInt] }, ret: BigInt | null, steps }]: each call of the top function: the scalar arguments,
//              each pointer's value before (ptrIn) and after (ptrOut), each array's values before and after (#1527), the
//              steps it took (#1899)
//     error: { line, col, message } when the run stopped (a division by zero, an index outside an array, an endless loop)
//
// A processor's program (program: true, a Zynq PS's bare-metal C, #4689): nothing synthesized (no top, no HLS checks); an
// integer cast to a pointer, *(volatile uint32_t *)0xE0001000, a memory-mapped register, each read and write of it
// mmio.read(addr, bytes, steps) -> its value and mmio.write(addr, bytes, value, steps), value a BigInt, steps the run's so
// far; clock: { every, fn(steps) } called every `every` steps. A hook that throws Stop ends the run (ok, stopped: its
// message), a program that never returns; clock.pass(steps, per, most), when it has one: how many turns (0 to `most`, `per`
// steps each) of a loop that only counts may be passed without being run (core/c-interp-count.js, #10589). onCall: { name,
// began(args), done({ args, ret, signed, steps }) }, each call of its function `name` (#9246; integers by value), before and
// after its body, either of which may throw Stop.
import { checkC } from './c-check.js';
import { loadBlackboxes, withModels } from './c-blackbox.js';
import { typeOf, promote } from './c-types.js';
import { exprMethods, convert } from './c-interp-expr.js';
import { libMethods, Exit } from './c-interp-lib.js';
import { taskMethods } from './c-interp-task.js';
import { countingLoop, countMethods } from './c-interp-count.js';
import { DEEP_MESSAGE, isStackOverflow, MAX_ARRAY_ELEMENTS, arrayMessage } from './c-limits.js';

const MAX_STEPS = 20_000_000;

class Halt extends Error { constructor(loc, message) { super(message); this.loc = loc; } }
/** Thrown by a program's hook (mmio, clock): the run ends there, as asked (#4689). */
export class Stop extends Error {}
class Return { constructor(value) { this.value = value; } }
const BREAK = Symbol('break'), CONTINUE = Symbol('continue');

// (files: the test bench's data files, { path: text }, read by fopen; its run's written files in the result's files, #1598)
export function simulateC(source, { file = 'input.c', maxSteps = MAX_STEPS, entry = 'main', headers = null, top = null, files = null, blackboxes = null, directives = null, program = false, onCall = null, mmio = null, clock = null } = {}) {
  // (syn.blackbox: its C model, the C simulation's, #1903)
  const bbs = loadBlackboxes(blackboxes, headers);
  if (bbs.diagnostics.some((d) => d.severity === 'error')) return { ok: false, output: '', exitCode: null, calls: [], error: null, steps: 0, top: null, diagnostics: bbs.diagnostics };
  // (the top the C source's, not a C model's function, the last one defined once they are added, #2989)
  const own = withModels(source, headers, bbs.list).source;
  if (!top && !program && own !== source) top = checkC(source, file, { headers, ...(directives ? { directives } : {}) }).top;
  source = own;
  const checked = checkC(source, file, { headers, top, ...(directives ? { directives } : {}), ...(program ? { program } : {}) });
  // (a test bench with no function to synthesize still runs)
  const errors = checked.diagnostics.filter((d) => d.severity === 'error' && !/^no function to synthesize/.test(d.message));
  if (errors.length) return { ok: false, output: '', exitCode: null, calls: [], error: null, steps: 0, top: checked.top, diagnostics: checked.diagnostics };
  const m = new Machine(checked, maxSteps);
  m.files = files || headers || {};
  m.mmio = program ? mmio : null;
  m.clock = clock;
  m.onCall = onCall;
  const r = m.run(entry);
  return { ...r, top: checked.top, diagnostics: [...checked.diagnostics, ...[...m.warned.values()].map((d) => ({ ...d, file: d.file || file }))], files: Object.fromEntries(m.fs) };
}

/**
 * A C program whose functions SystemVerilog's DPI calls one at a time (#8852, core/sv-dpi-c.js): its globals kept from call
 * to call. dpiMachine(source, { file, headers }) -> { diagnostics, has(name), call(name, args) } (null when it has
 * errors); call's args BigInt, number (a double) or string (a const char *), its result { value, output, error }.
 */
const TEXT = { w: 64, s: false, ap: false, text: true }, F64 = { fl: 64, w: 64, s: true };
const INT32 = { w: 32, s: true, ap: false };
/** svdpi.h's open array functions (IEEE 1800-2017 Annex I; its clause 35.5.6) on a handle of one dimension, its indices 0 to n - 1
 *  (a dynamic array's, a queue's): their result, or undefined for another function. */
function svdpiCall(m, name, xs, e) {
  if (!/^sv(Dimensions|Size|Low|High|Left|Right|Increment|GetArrayPtr|GetArrElemPtr1?)$/.test(name)) return undefined;
  const h = xs[0];
  if (!h?.arr?.dpiOpen) m.fail(e, `${name}: its handle is not an open array (an argument declared int a[] in the import)`);
  const n = h.arr.length, d = name === 'svDimensions' || name.startsWith('svGet') ? 1 : Number(m.intOf(xs[1]));
  const int = (v) => ({ v: BigInt(v), t: INT32 });
  if (d !== 1) return int(0);
  switch (name) {
    case 'svDimensions': return int(1);
    case 'svSize': return int(n);
    case 'svLow': case 'svLeft': return int(0);
    case 'svHigh': case 'svRight': return int(n - 1);
    case 'svIncrement': return int(n > 1 ? -1 : 1);   // (1 when its left is not below its right)
    default: {
      // (an element's pointer, a void * the C casts back; an index outside the array: NULL)
      const i = name === 'svGetArrayPtr' ? 0 : Number(m.intOf(xs[1]));
      return i >= 0 && i < n ? { ptr: m.elemRef(h.arr, i, h.t), t: h.t } : { v: 0n, t: INT32 };
    }
  }
}
export function dpiMachine(source, { file = 'dpi.c', headers = null, maxSteps = MAX_STEPS } = {}) {
  const checked = checkC(source, file, { headers, program: true });
  if (checked.diagnostics.some((d) => d.severity === 'error')) return { diagnostics: checked.diagnostics, has: () => false, call: null };
  const m = new Machine(checked, maxSteps);
  m.files = headers || {};
  let started = false;
  const fnOf = (name) => (checked.funcs.get(name)?.body ? checked.funcs.get(name) : null);
  return {
    diagnostics: checked.diagnostics,
    has: (name) => !!fnOf(name),
    /** name(args) (an output argument { out, value }: a pointer to a cell, its value after the call in outs[k]; an array
     *  { array: [values] }, a wide value's words { array, aval, bval, wide }, an open array's { array, open }); a function the
     *  C declares but does not define, one of exports (Map(name -> (args) => result)), the caller's, or svdpi.h's. */
    call(name, args, exports = null) {
      const fn = fnOf(name);
      m.steps = 0;
      try {
        if (!started) { for (const it of checked.ast.items) if (it.kind === 'var') m.globals.set(it.name, m.cell(it)); started = true; }
        // (each argument's C parameters: a wide value's two when the C takes an svLogicVecVal, its members aval and bval)
        const slots = [];
        let j = 0;
        for (const a of args) { const four = !!a?.wide && /_aval$/.test(fn.params[j]?.name ?? '') && /_bval$/.test(fn.params[j + 1]?.name ?? ''); slots.push(four ? [j, j + 1] : [j]); j += four ? 2 : 1; }
        if (fn.params.length !== j) return { error: `the C function ${name} takes ${fn.params.length} argument${fn.params.length === 1 ? '' : 's'}, the import ${args.length}` };
        // (an array's, a wide value's: a pointer or an array of C's; an output's: a pointer; an output string's: char **)
        const to = (k) => { const pt = fn.params[k].type; return pt.kind === 'ptr' ? pt.to : pt.kind === 'array' ? pt.of : null; };
        const bad = args.findIndex((a, k) => (a?.array || a?.out) && (!to(slots[k][0]) || (a.str && to(slots[k][0]).kind !== 'ptr')));
        if (bad >= 0) {
          const p = fn.params[slots[bad][0]].name, a = args[bad];
          return { error: `the C function ${name}'s argument '${p}' is the import's ${a.array ? `array: a pointer or an array (${a.wide ? 'svBitVecVal' : 'int'} *${p})` : a.str ? `output string: a const char **${p}` : `output: a pointer (int *${p})`}` };
        }
        const vals = [], reads = [];
        const cellsOf = (vs, t) => vs.map((v) => ({ v: m.as({ v, t }, t) }));
        args.forEach((a, k) => {
          const [p, q] = slots[k], t = a?.open ? (a.open.real ? F64 : { w: a.open.w, s: a.open.s, ap: false }) : a?.str ? TEXT : to(p) ? typeOf(to(p)) : null;
          if (q !== undefined) {
            const av = cellsOf(a.aval, typeOf(to(p))), bv = cellsOf(a.bval, typeOf(to(q)));
            vals[p] = { arr: av, t: typeOf(to(p)) }; vals[q] = { arr: bv, t: typeOf(to(q)) };
            reads[k] = () => ({ aval: av.map((c) => c.v), bval: bv.map((c) => c.v) });
          } else if (a?.array) {
            const cells = cellsOf(a.array, t);
            if (a.open) cells.dpiOpen = true;   // (an svOpenArrayHandle: svSize and svGetArrElemPtr1 read it)
            vals[p] = { arr: cells, t }; reads[k] = () => cells.map((c) => c.v);
          } else if (a?.out) {
            const cell = [{ v: a.str ? m.strPtr(a.value) : m.as({ v: a.value, t }, t) }];
            vals[p] = { ptr: m.elemRef(cell, 0, t), t }; reads[k] = () => (a.str ? m.cString(cell[0].v) ?? '' : cell[0].v);
          } else vals[p] = typeof a === 'string' ? m.strPtr(a) : { v: a, t: typeOf(fn.params[p].type) };
        });
        m.extern = (f, xs, e) => {
          const lib = svdpiCall(m, f.name, xs, e);
          if (lib !== undefined) return lib;
          if (!exports?.has(f.name)) return undefined;
          const r = exports.get(f.name)(xs.map((x, k) => (f.params[k].type.kind === 'ptr' ? m.cString(x) ?? '' : m.as(x, typeOf(f.params[k].type)))));
          if (f.ret.kind === 'void') return null;
          return typeof r === 'string' ? m.strPtr(r) : { v: m.as({ v: r ?? 0n, t: typeOf(f.ret) }, typeOf(f.ret)), t: typeOf(f.ret) };
        };
        // (invoke's, its result as it is: a const char *'s text)
        const scope = new Map();
        m.bind(scope, fn, vals);
        m.frames.push({ fn, scopes: [scope] });
        let r;
        try { r = m.items(fn.body.items); } finally { m.frames.pop(); m.extern = null; }
        const x = r instanceof Return && fn.ret.kind !== 'void' ? r.value : null;
        const value = !x ? null : fn.ret.kind === 'ptr' ? m.cString(x) ?? null : m.as(x, typeOf(fn.ret));
        const outs = args.map((a, k) => (a?.out ? reads[k]() : undefined));
        return { value, outs, output: m.out.splice(0).join('') };
      } catch (e) {
        if (!(e instanceof Halt || e instanceof Exit)) throw e;
        return { output: m.out.splice(0).join(''), error: e instanceof Exit ? `it called exit(${e.code})` : `${e.message} (${file}:${e.loc?.line ?? 1})` };
      }
    },
  };
}

/** An array parameter's dimensions (two or more: int a[3][4], int a[][4]), its first from n, the elements given; else
 *  null (#1786). */
function dimsOf(t, n) {
  const inner = [];
  for (let at = t.kind === 'ptr' || t.kind === 'array' ? (t.kind === 'ptr' ? t.to : t.of) : null; at?.kind === 'array'; at = at.of) inner.push(Number(at.length ?? 0));
  if (!inner.length || inner.some((d) => !d)) return null;
  const stride = inner.reduce((a, b) => a * b, 1);
  return [Math.floor(n / stride), ...inner];
}

/** A function run at synthesis (#1779, core/c-const-init.js): fn called with new arrays of the declarations decls, their
 *  values after it (BigInt, or numbers for floats), or null when it cannot run. */
export function runAtSynthesis(checked, fn, decls, maxSteps = 5_000_000) {
  const m = new Machine(checked, maxSteps);
  m.files = {};
  try {
    for (const it of checked.ast.items) if (it.kind === 'var') m.globals.set(it.name, m.cell(it));
    const args = decls.map((d) => { const c = m.cell({ ...d, init: null, static: false }); return { arr: c.arr, t: c.t }; });
    m.invoke(fn, args);
    return args.map((a) => a.arr.map((c) => c.v));
  } catch (e) {
    if (e instanceof Halt || e instanceof Exit) return null;
    throw e;
  }
}

/** Calls run at synthesis on the variables they name (#1964, core/c-const-init.js), each job { call, vars: [their
 *  declarations] } in order: Map(declaration -> its cell, kept from job to job), job.error if it could not run. */
export function runAtReset(checked, jobs, maxSteps = 5_000_000) {
  const m = new Machine(checked, maxSteps);
  m.files = {};
  const cells = new Map();
  for (const it of checked.ast.items) if (it.kind === 'var') m.globals.set(it.name, m.cell(it));
  for (const job of jobs) {
    const scope = new Map();
    m.frames.push({ fn: { name: 'ap_reset' }, scopes: [scope] });
    try {
      for (const d of job.vars) { if (!cells.has(d)) cells.set(d, m.cell(d)); scope.set(d.name, cells.get(d)); }
      m.call(job.call);
    } catch (e) {
      if (!(e instanceof Halt || e instanceof Exit)) throw e;
      job.error = e.message ?? 'it ended the program';
    } finally { m.frames.pop(); }
  }
  return cells;
}

class Machine {
  constructor(checked, maxSteps) {
    this.warned = new Map();
    this.c = checked;
    this.maxSteps = maxSteps;
    this.steps = 0;
    this.out = [];
    this.calls = [];
    this.frames = [];
    this.globals = new Map();
    this.fs = new Map();
    // (stdio's streams: stdout and stderr in the output, stdin empty)
    for (const [n, std] of [['stdout', 'out'], ['stderr', 'out'], ['stdin', 'in']]) this.globals.set(n, { isFile: true, fh: std === 'in' ? { name: 'stdin', text: '', pos: 0, w: false } : { std }, t: { w: 32, s: true } });
  }
  tick(n) {
    if (++this.steps > this.maxSteps) throw new Halt(n?.loc, `the C simulation stopped after ${this.maxSteps.toLocaleString('en')} steps (an endless loop?)`);
    if (this.clock && this.steps % this.clock.every === 0) this.clock.fn(this.steps);
  }
  fail(n, message) { throw new Halt(n?.loc, message); }
  find(name) {
    const f = this.frames.at(-1);
    if (f) for (let k = f.scopes.length - 1; k >= 0; k--) if (f.scopes[k].has(name)) return f.scopes[k].get(name);
    return this.globals.get(name) || null;
  }
  lookup(name, n) {
    const c = this.find(name);
    if (!c) this.fail(n, `'${name}' is not declared`);
    return c;
  }
  /** A new variable (a cell { t, v }, an array { t, arr: [cells] }, a pointer { t, ref }) from its declaration. */
  cell(v, scope) {
    const t = v.type;
    if (t.kind === 'array') {
      // (an array of arrays: its cells in one list, its dimensions kept; a[i] of one is a view of its row)
      const dims = [];
      let at = t;
      // (a size known when it runs: a test bench's, #1734)
      for (; at.kind === 'array'; at = at.of) dims.push(at.length ?? (at.size ? Number(this.intOf(this.eval(at.size), v)) : at === t && v.init?.kind === 'init' ? v.init.items.length : 0));
      // (a size known when it runs: at most MAX_ARRAY_ELEMENTS too, #3558)
      if (dims.reduce((a, b) => a * b, 1) > MAX_ARRAY_ELEMENTS) this.fail(v, arrayMessage(v.name, dims.reduce((a, b) => a * b, 1)));
      // (const char *: a test bench's texts, each cell a pointer, #2309)
      if (at.kind === 'ptr' && at.to.kind === 'int' && at.to.bits === 8) {
        const n = dims.reduce((a, b) => a * b, 1), et = { w: 64, s: false, ap: false, text: true };
        const arr = Array.from({ length: n }, () => ({ v: { v: 0n, t: et } })), flat = [];
        const walk = (x) => { if (x?.kind === 'init') x.items.forEach(walk); else flat.push(x); };
        walk(v.init);
        flat.forEach((x, k) => { if (k < n && x) { const p = this.eval(x); arr[k].v = p.str !== undefined ? this.strPtr(p.str) : p; } });
        return { t: et, arr, dims };
      }
      const et = typeOf(at);
      if (!et) this.fail(v, `'${v.name}': only arrays of numbers can be simulated`);
      const n = dims.reduce((a, b) => a * b, 1);
      const arr = Array.from({ length: n }, () => ({ v: et.fl ? 0 : 0n }));
      const flat = [];
      const walk = (x) => { if (x?.kind === 'init') x.items.forEach(walk); else flat.push(x); };
      if (v.init?.kind === 'init') walk(v.init);
      flat.forEach((x, k) => { if (k < n && x) arr[k].v = this.as(this.eval(x), et, x); });
      if (v.init?.kind === 'str') [...v.init.value].forEach((ch, k) => { if (k < n) arr[k].v = BigInt(ch.charCodeAt(0)); });
      return { t: et, arr, dims };
    }
    if (t.kind === 'stream') {
      const et = typeOf(t.of);
      if (!et) this.fail(v, `'${v.name}': a stream of integers`);
      const fifo = { q: [], name: v.name, t: et, log: null };
      (this.fifos ||= []).push(fifo);   // (each one: a task's invocation undoes its reads and writes, #1721)
      return { t: et, fifo };
    }
    if (t.kind === 'ptr' && t.to.kind === 'struct' && t.to.name === 'FILE') return { isFile: true, fh: v.init ? this.eval(v.init).fh ?? null : null, t: { w: 32, s: true } };
    if (t.kind === 'ptr') {
      const c = { t: typeOf(t.to), ref: null, ...(t.ref ? {} : { pointer: true }) };
      if (v.init) { let p = this.eval(v.init); if (p.heap !== undefined) p = this.heapPtr(p, t.to, v); if (p.str !== undefined) p = this.strPtr(p.str); c.ref = p.ptr || (p.arr ? this.elemRef(p.arr, 0, p.t) : null); }
      return c;
    }
    const et = typeOf(t);
    if (!et) this.fail(v, `'${v.name}' is not a number: it cannot be simulated`);
    return { t: et, v: v.init ? this.as(this.eval(v.init), et, v.init) : et.fl ? 0 : 0n };
  }
  /** A pointer to arr's element index (one past its end too, #2655: read or written there, refused). */
  elemRef(arr, index, t) {
    const cell = arr[index], at = () => cell || this.fail(null, `the pointer points outside its array (to the element ${index} of 0 to ${arr.length - 1})`);
    // (an array of const char *'s: its cells pointers, #2309)
    if (t.text) return { get: () => at().v, set: (x) => { at().v = x.str !== undefined ? this.strPtr(x.str) : x; }, t, cell, arr, index };
    return { get: () => ({ v: at().v, t }), set: (x) => { at().v = this.as(x, t); }, t, cell, arr, index };
  }

  run(entry) {
    const { ast, funcs } = this.c;
    try {
      for (const it of ast.items) if (it.kind === 'var') this.globals.set(it.name, this.cell(it));
      const fn = funcs.get(entry);
      if (!fn?.body) return { ok: false, output: '', exitCode: null, calls: [], error: { line: 1, col: 1, message: `no ${entry}() to run: the C simulation runs the test bench, main()` }, steps: 0 };
      // (main(argc, argv): the program's name alone, no options, #2234)
      const r = this.invoke(fn, fn.params.length === 2 && entry === 'main' ? [{ v: 1n, t: { w: 32, s: true } }, { argv: ['csim.exe'] }] : []);
      return { ok: true, output: this.out.join(''), exitCode: r ? Number(convert(r.v ?? 0n, { w: 32, s: true })) : 0, calls: this.calls, error: null, steps: this.steps };
    } catch (e) {
      if (e instanceof Exit) return { ok: true, output: this.out.join(''), exitCode: e.code, calls: this.calls, error: null, steps: this.steps };
      if (e instanceof Stop) return { ok: true, output: this.out.join(''), exitCode: null, calls: this.calls, error: null, steps: this.steps, stopped: e.message || 'stopped' };
      // (the stack ran out: the calls too deep for it, at the function it ran in, #3558)
      if (isStackOverflow(e)) { const at = e.fn?.loc; return { ok: false, output: this.out.join(''), exitCode: null, calls: this.calls, error: { line: at?.line || 1, col: at?.col || 1, message: DEEP_MESSAGE }, steps: this.steps }; }
      if (!(e instanceof Halt)) throw e;
      return { ok: false, output: this.out.join(''), exitCode: null, calls: this.calls, error: { line: e.loc?.line || 1, col: e.loc?.col || 1, message: e.message }, steps: this.steps };
    }
  }
  /** A call: its arguments (values; pointers and arrays by reference), its body run; the top function's recorded. */
  call(e) {
    if (e.callee.kind === 'member') return this.member(e);
    const name = e.callee.name;
    const fn = this.c.funcs.get(name);
    if (!fn) return this.library(name, e);
    if (!fn.body) {
      // (a SystemVerilog function the DPI's C calls, exported: the caller's, #8852)
      const r = this.extern?.(fn, this.callArgs(fn, e), e);
      if (r !== undefined) return r ?? { v: 0n, t: { w: 32, s: true } };
      this.fail(e, `'${name}' is declared but not defined`);
    }
    const args = this.callArgs(fn, e);
    const isTop = name === this.c.top && this.frames.length && this.frames.at(-1).fn.name !== name;
    let rec = null;
    if (isTop) {
      rec = { args: {}, ptrIn: {}, ptrOut: {}, memIn: {}, memOut: {}, streamIn: {}, streamOut: {}, streamRead: {}, ret: null };
      fn.params.forEach((pa, k) => {
        const a = args[k];
        // (a stream: its values before the call, those the call reads and writes, #1590)
        if (a.fifo) { rec.streamIn[pa.name] = a.fifo.q.map((c) => c); a.fifo.log = { reads: 0, writes: [] }; return; }
        if (a.arr) rec.memIn[pa.name] = a.arr.map((c) => c.v);
        if (a.ptr) rec.ptrIn[pa.name] = a.ptr.get().v;
        else if (!a.arr) rec.args[pa.name] = this.as(a, typeOf(pa.type), e);
      });
    }
    const s0 = this.steps;
    // (a program's function watched, #9246: its integer arguments as it takes them, then its result and its steps)
    const watch = this.onCall?.name === name ? this.onCall : null, took = watch && fn.params.map((pa, k) => this.as(args[k], typeOf(pa.type), e));
    watch?.began?.(took);
    const r = this.invoke(fn, args, e);
    watch?.done({ args: took, ret: r?.v ?? null, signed: !!r?.t?.s, steps: this.steps - s0 });
    // (the top's tasks run with it: what they read and write in its call, #1721)
    if (isTop) this.runTasks();
    if (rec) {
      // (the call's steps: the co-simulation's bound on its cycles, #1899)
      rec.steps = this.steps - s0;
      fn.params.forEach((pa, k) => {
        if (args[k].ptr) rec.ptrOut[pa.name] = args[k].ptr.get().v;
        if (args[k].arr) rec.memOut[pa.name] = args[k].arr.map((c) => c.v);
        if (args[k].fifo) { rec.streamRead[pa.name] = args[k].fifo.log.reads; rec.streamOut[pa.name] = args[k].fifo.log.writes; args[k].fifo.log = null; }
      });
      rec.ret = r?.v ?? null;
      this.calls.push(rec);
    }
    return r ?? { v: 0n, t: { w: 32, s: true } };
  }
  /** A call's arguments: values; pointers, arrays and streams by reference. */
  callArgs(fn, e) {
    return e.args.map((a, k) => {
      const pt = fn.params[k]?.type;
      const x = this.eval(a);
      // (a stream, or a reference to one: a function declared before its definition, #1721)
      if (pt?.kind === 'stream' || (pt?.kind === 'ptr' && pt.to.kind === 'stream')) { if (!x.fifo) this.fail(a, `the argument of '${fn.params[k].name}' must be a stream`); return x; }
      if (pt?.kind === 'ptr' || pt?.kind === 'array') {
        if (x.str !== undefined) return this.strPtr(x.str);
        // (the top function's pointer to one value, given an array: its first element, #10190)
        if (x.arr && pt.kind === 'ptr' && fn.name === this.c.top) return { ptr: this.elemRef(x.arr, 0, x.t), t: x.t };
        if (x.arr) return { arr: x.arr, t: x.t };
        // (a pointer into an array, a malloc'ed buffer's, given to an array: its elements from there, the same cells, #2592)
        if (x.ptr && pt.kind === 'array' && x.ptr.arr) return { arr: x.ptr.index ? x.ptr.arr.slice(x.ptr.index) : x.ptr.arr, t: x.t };
        if (x.ptr) return { ptr: x.ptr, t: x.t };
        this.fail(a, `the argument of '${fn.params[k].name}' must be a pointer or an array`);
      }
      return x;
    });
  }
  invoke(fn, args, at) {
    if (this.frames.length > 200) this.fail(at, 'the calls go too deep (recursion?)');
    const scope = new Map();
    this.bind(scope, fn, args, at);
    this.frames.push({ fn, scopes: [scope] });
    try {
      const r = this.items(fn.body.items);
      if (!(r instanceof Return) || !r.value || fn.ret.kind === 'void') return null;
      // (a pointer's result, void * too: the pointer itself, an array's its first element's, a string's its text's, #8866)
      if (fn.ret.kind === 'ptr') { const x = r.value; return x.str !== undefined ? this.strPtr(x.str) : x.heap !== undefined ? this.heapPtr(x, fn.ret.to, r.at) : x.arr ? { ptr: this.elemRef(x.arr, 0, x.t), t: x.t } : x; }
      return { v: this.as(r.value, typeOf(fn.ret), r.at), t: typeOf(fn.ret) };
    } catch (e) { if (isStackOverflow(e)) e.fn ??= fn; throw e; } finally { this.frames.pop(); }
  }
  /** A function's parameters in its scope. */
  bind(scope, fn, args, at) {
    fn.params.forEach((pa, k) => {
      const a = args[k];
      if (!a) return;
      // (an array parameter is a pointer, as a pointer parameter, not a reference: its sizeof a pointer's, #2641)
      const pointer = (pa.type.kind === 'array' && !pa.type.refArray) || (pa.type.kind === 'ptr' && !pa.type.ref);
      if (a.fifo) scope.set(pa.name, { t: a.t, fifo: a.fifo });
      else if (a.argv) scope.set(pa.name, { t: { w: 32, s: true }, argv: a.argv });
      else if (a.arr) scope.set(pa.name, { t: a.t, arr: a.arr, ...(dimsOf(pa.type, a.arr.length) ? { dims: dimsOf(pa.type, a.arr.length) } : {}), ...(pointer ? { pointer } : {}) });
      else if (a.ptr) scope.set(pa.name, { t: a.t, ref: a.ptr, ...(pointer ? { pointer } : {}) });
      else { const t = typeOf(pa.type); scope.set(pa.name, { t, v: this.as(a, t, at) }); }
    });
  }
  /** A list of statements run (an hls::task's call started as a task, #1721): undefined, or a Return, BREAK, CONTINUE. */
  items(list) {
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (x.kind === 'pragma' && x.pragma.name === 'TASK' && list[k + 1]?.kind === 'expr') { this.spawn(list[++k], x.pragma.args?.name); continue; }
      const r = this.stmt(x);
      if (r !== undefined) return r;
    }
    return undefined;
  }
  // ------------------------------------------------------------------ statements: undefined, a Return, BREAK, CONTINUE
  stmt(s) {
    if (!s) return undefined;
    this.tick(s);
    const f = this.frames.at(-1);
    switch (s.kind) {
      case 'block': {
        f.scopes.push(new Map());
        try { return this.items(s.items); } finally { f.scopes.pop(); }
        return undefined;
      }
      case 'decl':
        for (const v of s.vars) {
          if (v.static) {
            const key = `${f.fn.name}:${v.name}:${v.loc.line}:${v.loc.col}`;
            (this.statics ||= new Map());
            if (!this.statics.has(key)) this.statics.set(key, this.cell(v));
            f.scopes.at(-1).set(v.name, this.statics.get(key));
          } else f.scopes.at(-1).set(v.name, this.cell(v));
        }
        return undefined;
      case 'expr': this.eval(s.e); return undefined;
      case 'if': return this.truth(this.eval(s.cond)) ? this.stmt(s.then) : this.stmt(s.else);
      case 'return': { const r = new Return(s.e ? this.eval(s.e) : null); r.at = s; return r; }
      case 'break': return BREAK;
      case 'continue': return CONTINUE;
      case 'for': case 'while': case 'do': return this.loop(s);
      case 'switch': return this.switchStmt(s);
      case 'pragma': case 'empty': case 'case': case 'default': return undefined;
      case 'label': return this.stmt(s.stmt);   // (#1601)
      default: this.fail(s, `'${s.kind}' cannot be simulated`);
    }
    return undefined;
  }
  /** The loop `s` as one that only counts, or null: looked at once. */
  countOf(s) {
    const known = this.counting ??= new Map();
    if (!known.has(s)) known.set(s, countingLoop(s));
    return known.get(s);
  }
  loop(s) {
    const f = this.frames.at(-1), count = this.clock?.pass ? this.countOf(s) : null;
    f.scopes.push(new Map());
    try {
      if (s.kind === 'for' && s.init) this.stmt(s.init);
      let at = -1;
      for (;;) {
        // (the turn just run: its steps, the others')
        if (count) { if (at >= 0) this.passCount(count, this.steps - at); at = this.steps; }
        if (s.kind !== 'do' && s.cond && !this.truth(this.eval(s.cond))) break;
        const r = this.stmt(s.body);
        if (r === BREAK) break;
        if (r instanceof Return) return r;
        if (s.kind === 'for' && s.step) this.eval(s.step);
        if (s.kind === 'do' && !this.truth(this.eval(s.cond))) break;   // (its condition: here alone, once a turn, #10664)
      }
    } finally { f.scopes.pop(); }
    return undefined;
  }
  switchStmt(s) {
    // (the cases' values converted to its promoted type, as C: case -1 of an unsigned's 4294967295)
    const x = this.eval(s.e), t = x.t ? promote(x.t) : null, at = (y, n) => (t && !t.fx && !t.fl ? this.as(y, t, n) : this.intOf(y, n));
    const v = at(x, s);
    const body = s.body.kind === 'block' ? s.body.items : [s.body];
    // (a case's value a constant expression, evaluated as any: a named constant, an enum constant, a sizeof, #2749)
    let start = body.findIndex((x) => x.kind === 'case' && at(this.eval(x.value), x) === v);
    if (start < 0) start = body.findIndex((x) => x.kind === 'default');
    if (start < 0) return undefined;
    const f = this.frames.at(-1);
    f.scopes.push(new Map());
    try {
      for (let k = start; k < body.length; k++) {
        const r = this.stmt(body[k]);
        if (r === BREAK) return undefined;
        if (r !== undefined) return r;
      }
    } finally { f.scopes.pop(); }
    return undefined;
  }
}
Object.assign(Machine.prototype, exprMethods, libMethods, taskMethods, countMethods);
Machine.prototype.CONTINUE = CONTINUE;   // (a task's loop body continued: an iteration done, core/c-interp-task.js)
