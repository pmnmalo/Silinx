// Silinx - SystemVerilog's enumerations' methods and $typename (#8665): out of the start-up's bundle, loaded with the
// classes (sv-class.js re-exports them; elab-call.js reaches them through svClasses).
import * as V from './values.js';
import { ElabError, INT, STR, constOf } from './elaborate.js';
import { bindExpr } from './elab-expr.js';

// a type's name as $typename gives it (IEEE 1800-2017 20.6.1): a class's (its specialization's), an atom's keyword
// (int, integer, byte…), else its packed form (logic signed [7:0], bit [3:0], logic), string, real
export function typeName(t) {
  if (t.kind === 'class') return t.cls.name;
  if (t.kind === 'str') return 'string';
  if (t.kind === 'real') return 'real';
  if (t.kind === 'int' || t.kind === 'integer') return t.two ? 'int' : 'integer';   // (int: integer's 2-state)
  if (t.atom) return t.atom;
  if (t.w !== undefined && !t.elem) return `${t.two ? 'bit' : 'logic'}${t.s ? ' signed' : ''}${t.w > 1 ? ` [${t.left ?? t.w - 1}:${t.right ?? 0}]` : ''}`;
  return t.kind;
}

/** An enumeration's method (IEEE 1800-2017 6.19.5, #8665) on e (the parser's), of enum type t: first(), last(), num(),
 *  next(N), prev(N) (N constant, 1 by default; wrapping around; a value not among its names: the first) and name() (""
 *  for a value not among them), worked out by comparing e with each name's value. */
export function enumMethod(E, e, t, m, args, loc) {
  const items = t.enum, n = items.length, lit = v => ({ op: 'int', value: String(V.toBig(v)) });
  const pick = to => items.reduceRight((rest, it, i) => ({ op: 'cond', cond: { op: 'binary', o: '==', a: e, b: lit(it.val) }, then: to(i), else: rest }), null);
  const typed = (node) => ({ ...node, t });
  const N = () => (args[0] ? V.toNum(constOf(E, bindExpr(E, args[0], INT, loc), loc)) : 1);
  const want = { first: 0, last: 0, num: 0, name: 0, next: [0, 1], prev: [0, 1] }[m];
  if (want === undefined) throw new ElabError(`'${m}' is not a method of an enumeration (first, last, next, prev, num, name)`, loc);
  if (![want].flat().includes(args.length)) throw new ElabError(`an enumeration's ${m}() takes ${m === 'next' || m === 'prev' ? 'at most one argument' : 'no argument'}`, loc);
  switch (m) {
    case 'first': case 'last': return typed(bindExpr(E, lit(items[m === 'first' ? 0 : n - 1].val), t, loc));
    case 'num': return bindExpr(E, { op: 'int', value: String(n) }, INT, loc);
    case 'name': return bindExpr(E, withElse(pick(i => ({ op: 'str', value: items[i].name })), { op: 'str', value: '' }), STR, loc);
    default: {
      const k = (m === 'next' ? N() : -N()) % n;
      return typed(bindExpr(E, withElse(pick(i => lit(items[(i + k + n) % n].val)), lit(items[0].val)), t, loc));
    }
  }
}
// cond chain c with its last else (null) given e
function withElse(c, e) {
  if (!c) return e;
  return { ...c, else: withElse(c.else, e) };
}
