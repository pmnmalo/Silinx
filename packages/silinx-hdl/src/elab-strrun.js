// A VHDL string whose length is known only as it runs (#12171): a subprogram's variable or constant of its parameter's length,
// string(1 to x'length), string(x'range), string(1 to n). Its type says `run`; it is made of that length at each call (strfill),
// and a whole value given to it is given to the slice of all of it, which checks the length.
import * as V from './values.js';
import { ElabError, INT, STR, defaultValue, isConstNode } from './elaborate.js';
import { bindExpr } from './elab-expr.js';
import { bindStmt } from './elab-stmt.js';

const one = () => ({ k: 'c', val: V.fromInt(1), t: INT });
const lengthOf = a => ({ k: 'strlen', a, t: INT });
const isOne = n => n.k === 'c' && V.toNum(n.val) === 1;
const ofObject = (E, e) => e.op !== 'ref' || ['loc', 'alias'].includes(E.sc.lookup(e.name)?.kind);

/** The range r, x'range of a string of no known length as 1 to x'length; any other as it is. */
export function openRange(E, r) {
  if (!r?.of || E.lang !== 'vhdl' || !ofObject(E, r.of)) return r;
  const n = bindExpr(E, r.of, null);
  if (n.t.kind !== 'str' || n.t.slen !== undefined || n.k === 'c' || n.k === 'str') return r;
  const first = { op: 'int', value: '1' }, last = { op: 'attr', prefix: r.of, attr: 'length', args: [] };
  return r.reverse ? { left: last, right: first, dir: 'downto' } : { left: first, right: last, dir: 'to' };
}

/** The declaration d of such a string, in a subprogram: made here, true; of any other, false. */
export function runString(E, d) {
  if (!E.entry || E.lang !== 'vhdl' || (d.kind !== 'signal' && d.kind !== 'const') || d.type?.kind !== 'string' || !d.type.range) return false;
  const r = openRange(E, d.type.range);
  if (r.of || r.dir !== 'to') return false;
  const left = bindExpr(E, r.left, INT, d.loc), n = bindExpr(E, r.right, INT, d.loc);
  if (!isOne(left) || isConstNode(n) || n.t.kind !== 'int') return false;
  const t = { ...STR, run: true }, i = E.fb.alloc(t, defaultValue(t, E.lang), d.name), ent = { kind: 'loc', i, t, lvl: E.fb.level };
  E.sc.def(d.name, ent);
  const ref = { op: 'ref', name: d.name }, value = d.init ?? d.value;
  E.entry.push({ k: 'asg', target: bindExpr(E, ref, null, d.loc), value: { k: 'strfill', n, chars: [], other: '\u0000', t: STR }, nb: false, delay: null, delayUnit: 1, loc: d.loc });
  if (value) E.entry.push(bindStmt(E, { kind: 'assign', target: ref, value, nonblocking: false, delay: null, loc: d.loc }, d.loc));
  if (d.kind === 'const') ent.fixed = true;
  return true;
}

/** An assignment's target, such a string whole: the slice of all of it, and what its aggregate takes its length from. */
export const wholeRun = target => (target.k === 'loc' && target.t.run
  ? { k: 'strslice', base: target, left: one(), right: lengthOf(target), dir: 'to', name: target.name, t: { ...STR, run: lengthOf(target) } } : target);

/** Whether the alias d of a string of no known length is given that length, string(1 to x'length) is x: the object itself. */
export function wholeAlias(E, d, n) {
  const r = d.type?.kind === 'string' && d.target?.op === 'ref' && n.t.kind === 'str' && n.t.slen === undefined ? d.type.range : null;
  const same = e => e?.op === 'ref' && e.name === d.target.name;
  return !!r && (r.of ? same(r.of) && !r.reverse
    : r.dir === 'to' && isOne(bindExpr(E, r.left, INT, d.loc)) && r.right.op === 'attr' && r.right.attr === 'length' && same(r.right.prefix));
}

/** A string aggregate with others, of a length known as it runs: its characters, and the others'. */
export function fillOf(length, chars, other, loc) {
  if (other === null) throw new ElabError('a string aggregate of a length known only as it runs needs others', loc);
  return { k: 'strfill', n: length, chars, other, t: STR };
}
