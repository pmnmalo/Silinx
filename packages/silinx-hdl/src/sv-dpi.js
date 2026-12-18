// Silinx - SystemVerilog's DPI (#8852, #8664 phase 7; IEEE 1800-2017 35), loaded with the classes (sv-class.js). An
// imported function, `import "DPI-C" function int add(int a, int b);`, is parsed as a function whose body calls the C
// function, `return $__dpi("add", a, b)` (verilog/parser-refuse.js's dpiImport); the call is run by the simulation's
// DPI, its option dpi (the project's C on Silinx's C interpreter: core/sv-dpi-c.js): dpi.call(name, args) ->
// { value, output, error }. An argument or a result: an integral value of 64 bits or fewer (its x and z bits 0, as a
// 2-state C value), a real, a string.
import { ElabError } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { SimError, evalE } from './interp.js';
import * as V from './values.js';

// a type's C side: 'int', 'real' or 'string'; null when the DPI takes none of it yet
const kindOf = t => (t.kind === 'real' ? 'real' : t.kind === 'str' ? 'string' : ['logic', 'int', 'enum'].includes(t.kind) && t.w <= 64 ? 'int' : null);
const typeText = t => (t.w > 64 ? `a ${t.w}-bit value` : `a ${t.kind === 'str' ? 'string' : t.kind}`);

/** $__dpi("c_name", args…) of an imported function's body (E its function's: E.retT its result's type, none: void). */
export function dpiCall(E, e, loc, statement = false) {
  const cname = e.args[0].value;
  const args = e.args.slice(1).map(a => bindExpr(E, a, null, loc));
  args.forEach((a, k) => {
    if (!kindOf(a.t)) throw new ElabError(`import "DPI-C" function ${cname}: its argument '${e.args[k + 1].name}' is ${typeText(a.t)}: the DPI takes integral values of 64 bits or fewer, real and string (others not supported yet)`, loc);
  });
  const t = statement ? null : E.retT;
  if (t && !kindOf(t)) throw new ElabError(`import "DPI-C" function ${cname}: it returns ${typeText(t)}: the DPI returns integral values of 64 bits or fewer, real and string (others not supported yet)`, loc);
  const n = { k: 'svc', op: 'dpi', cname, args, t: t ?? { kind: 'void', w: 0 }, loc };
  return statement ? { k: 'svtask', m: 'dpi', call: n, loc } : n;
}

/** An imported function's call: its C function's result. */
export function evalDpi(n, ctx) {
  const dpi = ctx.sim?.opts.dpi;
  if (!dpi) throw new SimError(`import "DPI-C" function ${n.cname}: no C file of the project defines ${n.cname}() (the DPI runs the project's C files on Silinx's C interpreter)`);
  const args = n.args.map(a => {
    const v = evalE(a, ctx), kind = kindOf(a.t);
    if (kind === 'real') return V.toReal(v);
    if (kind === 'string') return v.str ?? '';
    const bits = v.v & ~v.x;   // (x and z: 0, a 2-state value's)
    return a.t.s ? BigInt.asIntN(a.t.w, bits) : bits;
  });
  const r = dpi.call(n.cname, args);
  // (its printf's: the console's, as $write's, a line ended by its '\n')
  if (r.output) ctx.sim.print(r.output.endsWith('\n') ? r.output.slice(0, -1) : r.output, r.output.endsWith('\n'));
  if (r.error) throw new SimError(`import "DPI-C" function ${n.cname}: ${r.error}`);
  const kind = kindOf(n.t);
  if (!kind) return null;
  if (kind === 'real') return V.real(Number(r.value ?? 0));
  if (kind === 'string') return { str: String(r.value ?? '') };
  return V.mk(n.t.w, BigInt.asUintN(n.t.w, typeof r.value === 'bigint' ? r.value : BigInt(Math.trunc(Number(r.value ?? 0)))), 0n, n.t.s);
}
