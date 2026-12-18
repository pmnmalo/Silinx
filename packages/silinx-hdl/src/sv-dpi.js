// Silinx - SystemVerilog's DPI (#8852, #8664 phase 7; IEEE 1800-2017 35), loaded with the classes (sv-class.js). An
// imported function, `import "DPI-C" function int add(int a, int b);`, is parsed as a function whose body calls the C
// function, `return $__dpi("add", a, b)` (verilog/parser-refuse.js's dpiImport; an imported task's, a void function's:
// the call alone); the call is run by the simulation's DPI, its option dpi (the project's C on Silinx's C interpreter:
// core/sv-dpi-c.js): dpi.call(name, args, exports) -> { value, outs, output, error }. An argument or a result: an
// integral value of 64 bits or fewer (its x and z bits 0, as a 2-state C value), a real, a string; an output or inout
// argument a pointer of the C function's (int *o), its value after the call the argument's (part 2). The functions the
// file exports (`export "DPI-C" function f;`) are the C's to call while it runs: exports, Map(C name -> function).
import { ElabError, bindLvalue, elabType } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { boundFunction } from './elab-call.js';
import { SimError, doAssign, evalE } from './interp.js';
import * as V from './values.js';

// a type's C side: 'int', 'real' or 'string'; null when the DPI takes none of it yet
const kindOf = t => (t.kind === 'real' ? 'real' : t.kind === 'str' ? 'string' : ['logic', 'int', 'enum'].includes(t.kind) && t.w <= 64 ? 'int' : null);
const typeText = t => (t.w > 64 ? `a ${t.w}-bit value` : `a ${t.kind === 'str' ? 'string' : t.kind}`);
const TAKES = 'the DPI takes integral values of 64 bits or fewer, real and string (others not supported yet)';

/** $__dpi("c_name", args…) of an imported function's or task's body (E its subprogram's: E.retT its result's type). */
export function dpiCall(E, e, loc, statement = false) {
  const cname = e.args[0].value, what = `import "DPI-C" ${e.dpiTask ? 'task' : 'function'} ${cname}`;
  const args = e.args.slice(1).map(a => bindExpr(E, a, null, loc));
  const outs = e.args.slice(1).map((a, k) => {
    if (!kindOf(args[k].t)) throw new ElabError(`${what}: its argument '${a.name}' is ${typeText(args[k].t)}: ${TAKES}`, loc);
    if (a.dpiDir !== 'out' && a.dpiDir !== 'inout') return null;
    if (args[k].t.kind === 'str') throw new ElabError(`${what}: its ${a.dpiDir === 'out' ? 'output' : 'inout'} argument '${a.name}' is a string: an output of the DPI is an integral value or a real (a string not supported yet)`, loc);
    return bindLvalue(E, a, loc);
  });
  const t = statement ? null : E.retT;
  if (t && !kindOf(t)) throw new ElabError(`${what}: it returns ${typeText(t)}: the DPI returns integral values of 64 bits or fewer, real and string (others not supported yet)`, loc);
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
    const bad = fn.params.find(p => !kindOf(p.t));
    if (bad || (fn.retT && fn.retT.kind !== 'void' && !kindOf(fn.retT))) throw new ElabError(`${what}: ${bad ? `its argument is ${typeText(bad.t)}` : `it returns ${typeText(fn.retT)}`}: ${TAKES}`, at);
    return { cname: x.cname, fn, loc: at };
  });
}

// a value to C (its kind's: a BigInt, a number, a string) and back
const toC = (v, t) => {
  const kind = kindOf(t);
  if (kind === 'real') return V.toReal(v);
  if (kind === 'string') return v.str ?? '';
  const bits = v.v & ~v.x;   // (x and z: 0, a 2-state value's)
  return t.s ? BigInt.asIntN(t.w, bits) : bits;
};
const fromC = (r, t) => {
  const kind = kindOf(t);
  if (kind === 'real') return V.real(Number(r ?? 0));
  if (kind === 'string') return { str: String(r ?? '') };
  return V.mk(t.w, BigInt.asUintN(t.w, typeof r === 'bigint' ? r : BigInt(Math.trunc(Number(r ?? 0)))), 0n, t.s);
};

/** An imported function's or task's call: its C function's result (its output arguments the C's values). */
export function evalDpi(n, ctx) {
  const dpi = ctx.sim?.opts.dpi;
  if (!dpi) throw new SimError(`${n.what}: no C file of the project defines ${n.cname}() (the DPI runs the project's C files on Silinx's C interpreter)`);
  const args = n.args.map((a, k) => {
    const v = toC(evalE(a, ctx), a.t);
    return n.outs[k] ? { out: true, value: v } : v;
  });
  // (an exported function C calls: run here, in the call's time, as a function of the test bench)
  const exports = new Map(n.exports.map(x => [x.cname, cargs => {
    const ps = x.fn.params, val = evalE({ k: 'call', fn: x.fn, args: cargs.map((c, k) => ({ k: 'c', val: fromC(c, ps[k].t), t: ps[k].t })), t: x.fn.retT, loc: x.loc }, ctx);
    return x.fn.retT && x.fn.retT.kind !== 'void' && val != null ? toC(val, x.fn.retT) : null;
  }]));
  const r = dpi.call(n.cname, args, exports);
  // (its printf's: the console's, as $write's, a line ended by its '\n')
  if (r.output) ctx.sim.print(r.output.endsWith('\n') ? r.output.slice(0, -1) : r.output, r.output.endsWith('\n'));
  if (r.error) throw new SimError(`${n.what}: ${r.error}`);
  n.outs.forEach((L, k) => { if (L) doAssign({ target: L, value: { k: 'c', val: fromC(r.outs?.[k], n.args[k].t), t: n.args[k].t }, nb: false }, ctx); });
  return kindOf(n.t) ? fromC(r.value, n.t) : null;
}
