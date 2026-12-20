// Silinx - SystemVerilog's DPI (#8852, #8664 phase 7; IEEE 1800-2017 35), loaded with the classes (sv-class.js). An
// imported function, `import "DPI-C" function int add(int a, int b);`, is parsed as a function whose body calls the C
// function, `return $__dpi("add", a, b)` (verilog/parser-refuse.js's dpiImport; an imported task's, a void function's:
// the call alone); the call is run by the simulation's DPI, its option dpi (the project's C on Silinx's C interpreter:
// core/sv-dpi-c.js): dpi.call(name, args, exports) -> { value, outs, output, error }. An argument or a result: an
// integral value of 64 bits or fewer (its x and z bits 0, as a 2-state C value), a real, a string; an output or inout
// argument a pointer of the C function's (int *o), its value after the call the argument's (part 2). The functions the
// file exports (`export "DPI-C" function f;`) are the C's to call while it runs: exports, Map(C name -> function). Part
// 3: a vector of more than 64 bits is an array of 32-bit words (svBitVecVal *, its least significant word first; its x
// and z bits 0; or svLogicVecVal *, IEEE 1800's aval and bval words, 4-state), a fixed-size unpacked array a C array (its
// left element C's [0]), a dynamic array's or a queue's an open array (svOpenArrayHandle, read by svSize,
// svGetArrElemPtr1…), an output string a const char **. UVM's C functions are the simulator's own (sv-dpi-builtin.js,
// #9140).
import { ElabError, bindLvalue, elabType } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { boundFunction } from './elab-call.js';
import { SimError, doAssign, evalE } from './interp.js';
import * as V from './values.js';
import { BUILTIN } from './sv-dpi-builtin.js';

// a type's C side: 'handle' (a chandle: declared, the simulator's own C's alone, #9140), 'int', 'real', 'string',
// 'wide' (an integral value of more than 64 bits), 'array' (a fixed-size unpacked array of integral values or reals) or
// 'open' (a dynamic array's or a queue's); null when the DPI takes none
const integral = t => ['logic', 'int', 'enum'].includes(t.kind);
const kindOf = t => (t.cls?.builtin === 'chandle' ? 'handle' : t.kind === 'real' ? 'real' : t.kind === 'str' ? 'string' : integral(t) ? (t.w <= 64 ? 'int' : 'wide')
  : t.kind === 'array' && !t.fields && t.len > 0 && ['int', 'real'].includes(kindOf(t.elem)) ? 'array'
  : t.kind === 'queue' && ['int', 'real'].includes(kindOf(t.elem)) ? 'open' : null);
const scalar = t => ['int', 'real', 'string', 'handle'].includes(kindOf(t));
const typeText = t => (t.kind === 'array' ? (t.unconstrained || !t.len ? 'an open array' : t.elem.kind === 'array' ? 'an array of arrays' : `an array of ${typeText(t.elem).replace(/^an? /, '')}s`)
  : t.kind === 'queue' ? (t.dyn ? 'a dynamic array' : 'a queue') : t.w > 64 ? `a ${t.w}-bit value` : `a ${t.kind === 'str' ? 'string' : t.kind}`);
const TAKES = 'the DPI takes integral values (svBitVecVal * or svLogicVecVal * over 64 bits), real, string and arrays of integral values of 64 bits or fewer or reals (fixed-size: a C array; dynamic: an open array)';

/** $__dpi("c_name", args…) of an imported function's or task's body (E its subprogram's: E.retT its result's type). */
export function dpiCall(E, e, loc, statement = false) {
  const cname = e.args[0].value, what = `import "DPI-C" ${e.dpiTask ? 'task' : 'function'} ${cname}`;
  const args = e.args.slice(1).map(a => bindExpr(E, a, null, loc));
  const outs = e.args.slice(1).map((a, k) => {
    if (!kindOf(args[k].t)) throw new ElabError(`${what}: its argument '${a.name}' is ${typeText(args[k].t)}: ${TAKES}`, loc);
    return a.dpiDir === 'out' || a.dpiDir === 'inout' ? bindLvalue(E, a, loc) : null;
  });
  const t = statement ? null : E.retT;
  if (t && !scalar(t)) throw new ElabError(`${what}: it returns ${typeText(t)}: the DPI returns integral values of 64 bits or fewer, real and string (a wider value or an array: an output argument)`, loc);
  const n = { k: 'svc', op: 'dpi', cname, what, args, outs, exports: exportsOf(E, e.dpiExports ?? [], loc), t: t ?? { kind: 'void', w: 0 }, loc };
  return statement ? { k: 'svtask', m: 'dpi', call: n, loc } : n;
}

/** The file's exported functions, as the import's scope sees them: [{ cname, fn (bound), loc }]. */
function exportsOf(E, list, loc) {
  return list.map(x => {
    const what = `export "DPI-C" function ${x.name}`, at = x.loc ?? loc, entry = E.sc.lookup(x.name);
    if (!entry || entry.kind !== 'func') throw new ElabError(`${what}: no function ${x.name} where the import is declared (export a function of the module or the file that imports)`, at);
    const d = entry.decl;
    if (d.kind === 'task') throw new ElabError(`${what}: ${x.name} is a task: C calls SystemVerilog functions (a task may wait, a C function cannot)`, at);
    const out = d.params.find(p => p.dir === 'out' || p.dir === 'inout');
    if (out) throw new ElabError(`${what}: its ${out.dir === 'out' ? 'output' : 'inout'} argument '${out.name}' is not supported: C gets the function's result`, at);
    const fn = boundFunction(entry, d.params.map(p => ({ k: 'c', val: null, t: elabType(entry.E, p.type, true) })), at);
    const bad = fn.params.find(p => !scalar(p.t));
    if (bad || (fn.retT && fn.retT.kind !== 'void' && !scalar(fn.retT))) throw new ElabError(`${what}: ${bad ? `its argument is ${typeText(bad.t)}` : `it returns ${typeText(fn.retT)}`}: ${TAKES}`, at);
    return { cname: x.cname, fn, loc: at };
  });
}

// a value to C (its kind's: a BigInt, a number, a string; a wide value's or an array's: { array: [its elements] }) and back
const ordered = (t, xs) => (t.desc ? [...xs].reverse() : xs);   // (C's [0]: the array's left element)
const toC = (v, t) => {
  const kind = kindOf(t);
  if (kind === 'real') return V.toReal(v);
  if (kind === 'string') return v.str ?? '';
  if (kind === 'array') return { array: ordered(t, v).map(e => toC(e, t.elem)) };
  // (an open array: its elements, their C type's width and sign or a double)
  if (kind === 'open') return { array: v.map(e => toC(e, t.elem)), open: { w: t.elem.w <= 32 ? 32 : 64, s: !!t.elem.s, real: t.elem.kind === 'real' } };
  const bits = v.v & ~v.x;   // (x and z: 0, a 2-state value's)
  // (svLogicVecVal's: aval the value's bits, x 1 and z 0; bval 1 for an x or a z, IEEE 1800 Annex I)
  const words = b => Array.from({ length: Math.ceil(t.w / 32) }, (_, k) => (b >> BigInt(32 * k)) & 0xffffffffn);
  if (kind === 'wide') return { array: words(bits), aval: words(v.v ^ v.x), bval: words(v.x), wide: true };
  return t.s ? BigInt.asIntN(t.w, bits) : bits;
};
const word = r => BigInt.asUintN(32, typeof r === 'bigint' ? r : BigInt(Math.trunc(Number(r ?? 0))));
const fromC = (r, t) => {
  const kind = kindOf(t);
  if (kind === 'real') return V.real(Number(r ?? 0));
  if (kind === 'string') return { str: String(r ?? '') };
  if (kind === 'array') return ordered(t, (r ?? []).map(e => fromC(e, t.elem)));
  if (kind === 'open') return (r ?? []).map(e => fromC(e, t.elem));
  const join = ws => BigInt.asUintN(t.w, (ws ?? []).reduce((a, x, k) => a | (word(x) << BigInt(32 * k)), 0n));
  if (kind === 'wide' && r?.aval) { const a = join(r.aval), b = join(r.bval); return V.mk(t.w, a ^ b, b, t.s); }   // (a z: aval 0, v 1)
  if (kind === 'wide') return V.mk(t.w, join(r), 0n, t.s);
  return V.mk(t.w, BigInt.asUintN(t.w, typeof r === 'bigint' ? r : BigInt(Math.trunc(Number(r ?? 0)))), 0n, t.s);
};

/** An imported function's or task's call: its C function's result (its output arguments the C's values). */
export function evalDpi(n, ctx) {
  const own = BUILTIN[n.cname], dpi = ctx.sim?.opts.dpi;   // (UVM's C: the simulator's own, #9140)
  if (!dpi && !own) throw new SimError(`${n.what}: no C file of the project defines ${n.cname}() (the DPI runs the project's C files on Silinx's C interpreter)`);
  // (a chandle: declared, as UVM's imports declare it, but not passed to the project's C nor returned by it yet)
  if (!own && [n.t, ...n.args.map(a => a.t)].some(t => kindOf(t) === 'handle')) throw new SimError(`${n.what}: a chandle passed to the project's C or returned by it is not supported yet`);
  const args = n.args.map((a, k) => {
    const v = toC(evalE(a, ctx), a.t);
    if (!n.outs[k]) return v;
    return v?.array ? { ...v, out: true } : { out: true, value: v, ...(typeof v === 'string' ? { str: true } : {}) };
  });
  // (an exported function C calls: run here, in the call's time, as a function of the test bench)
  const exports = new Map(n.exports.map(x => [x.cname, cargs => {
    const ps = x.fn.params, val = evalE({ k: 'call', fn: x.fn, args: cargs.map((c, k) => ({ k: 'c', val: fromC(c, ps[k].t), t: ps[k].t })), t: x.fn.retT, loc: x.loc }, ctx);
    return x.fn.retT && x.fn.retT.kind !== 'void' && val != null ? toC(val, x.fn.retT) : null;
  }]));
  const r = own ? own(ctx.sim, args.map(a => (a?.out ? a.value : a))) : dpi.call(n.cname, args, exports);
  // (its printf's: the console's, as $write's, a line ended by its '\n')
  if (r.output) ctx.sim.print(r.output.endsWith('\n') ? r.output.slice(0, -1) : r.output, r.output.endsWith('\n'));
  if (r.error) throw new SimError(`${n.what}: ${r.error}`);
  n.outs.forEach((L, k) => { if (L) doAssign({ target: L, value: { k: 'c', val: fromC(r.outs?.[k], n.args[k].t), t: n.args[k].t }, nb: false }, ctx); });
  return kindOf(n.t) ? fromC(r.value, n.t) : null;
}
