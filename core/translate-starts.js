// Silinx - what a VHDL function's Verilog needs that VHDL does by itself (core/translate-to-verilog.js, #11615): the value a variable
// with none of its own starts at in each call, a Verilog function keeping the last call's, and its loops' integers, each hiding what has
// its name. Isomorphic ES module.
import { cannot, walk } from './translate-util.js';

/** The value a variable of the type R starts at: its type's left (an integer range's, an enumeration's first, false, '0' of a bit), and 'U',
 *  x in Verilog, of std_logic. expr(e): an expression's text; width(R): a vector's, as widthOf gives it; first(R): an enumeration's first. */
export function startOf(R, { expr, width, first }) {
  switch (R.k) {
    case 'bit': return R.two ? "1'b0" : "1'bx";
    case 'vec': { const w = width(R), b = R.two ? '0' : 'x'; return !w ? cannot('a variable of a vector of a width not known') : w.n != null ? `${w.n}'b${b}` : `{(${w.c}){1'b${b}}}`; }
    case 'bool': return "1'b0";
    case 'enum': return first(R);
    case 'int': return R.range ? expr(R.range.left) : R.nn ? String(R.min ?? 0) : "32'sh80000000";
    case 'real': return '-1.7976931348623157e308';
    case 'time': return "64'bx";   // (Verilog's time has no negative values)
  }
  return cannot('a variable of this type in a function');
}

/** Whether the function f surely assigns the whole of its variable `name` before it reads it: a statement of its own, in no if, case or loop,
 *  before any that has its name. Its start is not written then: it would say nothing. */
export function assignedFirst(f, name) {
  const has = x => { let is = false; walk(x, n => { if (n.name === name) is = true; }); return is; };
  if ((f.decls || []).some(d => d.name !== name && has(d))) return false;
  const first = f.body.find(has);
  return first?.kind === 'assign' && first.target.op === 'ref' && first.target.name === name && !has(first.value);
}

/** Whether the process p assigns its variable `name`, whole or in part. */
export function writes(p, name) {
  let is = false;
  walk(p.body, n => { if (n.kind === 'assign') { let t = n.target; while (t.base) t = t.base; if (t.name === name) is = true; } });
  return is;
}

// the names in the unit, in lower case
function namesIn(unit) {
  const names = new Set();
  walk(unit, n => { for (const x of [n.name, n.var, n.label]) if (typeof x === 'string') names.add(x.toLowerCase()); });
  return names;
}

/** `base`, or base_2, base_3… : a name of the module's own that nothing in the unit has. */
export function freeName(cx, base) {
  cx.taken ??= namesIn(cx.mod);
  let v = base;
  for (let i = 2; cx.taken.has(v.toLowerCase()) || cx.declared.has(v); i++) v = `${base}_${i}`;
  cx.declared.add(v);
  return v;
}

/** The integer of a loop over `name`, declared once in `at` ({ loops, decls }: the module's or a function's): of its own name, or name_loop,
 *  name_loop_2… (one no other has) where the loop hides something of that name, another loop's variable too. */
export function loopInteger(cx, at, name, own) {
  const hidden = cx.names.get(name), depth = hidden?.kind === 'loop' ? (hidden.depth ?? 0) + 1 : hidden || cx.genvars.has(name) ? 1 : 0;
  const key = `${name} ${depth}`;
  if (!at.loops.has(key)) {
    const inModule = at.loops === cx.loops;
    let v = own;
    cx.taken ??= namesIn(cx.mod);
    if (depth) for (let i = 1; i === 1 || cx.taken.has(v.toLowerCase()) || inModule && cx.declared.has(v); i++) v = `${cx.spell(name)}_loop${i > 1 ? `_${i}` : ''}`;
    at.loops.set(key, v);
    if (inModule) cx.declared.add(v);
    at.decls.push(`integer ${v};`);
  }
  return { as: at.loops.get(key), depth };
}
