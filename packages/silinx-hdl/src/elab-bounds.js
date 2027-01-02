// The bounds of a VHDL expression's value (#11339), those of a vector that has none of its own: a parameter `x : std_logic_vector`, a function's
// result, a constant with no range. A literal, an & and an aggregate go from 0 up, as the index subtype natural does (IEEE 1076-1993, 7.2.4,
// 7.3.2); a conversion keeps the operand's, a logic operator the left one's; the other operators and the packages' functions give
// n - 1 downto 0, or what their type says. A constant folded has no trace of how it was written: the bounds are kept by expression, as it
// is bound.
import { boundsOf as runtimeBounds, isSlice } from './elab-length.js';
import { hasLength, lengthOf } from './elab-sign.js';
import { bindExpr } from './elab-expr.js';
import { ElabError, INT, STR, defaultValue, elabType, evalRange, fold, isConstNode, stdTypeName, walk } from './elaborate.js';
import { bindStmt } from './elab-stmt.js';
import * as V from './values.js';
import { ownResult } from './vhdl-strings.js';

const LOGIC = new Set(['&', '|', '^', '~^', 'nand', 'nor']);
const AT = new WeakMap();   // expression -> { from }: from it up, by its length, or { left, right, desc }; with its type's mark
const WRITTEN = new Set(['lit', 'str', 'concat', 'qualified']);   // (a literal is text until it is given to a vector)
const vector = n => n.t.kind === 'logic' && !n.t.scalar;

// a conversion's operand (std_logic_vector(x), a declared type's with no range), or null: a call
function converted(E, e) {
  if (e.op !== 'apply' || e.pkg || e.args.length !== 1) return null;
  const at = E.sc.lookup(e.name), t = at ? at.kind === 'type' && (at.t ?? at).unconstrained : stdTypeName(e.name)?.unconstrained;
  return t ? e.args[0].named !== undefined ? e.args[0].value : e.args[0] : null;
}

function boundsOf(E, e, n) {
  const of = x => AT.get(x) ?? null, { t } = n;   // (null: n - 1 downto 0)
  // (a logic operator of std_logic_vector and bit_vector, as XST has it: the left operand's own bounds, those of a signal, a slice, a
  // parameter; none of its own, a literal's or an &'s, n - 1 downto 0. GHDL's std_logic_1164 gives 1 to n)
  const leftOwn = x => { const b = t.mark ? of(x) : null; return b?.from === undefined ? b : null; };
  switch (e.op) {
    case 'lit': case 'str': case 'concat': return { from: 0 };
    case 'aggregate': return t.desc === false ? t : { from: 0 };   // (its choices' least on the left)
    case 'qualified': return e.expr && !(E.sc.lookup(e.type)?.t) ? of(e.expr) : t;
    // (std_logic_signed's -v and abs v: v's)
    case 'unary': { if (e.o === '~') return leftOwn(e.a); const x = E.slvArith === 'signed' ? of(e.a) : null; return x?.mark || x?.from !== undefined ? x : null; }
    case 'binary':
      if (LOGIC.has(e.o)) return leftOwn(e.a);
      // (std_logic_unsigned's and std_logic_signed's vector + 1, + a bit: the vector's; of two vectors, n - 1 downto 0)
      if ((e.o === '+' || e.o === '-') && E.slvArith && AT.has(e.a) !== AT.has(e.b)) { const x = of(AT.has(e.a) ? e.a : e.b); return x?.mark || x?.from !== undefined ? x : null; }
      return null;
    default: {
      const a = converted(E, e);
      return a ? of(a) : t;
    }
  }
}

/** The bounds of the expression e, bound as n, kept for whoever takes its value (withBounds). */
export function noteBounds(E, e, n) {
  if (vector(n) || (n.t.kind === 'str' && WRITTEN.has(e.op))) AT.set(e, { ...(boundsOf(E, e, n) ?? { left: n.t.w - 1, right: 0, desc: true }), mark: n.t.mark ?? null, ...(hasLength(n) && (n.own || isSlice(n)) ? { own: runtimeBounds(n) } : {}) });
}

/** n, the value of the expression e as it is bound, with the bounds that VHDL gives it: for a parameter, a result or a constant with none of its own. */
export function withBounds(n, e) {
  const b = AT.get(e);
  if (!b || !vector(n)) return n;
  if (hasLength(n)) {   // (a length known at run time only: its right bound is)
    if (n.own || isSlice(n)) return n;
    if (b.from === undefined) return b.own ? { ...n, own: b.own } : n;   // (its left operand's)
    const len = lengthOf(n), right = b.from ? len : fold({ k: 'bin', o: '-', a: len, b: { k: 'c', val: V.fromInt(1), t: INT }, t: INT });
    return { ...n, own: { right, desc: false } };
  }
  const { left, right, desc } = b.from === undefined ? b : { left: b.from, right: b.from + n.t.w - 1, desc: false };
  return n.t.left === left && n.t.right === right && !!n.t.desc === !!desc ? n : { ...n, t: { ...n.t, left, right, desc: !!desc } };
}

/** The bounds that the vectors ns, a function's returned values, all have: {} when they differ, or have none. */
export function commonBounds(ns) {
  const [t] = ns.map(n => n.t);
  return t?.left !== undefined && ns.every(n => n.t.left === t.left && n.t.right === t.right && !!n.t.desc === !!t.desc) ? { left: t.left, right: t.right, desc: !!t.desc } : {};
}

// ---------------------------------------------------------------- the elements' bounds
// VHDL-2008's arrays and records whose elements have no bounds of their own (#11966; IEEE 1076-2008, 5.3.2, 5.3.3 and 6.3):
// type m is array (natural range <>) of std_logic_vector; signal x : m(0 to 1)(3 downto 0); a record's field, r(d(1 downto 0)).
// A type with such an element still to be given its bounds is `partial` (at any depth); an object of one takes them from
// its value where it has one (a constant, a parameter, a port and its actual), and is an error where it has none.

/** Whether type t, or an element of it, has no bounds yet. */
const isOpen = t => !!t && !!(t.unconstrained || t.partial);
export const partly = (...ts) => (ts.some(isOpen) ? { partial: true } : null);
const nameOf = t => t.name ?? 'the array';
const sizeOf = t => (t.kind === 'array' && !t.fields ? t.len : t.w);

/** An array type of `elem`, its bounds r an evaluated range's; one of fields, a record. */
export const arrayOf = (elem, r, len) => ({ kind: 'array', left: r.left, right: r.right, desc: r.desc, lo: Math.min(r.left, r.right), len, elem, w: elem.w, ...(r.ix && { ix: r.ix }), ...partly(elem) });
export const recordOf = fields => ({ kind: 'array', fields, left: 0, right: fields.length - 1, desc: false, lo: 0, len: fields.length, elem: fields[0]?.t || INT, w: fields.reduce((a, f) => a + (f.t.w || 0), 0), ...partly(...fields.map(f => f.t)) });
// (a record with its fields' types given: still that record, `base`, to a conversion)
const refield = (t, types) => ({ ...recordOf(t.fields.map((f, k) => ({ ...f, t: types[k] }))), base: t.base ?? t.fields, ...(t.name && { name: t.name }) });
const reelem = (t, elem) => { const { partial: _p, ...rest } = t; return { ...rest, elem, w: t.unconstrained ? 0 : elem.w, ...partly(elem) }; };

/** Type t with the constraints `con` of a subtype indication (the parser's, each level's: a range, null for `open`, or a record's
 *  { fields: [{ name, con }] }). */
export function constrain(E, t, con, loc) {
  if (!con.length) return t;
  const [c, ...rest] = con;
  if (c?.fields) {
    if (!t.fields) throw new ElabError(`a constraint of a record's fields given to '${nameOf(t)}', which is no record`, loc);
    if (rest.length) throw new ElabError(`'${nameOf(t)}' has no elements to give bounds to: it is a record`, loc);
    for (const { name } of c.fields) if (!t.fields.some(f => f.name === name)) throw new ElabError(`record '${nameOf(t)}' has no field '${name}'`, loc);
    return refield(t, t.fields.map(f => { const own = c.fields.find(x => x.name === f.name); return own ? constrain(E, f.t, own.con, loc) : f.t; }));
  }
  if (t.fields) throw new ElabError(`a range given to '${nameOf(t)}', a record: write its fields' bounds, as in r(d(7 downto 0))`, loc);
  const array = t.kind === 'array';
  if (c && !t.unconstrained && t.kind !== 'str') throw new ElabError(array || (t.kind === 'logic' && !t.scalar) ? 'bounds given to an array that has its own already' : 'bounds given to an element that is no array', loc);
  if (!array) {
    if (rest.length) throw new ElabError('bounds given to an element that is no array', loc);
    return !c ? t : t.kind === 'str' ? elabType(E, { kind: 'string', range: c }) : elabType(E, { kind: 'logic', range: c, signed: t.s, mark: t.mark });
  }
  const elem = constrain(E, t.elem, rest, loc);
  if (!c) return reelem(t, elem);
  const r = evalRange(E, c, t.ix);   // (ix: its index's type, a literal of two types there, #11944)
  return { ...arrayOf(elem, r, r.isNull ? 0 : Math.abs(r.left - r.right) + 1), ...(t.name && { name: t.name }) };
}

/** Type t, as declared, its missing bounds those of type `of`, its value's: `what` names it. A length that t has is the value's too. */
export function settled(t, of, what, loc) {
  if (!isOpen(t)) {
    if (sizeOf(t) !== sizeOf(of) && t.kind === of.kind && (t.kind === 'array' || t.kind === 'logic')) throw new ElabError(`${what}: a length of ${sizeOf(t)} is wanted, and what it is given has ${sizeOf(of)}`, loc);
    if (t.kind === 'array' && !t.fields && t.len > 1 && !!t.desc !== !!of.desc) throw new ElabError(`${what}: an array of vectors against its value's direction is not supported`, loc);
    return t;
  }
  if (t.kind !== of.kind || !!t.fields !== !!of.fields || isOpen(of) || of.moving) throw noBounds(t, loc);
  if (t.kind !== 'array') return { ...of, s: t.s, ...(t.mark && { mark: t.mark }) };
  if (t.fields) return refield(t, t.fields.map((f, k) => settled(f.t, of.fields[k].t, what, loc)));
  const { unconstrained: _u, ...own } = t, elem = settled(t.elem, of.elem, what, loc);
  if (!t.unconstrained && t.len !== of.len) throw new ElabError(`${what}: a length of ${t.len} is wanted, and what it is given has ${of.len}`, loc);
  return reelem(t.unconstrained ? { ...own, left: of.left, right: of.right, desc: !!of.desc, lo: of.lo, len: of.len } : t, elem);
}

/** An error where two arrays, or two records, of one type have elements of other lengths: what takes (`what`, of type t) and what it is given. */
export function elementsFit(t, of, what, loc) {
  if (t.kind !== 'array' || of.kind !== 'array' || !!t.fields !== !!of.fields) return;
  const wrong = t.fields ? (t.base ?? t.fields) === (of.base ?? of.fields) && t.fields.some((f, k) => !isOpen(f.t) && !sameSize(f.t, of.fields[k].t)) : !isOpen(t.elem) && !sameSize(t.elem, of.elem);
  if (wrong) throw new ElabError(`${what} and what it is given have elements of two lengths`, loc);
}

/** The error of an object of type t, whose elements have no bounds, naming what to write. */
export function noBounds(t, loc) {
  if (t.unconstrained && t.kind === 'array') return new ElabError(`unconstrained type '${nameOf(t)}' needs an index range`, loc);
  if (t.fields) {
    const f = t.fields.find(x => isOpen(x.t));
    return new ElabError(`the field '${f.name}' of '${nameOf(t)}' has no length here: give it, as in ${t.name ?? 'r'}(${f.name}(7 downto 0))`, loc);
  }
  return new ElabError(`the elements of '${nameOf(t)}' have no length here: give it, as in ${t.name ?? 'm'}(0 to 1)(7 downto 0)`, loc);
}

/** Type t, what an aggregate e is wanted of, its elements' missing bounds those of the elements that e gives, all of one length. */
export function ofElements(E, e, t, loc) {
  if (!t?.partial || t.kind !== 'array') return t;
  if (t.fields) {
    const given = f => { const k = t.fields.indexOf(f), it = e.items.some(i => i.choices) ? e.items.find(i => i.choices?.some(c => c === 'others' || c.name === f.name)) : e.items[k]; return it?.value; };
    return refield(t, t.fields.map(f => (isOpen(f.t) && given(f) ? ofValue(E, given(f), f.t, loc) : f.t)));
  }
  const of = e.items.map(i => ofValue(E, i.value, t.elem, loc)), a = of[0];
  if (!a) throw noBounds(t, loc);
  for (const b of of) if (!sameSize(a, b)) throw new ElabError(`the elements that an aggregate gives '${nameOf(t)}' are not of one length`, loc);
  return reelem(t, a);
}

/** The array type T of a concatenation, its elements' missing bounds those of its first operand's. */
export const ofParts = (T, parts, nest, loc) => reelem(T, settled(T.elem, nest(parts[0].t) === nest(T) ? parts[0].t.elem : parts[0].t, `an element of '${nameOf(T)}'`, loc));
export const sameSize = (a, b) => sizeOf(a) === sizeOf(b) && (a.kind !== 'array' || (a.fields ? a.fields.every((f, k) => sameSize(f.t, b.fields[k].t)) : sameSize(a.elem, b.elem)));

const depth = t => (t?.kind === 'array' && !t.fields ? 1 + depth(t.elem) : 0);
// the type of e, a value of type t with no bounds
function ofValue(E, e, t, loc) {
  if (!isOpen(t)) return t;
  if (e.op === 'aggregate' && t.kind === 'array') {
    const to = ofElements(E, e, t, loc);
    return to.unconstrained ? bindExpr(E, e, to, loc).t : to;
  }
  const { t: of } = bindExpr(E, e, t, loc);   // (a part, VHDL-2008's, has them in its elements, #11965)
  return settled(t, depth(of) > depth(t) ? of.elem : of, `an element of '${nameOf(t)}'`, loc);
}

// ---------------- strings of a length known as it runs
// A VHDL string whose length is known only as it runs (#12171): a subprogram's variable or constant of its parameter's length,
// string(1 to x'length), string(x'range), string(1 to n). Its type says `run`; it is made of that length at each call (strfill),
// and a whole value given to it is given to the slice of all of it, which checks the length.
const one = () => ({ k: 'c', val: V.fromInt(1), t: INT });
const stringLength = a => ({ k: 'strlen', a, t: INT });
/** The 'left or the 'right of a string whose bounds are known only as it runs (#12182). */
export const boundNode = (a, at) => ({ k: 'strlen', a, at, t: INT });
const isOne = n => n.k === 'c' && V.toNum(n.val) === 1;
const ofObject = (E, e) => e.op !== 'ref' || ['loc', 'alias'].includes(E.sc.lookup(e.name)?.kind);

/** The range r, x'range of a string of no known length as 1 to x'length, or x'left to x'right when x is `open` (#12182); any other as it is. */
export function openRange(E, r) {
  if (!r?.of || E.lang !== 'vhdl' || !ofObject(E, r.of)) return r;
  const n = bindExpr(E, r.of, null);
  if (n.t.kind !== 'str' || n.t.slen !== undefined || n.k === 'c' || n.k === 'str') return r;
  if (n.t.both) throw new ElabError(`the range of '${r.of.name ?? 'the value'}', a string numbered upwards or downwards as it runs, is not supported here`, r.of.loc);
  if (n.t.open) {
    const [left, right] = (r.reverse ? ['right', 'left'] : ['left', 'right']).map(attr => ({ op: 'attr', prefix: r.of, attr, args: [] }));
    return { left, right, dir: n.t.sdesc === !r.reverse ? 'downto' : 'to', length: stringLength(n) };
  }
  const first = { op: 'int', value: '1' }, last = { op: 'attr', prefix: r.of, attr: 'length', args: [] };
  return r.reverse ? { left: last, right: first, dir: 'downto' } : { left: first, right: last, dir: 'to' };
}

/** The declaration d of such a string, in a subprogram: made here, true; of any other, false. */
export function runString(E, d) {
  if (!E.entry || E.lang !== 'vhdl' || (d.kind !== 'signal' && d.kind !== 'const') || d.type?.kind !== 'string' || !d.type.range) return false;
  const r = openRange(E, d.type.range);
  if (r.of || (r.dir !== 'to' && !r.length)) return false;
  const left = bindExpr(E, r.left, INT, d.loc), n = r.length ?? bindExpr(E, r.right, INT, d.loc);
  if ((!isOne(left) && !r.length) || isConstNode(n) || n.t.kind !== 'int') return false;
  const t = { ...STR, run: true, ...(r.length && { open: true, sdesc: r.dir === 'downto' }) }, i = E.fb.alloc(t, defaultValue(t, E.lang), d.name), ent = { kind: 'loc', i, t, lvl: E.fb.level };
  E.sc.def(d.name, ent);
  const ref = { op: 'ref', name: d.name }, value = d.init ?? d.value;
  E.entry.push({ k: 'asg', target: bindExpr(E, ref, null, d.loc), value: { k: 'strfill', n, ...(r.length && { left }), chars: [], other: '\u0000', t: STR }, nb: false, delay: null, delayUnit: 1, loc: d.loc });
  if (value) E.entry.push(bindStmt(E, { kind: 'assign', target: ref, value, nonblocking: false, delay: null, loc: d.loc }, d.loc));
  if (d.kind === 'const') ent.fixed = true;
  return true;
}

/** An assignment's target, such a string whole: the slice of all of it, and what its aggregate takes its length from. */
export const wholeRun = target => (target.k === 'loc' && target.t.run
  ? { k: 'strslice', base: target, ...(target.t.open ? { left: boundNode(target, 'left'), right: boundNode(target, 'right') } : { left: one(), right: stringLength(target) }), dir: target.t.sdesc ? 'downto' : 'to', name: target.name, t: { ...STR, run: stringLength(target) } } : target);

/** The alias d of a string n of no known length, given that length, string(1 to x'length) is x: the object itself, numbered from 1; null: any other. */
export function wholeAlias(E, d, n) {
  const r = d.type?.kind === 'string' && d.target?.op === 'ref' && n.t.kind === 'str' && n.t.slen === undefined ? d.type.range : null;
  const same = e => e?.op === 'ref' && e.name === d.target.name;
  const whole = !!r && (r.of ? same(r.of) && !r.reverse
    : r.dir === 'to' && isOne(bindExpr(E, r.left, INT, d.loc)) && r.right.op === 'attr' && r.right.attr === 'length' && same(r.right.prefix));
  return !whole ? null : n.t.open && !r.of ? { ...n, t: STR } : n;
}

/** A string aggregate with others, of a length known as it runs: its characters, and the others'. */
export function fillOf(length, chars, other, loc) {
  if (other === null) throw new ElabError('a string aggregate of a length known only as it runs needs others', loc);
  return { k: 'strfill', n: length, chars, other, t: STR };
}

/** The function fn, bound: a string that it returns with no bounds of its own keeps its value's (#12196). One that calls itself is bound again,
 *  its calls of that type (fn.again). */
export function stringResult(E, entry, key, fn) {
  if (E.lang !== 'vhdl' || fn.retT?.kind !== 'str' || fn.retT.slen !== undefined || fn.retT.sleft !== undefined || fn.retT.char) return;
  const rets = [], again = fn.recursive && !entry.results?.has(key);
  walk(fn.body, x => { if (x.k === 'ret' && x.value) rets.push(x); });   // (a "01", bound as bits, too)
  const t = ownResult(rets, fn, again);
  if (!t) return;
  fn.retT = { ...STR, ...t };
  for (const s of rets) s.own = true;
  if (again) { (entry.results ??= new Map()).set(key, fn.retT); fn.again = true; }
}
