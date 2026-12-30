// Silinx - the arrays of vectors a VHDL source assigns or compares whole, written in Verilog (#10476), for
// core/translate-to-verilog.js: IEEE 1364's Verilog reads and assigns a memory one element at a time, so that a copy, a
// slice, an & of arrays or an aggregate is an assignment of each element, and a comparison one of each pair. Expressions
// in and out are the VHDL parser's nodes; the caller writes them. Isomorphic ES module.
import { cannot, intOf, walk } from './translate-util.js';

const int = value => ({ op: 'int', value });
// the constant indices of a range, from its left to its right; what: the array named in the message
function indices(range, what, node) {
  const l = intOf(range?.left), r = intOf(range?.right);
  if (l == null || r == null) cannot(`${what} (its index range is not constant)`, node);
  const down = range.dir === 'downto', n = down ? l - r : r - l;
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => (down ? l - i : l + i));
}
/** The type of the array of vectors that e names, whole or a slice of it ({ k: 'array', range, elem }), else null. */
export function arrayNamed(cx, e) {
  const R = cx.names.get(e?.op === 'slice' ? e.base?.name : e?.op === 'ref' ? e.name : null)?.type;
  return R?.k !== 'array' ? null : e.op === 'slice' ? { ...R, range: { left: e.left, right: e.right, dir: e.dir } } : R;
}
// an array's elements, or a slice's, from the left: [{ name, at, e }], e the element's node
function named(cx, e, node) {
  const name = e.op === 'slice' ? e.base.name : e.name, what = `the array '${cx.spell(name)}' as a whole`;
  return indices(arrayNamed(cx, e).range, what, node).map(at => ({ name, at, e: { op: 'apply', name, args: [int(at)], loc: e.loc } }));
}
// the nodes of a value of n elements given to an array of the range's indices
function valuesOf(cx, e, at, node) {
  if (e.op === 'qualified') return valuesOf(cx, e.expr, at, node);
  if (arrayNamed(cx, e)) return named(cx, e, node).map(x => x.e);
  if (e.op === 'concat') return e.parts.flatMap(p => (arrayNamed(cx, p) || p.op === 'concat' ? valuesOf(cx, p, [], node) : [p]));
  if (e.op === 'cond') {
    const [a, b] = [e.then, e.else].map(x => valuesOf(cx, x, at, node));
    if (a.length !== b.length) cannot('a choice of arrays of different lengths', node);
    return a.map((x, i) => ({ ...e, then: x, else: b[i] }));
  }
  if (e.op !== 'aggregate') cannot('an expression whose value is an array', node);
  const given = new Map(), rest = e.items.find(i => i.choices?.includes('others'));
  e.items.forEach((it, i) => {
    for (const c of it.choices ?? [int(at[i])]) {
      if (c === 'others') continue;
      for (const k of c.range ? indices(c.range, 'an aggregate', node) : [intOf(c)]) k == null ? cannot('an aggregate with named choices that are not constant', node) : given.set(k, it.value);
    }
  });
  return at.map(k => given.get(k) ?? rest?.value ?? cannot('an aggregate that does not give every element', node));
}
/** The assignments of target <= value, or target := value, an array of vectors, one for each element: [{ target, value }].
 *  blocking: each takes effect at once, so that an element is written after those that read it. */
export function arrayAssigns(cx, target, value, blocking, node) {
  const to = named(cx, target, node), from = valuesOf(cx, value, to.map(t => t.at), node), name = to[0]?.name;
  if (from.length !== to.length) cannot(`an array of ${from.length} elements given to one of ${to.length}`, node);
  let left = to.map((t, i) => ({ target: t.e, value: from[i], at: t.at, reads: blocking ? readsOf(from[i], name) : new Set() }));
  const out = [];
  while (left.length) {
    const free = left.filter(x => !left.some(y => y !== x && (y.reads.has(x.at) || y.reads.has('any'))));
    if (!free.length) cannot(`an array whose elements change places in '${cx.spell(name)}' (one needs the other's old value)`, node);
    out.push(...free);
    left = left.filter(x => !free.includes(x));
  }
  return out;
}
// the indices of the array name that a value reads ('any': one that is not constant, or the whole)
function readsOf(e, name) {
  const at = new Set();
  walk(e, n => {
    if (n.op === 'ref' && n.name === name) at.add('any');
    if (n.op === 'apply' && n.name === name) at.add(intOf(n.args[0]) ?? 'any');
  });
  return at;
}
/** The comparison a = b or a /= b of arrays of vectors, by its elements; null when neither is one. */
export function arrayCompare(cx, e) {
  const of = arrayNamed(cx, e.a) ? e.a : arrayNamed(cx, e.b) ? e.b : null;
  if (!of || !['=', '/=', '==', '!='].includes(e.o)) return null;
  const at = named(cx, of, e).map(x => x.at), a = valuesOf(cx, e.a, at, e), b = valuesOf(cx, e.b, at, e), same = e.o === '=' || e.o === '==';
  if (a.length !== b.length || !a.length) cannot('a comparison of arrays of different lengths', e);
  return { same, pairs: a.map((x, i) => ({ op: 'binary', o: e.o, a: x, b: b[i], loc: e.loc })) };
}
/** Whether an array of the type R has elements of one bit: with a value of its own it is one vector, whose elements are written the same, m[a];
 *  XST for the Spartan-3E loses the first values of a memory of single bits (#11722). */
export const ofBits = R => R?.k === 'array' && (R.elem.k === 'bit' || R.elem.k === 'bool' || (R.elem.k === 'enum' && R.elem.w === 1));
/** The value v of such an array as one vector's, its left element first; text: an element's node in Verilog. */
export function bitsValue(cx, R, v, node, text) {
  while (v?.op === 'ref' && cx.names.get(v.name)?.kind === 'const') v = cx.names.get(v.name).value;   // (another constant: its value, there at the start)
  const runs = [];
  for (const e of valuesOf(cx, v, indices(R.range, 'the initial value of an array', node), node)) {
    const c = text(e), last = runs.at(-1);
    if (last?.c === c) last.n++; else runs.push({ c, n: 1 });
  }
  const n = runs.reduce((a, x) => a + x.n, 0);
  if (n <= 64 && runs.every(x => /^1'b[01xz]$/.test(x.c))) return `${n}'b${runs.map(x => x.c.at(-1).repeat(x.n)).join('')}`;
  return `{${runs.map(x => (x.n === 1 ? x.c : `{${x.n}{${x.c}}}`)).join(', ')}}`;
}
