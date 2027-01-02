// The sign of VHDL's vectors in an expression (#9952): numeric_std's operators take two signed or two unsigned, so a
// string literal beside a signed is a signed (c = "1000", c + "111"), a concatenation with a signed among its parts is
// one, and one of literals and bits alone (a & "000") is what its neighbour is. Out of elab-expr.js, which calls them.
import * as V from './values.js';
import { BIT, BOOL, ElabError, INT, collectRW, containsKind, diag, fold, vecT, walk } from './elaborate.js';

/** A bit; Verilog's `reg signed s` a signed one, which a wider expression extends with its sign (#9962). */
export const bitOf = s => (s ? { ...BIT, s: true } : BIT);

/** A vector whose text names no type: a string literal, or a concatenation of literals and bits. */
export const untyped = n => n.t.kind === 'logic' && !n.t.scalar && (n.strText !== undefined || !!n.bare);

// a vector whose type its context says: a literal, or bits joined, `a & b`
const open = n => untyped(n) || (n.k === 'cat' && !n.t.mark && !n.t.s && n.parts.every(p => p.t.scalar || open(p)));

/** Whether std_logic_signed's operators read n as a std_logic_vector though nothing in it says so (#11670): a literal, or bits joined,
 *  alone or beside another, an integer, a bit or a std_logic_vector; beside a vector of another type it is of that one. */
export const openSigned = (n, beside) => n.t.kind === 'logic' && !n.t.scalar && !n.t.s && open(n) &&
  (!beside || beside.t.kind !== 'logic' || beside.t.scalar || !!beside.t.s || beside.t.mark === 'std_logic_vector' || open(beside));

/** n beside `other`: signed when n names no type and the other is a signed. */
export function besideSigned(n, other) {
  if (other.t.kind !== 'logic' || !other.t.s || n.t.s || !untyped(n)) return n;
  return { ...n, ...(n.k === 'c' && { val: V.withSign(n.val, true) }), t: { ...n.t, s: true } };
}

const LOGIC_NAME = { __proto__: null, '|': 'or', '^': 'xor', '~^': 'xnor' };

/** The operands a and b of VHDL-2008's logical operator o of a vector and a single std_logic (IEEE 1076-2008, 9.2.2; std_logic_1164's, numeric_std's
 *  and bit_vector's), `v and en`: the single one beside each element of the vector, of its type and length (#11964). Others as they are. */
export function besideEach(o, a, b, loc) {
  const one = n => n.t.kind === 'logic' && !!n.t.scalar, many = n => n.t.kind === 'logic' && !n.t.scalar;
  if (!(one(a) ? many(b) : one(b) && many(a))) return [a, b];
  const [x, v] = one(a) ? [a, b] : [b, a], { w } = v.t;
  if (v.t.moving && !hasLength(v) && o !== '&') noLength(LOGIC_NAME[o] ?? o, loc);
  const each = { ...fold({ k: 'repl', count: cint(w), a: x, t: { ...vecT(w, v.t.s) } }), ...(hasLength(v) && { len: lengthOf(v) }) };
  return x === a ? [each, v] : [v, each];
}

/** The type mark of a VHDL vector made of the vectors `ts` (types), std_logic_vector or bit_vector: theirs (#9955:
 *  std_logic_signed's operators read a std_logic_vector as a signed by it), `made` of others'. One made of a slice of
 *  run-time bounds has none and is `moving` as the slice is: its type's width is not its length. */
export function markOf(...ts) {
  if (ts.some(t => t.moving)) return { moving: true };
  const m = ts.find(t => t.kind === 'logic' && !t.scalar && t.mark)?.mark;
  return m && { mark: m, made: true };
}

/** The type of a function's result, bound as fn, for the arguments `args`: with no length of its own, a `moving` one's is moving. */
export const resultType = (fn, args) => (fn.retT.made && args.some((a, k) => a.t.moving && !fn.params[k]?.own) ? { ...vecT(fn.retT.w, fn.retT.s), moving: true } : fn.retT);

/** std_logic_1164's = between vectors of the types a and b: whether their lengths are known to differ. A `moving` one is
 *  compared by its value (#9956, #9963) but with a vector whose type is a declared one. */
export function lengthsDiffer(a, b) {
  const own = t => t.mark && !(t.made && (a.moving || b.moving));
  return a.w !== b.w && !!(own(a) || own(b));
}

/** A VHDL concatenation of the vectors and bits `parts`: of its parts' type, signed with a signed one; bare when none names a type. */
export function concatNode(parts) {
  const typed = parts.filter(p => !p.t.scalar && !untyped(p));
  const s = typed.some(p => p.t.kind === 'logic' && p.t.s), t = vecT(parts.reduce((w, p) => w + p.t.w, 0), s);
  if (parts.some(hasLength)) return ofLength(movingConcat(parts, t.w), parts.map(lengthOf).reduce(plus), t, ...(s ? [] : typed.map(p => p.t)));
  const n = fold({ k: 'cat', parts, t: { ...t, ...(!s && markOf(...typed.map(p => p.t))) } });
  return typed.length ? n : { ...n, bare: true };
}

// std_logic_arith mixes unsigned and signed operands as signed: the unsigned one is extended
// with a 0 sign bit (numeric_std does not allow the mix, so this never changes its results)
export function mixedSign(a, b) {
  if (a.t.kind !== 'logic' || b.t.kind !== 'logic' || !!a.t.s === !!b.t.s) return [a, b];
  const widen = n => { const c = fold({ k: 'conv', a: n, ext: false, t: vecT(n.t.w + 1, true) }); return hasLength(n) ? { ...c, len: plus(lengthOf(n), cint(1)) } : c; };
  return a.t.s ? [a, widen(b)] : [widen(a), b];
}

// A loop's variable that n is, one of the loops n is in; whether n is made of such ones and constants alone: a constant of its own in each turn
const loopOf = (E, n) => (n.k === 'loc' && !n.up ? E.loops?.find(l => l.fb === E.fb && l.i === n.i) : undefined);
const eachTurn = (E, n) => n.k === 'c' || !!loopOf(E, n) || (n.k === 'bin' ? eachTurn(E, n.a) && eachTurn(E, n.b) : (n.k === 'un' || n.k === 'conv') && eachTurn(E, n.a));

// Whether the constant n is made of a generate's index
const ofGenerate = n => !!n && (!!n.turn || [n.src, n.a, n.b].some(ofGenerate));

// The least and the greatest value of the integer n: a constant's own, a loop's variable the loop's, a sum's of such ones, else its subtype's (INTEGER's with no range)
function spanOf(E, n) {
  if (n.k === 'c' && !n.val.x) return [V.toBig(n.val), V.toBig(n.val)];
  const loop = loopOf(E, n), sum = n.k === 'bin' && (n.o === '+' || n.o === '-') && eachTurn(E, n);
  if (!loop && !sum) return [BigInt(n.t.rlo ?? -2147483648), BigInt(n.t.rhi ?? 2147483647)];
  const [a, b] = spanOf(E, loop ? loop.from : n.a), [c, d] = spanOf(E, loop ? loop.to : n.b);
  return loop ? [a < c ? a : c, b > d ? b : d] : n.o === '+' ? [a + c, b + d] : [a - d, b - c];
}

/** The comparison n of a vector with an integer, by std_logic_arith, std_logic_unsigned or std_logic_signed, as XST builds it (#11156,
 *  #11152): the integer cut to the vector's width, one bit more beside an unsigned (`n.cut`); of an unsigned, both as signed if
 *  the integer's subtype has a negative value (a constant, and a loop's variable in each turn: if it is one). What fits stays as it is. A vector whose length is
 *  known only at run time is compared by value. */
export function cutInteger(E, n, loc) {
  const [i, v] = n.a.t.kind === 'int' ? ['a', 'b'] : ['b', 'a'], int = n[i], vec = n[v];
  if (int.t.kind !== 'int' || vec.t.kind !== 'logic' || vec.t.moving || hasLength(vec)) return;
  const own = vec.t.s, w = n.cut = own ? vec.t.w : vec.t.w + 1, known = int.k === 'c' && !int.val.x;
  const [lo, hi] = spanOf(E, int);
  const s = own || lo < 0n, top = 1n << BigInt(s ? w - 1 : w), fits = lo >= (s ? -top : 0n) && hi < top;
  if (!own && lo < 0n && hi >= top && eachTurn(E, int)) {   // (a loop's with values of both: by the value of each turn, both one bit wider)
    const as = signed => fold({ k: 'conv', a: fold({ k: 'conv', a: int, ext: true, t: vecT(w, signed) }), ext: signed, t: vecT(w + 1, true) });
    n[i] = fold({ k: 'cond', c: { k: 'bin', o: '>=', a: int, b: cint(0), t: BOOL }, a: as(false), b: as(true), t: vecT(w + 1, true) });
    n[v] = fold({ k: 'conv', a: vec, ext: false, t: vecT(w + 1, true) });
    return;
  }
  if (s && !own) n[v] = fold({ k: 'conv', a: vec, ext: false, t: vecT(w, true) });
  if (!known) { if (!fits) n[i] = fold({ k: 'conv', a: int, ext: true, t: vecT(w, s) }); return; }
  const taken = s ? BigInt.asIntN(w, lo) : BigInt.asUintN(w, lo), limit = 1n << BigInt(w - 1);
  const quiet = ofGenerate(int);
  if (!fits) n[i] = { k: 'c', val: V.fromInt(Number(taken)), t: int.t };
  if (quiet || (lo >= (own ? -limit : 0n) && lo < limit)) return;
  const said = `${own ? 'a signed' : 'an unsigned'} vector of ${vec.t.w} bit${vec.t.w === 1 ? '' : 's'}`;
  const text = fits ? `integer ${lo} compared with ${said}, which has no such value` : `integer ${lo} compared with ${said}: it does not fit, and is taken as ${taken}`;
  const at = loc?.line ? loc : E.at || loc, file = at?.file || E.file;   // (once a line, whatever the instances)
  if (!E.ctx.design.diags.some(d => d.message === text && d.line === (at?.line || 1) && d.file === file)) diag(E, text, at, 'warning');
}

const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });

/** The length of a VHDL vector, an integer node: of a slice of run-time bounds (#4358), left - right + 1 (downto) or
 *  right - left + 1 (to), 0 if null; of what is made of one, its `len`. */
export function lengthOf(n) {
  if (n.len) return n.len;
  if (!n.dyn) return cint(n.t.w);
  const [hi, lo] = n.dir === 'downto' ? [n.left, n.right] : [n.right, n.left];
  const int = x => ({ k: 'conv', a: x, ext: !!x.t.s, t: INT });
  const w = { k: 'bin', o: '+', a: { k: 'bin', o: '-', a: int(hi), b: int(lo), t: INT }, b: cint(1), t: INT };
  return { k: 'cond', c: { k: 'bin', o: '>', a: w, b: cint(0), t: BOOL }, a: w, b: cint(0), t: INT, vh: true };
}

/** Whether a or b is a std_logic_vector (or bit_vector) whose length is known at run time only, both of a length that
 *  lengthOf gives (a function's result for a slice of run-time bounds, and a conversion of it, have none). */
export function oneMoving(a, b) {
  const unknown = n => !hasLength(n) && (!!n.t.moving || (n.k === 'conv' && unknown(n.a)));
  return (hasLength(a) || hasLength(b)) && !unknown(a) && !unknown(b) && !!(a.t.mark || b.t.mark);
}

/** std_logic_1164's = or /= (the node n) of vectors of which one's length is known at run time only: equal when their
 *  lengths are too (#9956). */
export function equalLengths(n) {
  const len = { k: 'bin', o: n.o, a: lengthOf(n.a), b: lengthOf(n.b), t: BOOL, vh: true };
  return { k: 'bin', o: n.o === '==' ? '&' : '|', a: len, b: n, t: BOOL, sc: true };
}

// ---- what is made of a slice whose length is known at run time only (`c(k downto 0)`, #9963). A node has one width: the
// greatest length its value can have; its own is `len`, and the bits past it are zeros, or copies of its sign when
// signed: what reads the value (a comparison, resize, a quotient) reads it so whatever its length

/** Whether n is such a slice (dyn), or a value made of one with its length (len). */
export const hasLength = n => !!(n.dyn || n.len);

const plus = (a, b) => fold({ k: 'bin', o: '+', a, b, t: INT });
const longer = (a, b) => fold({ k: 'cond', c: { k: 'bin', o: '>', a, b, t: BOOL }, a, b, t: INT, vh: true });

/** The value n, read as the type t, of the length `len`: cut to it; of the type mark of the types `marks`. */
export function ofLength(n, len, t, ...marks) {
  const u = vecT(t.w), w = t.w, bin = (o, a, b) => ({ k: 'bin', o, a, b, t: a.t });
  const own = { ...vecT(w, t.s), ...markOf(...marks.map(m => ({ ...m, moving: false }))), made: true, moving: true };
  const a = { k: 'conv', a: n, ext: !!n.t.s, t: vecT(w, t.s) };
  if (t.s) { const by = { k: 'bin', o: '-', a: cint(w), b: len, t: INT }; return { ...bin('>>>', bin('<<', a, by), by), t: own, len }; }
  const ones = { k: 'c', val: V.mk(w, V.mask(w), 0n), t: u };
  return { k: 'bin', o: '&', a, b: { k: 'un', o: '~', a: bin('<<', ones, len), t: u }, t: own, len };
}

/** n, a vector with a run-time length, as the vector type t (signed, unsigned, std_logic_vector…). */
export const castSlice = (n, t) => ofLength(n, lengthOf(n), t, t);

// the parts, some of a run-time length, each as far left as the ones after it are long
function movingConcat(parts, w) {
  let at = cint(0), all = null;
  for (const p of [...parts].reverse()) {
    const v = p.t.s && hasLength(p) ? castSlice(p, vecT(p.t.w)) : p, x = fold({ k: 'conv', a: v, ext: false, t: vecT(w) });
    const put = all ? { k: 'bin', o: '<<', a: x, b: at, t: x.t } : x;
    all = all ? { k: 'bin', o: '|', a: put, b: all, t: x.t } : put;
    at = plus(at, lengthOf(p));
  }
  return all;
}

// ---- a function that returns such a value (#10547): its result has the greatest width of those it returns, and a second
// function, the same body returning each one's length, gives the call its `len`

// the statements s with every return's value made f(value), its messages left to the function itself
function withReturns(s, f) {
  if (Array.isArray(s)) return s.map(x => withReturns(x, f));
  if (s.k === 'ret') return { ...s, value: f(s.value) };
  if (s.k === 'report' || s.k === 'assert') return { k: 'null', loc: s.loc };
  const n = { ...s };
  for (const key in s) if (key !== 't' && key !== 'fn' && key !== 'loc' && key !== 'sig' && s[key] && typeof s[key] === 'object' && containsKind(s[key], ['ret', 'report', 'assert'])) n[key] = withReturns(s[key], f);
  return n;
}

// whether n is made of a parameter whose actual has a run-time length, which the function does not know (but a slice of it)
function ofMoving(n) {
  let found = false;
  walk(n, x => {
    if (x.dyn) { found ||= ofMoving([x.left, x.right]); return false; }
    if (x.k === 'loc' && x.t.moving && !x.len) found = true;
    return !found;
  });
  return found;
}

/** The values that the statements s of a function may return: those of a branch that a constant condition never takes, and those after a statement
 *  that always returns, left out (`if v'length = 4 then return v; end if; return "00" & v;`, #10517); with `all`, them too. */
export function returnsOf(s, all = false) {
  const out = [];
  const ends = x => {   // (whether x always returns)
    if (!x) return false;
    if (all) { walk(x, y => { if (y.k === 'ret' && y.value?.t) out.push(y.value); }); return false; }
    if (x.k === 'ret') { if (x.value?.t) out.push(x.value); return true; }
    if (x.k === 'blk') return x.stmts.some(ends);
    if (x.k === 'if') {
      if (x.c.k === 'c') return ends(V.isTrue(x.c.val) ? x.then : x.else);
      const a = ends(x.then), b = ends(x.else);
      return a && b;
    }
    walk(x, y => { if (y.k === 'ret' && y.value?.t) out.push(y.value); });
    return false;
  };
  ends(s);
  return out;
}

// the bounds of a result of the length w, of the returned values rets: those that all of them, or those of that length, start or end with
function boundsAt(rets, w) {
  const t = rets[0]?.t ?? {}, all = f => t.left !== undefined && rets.every(x => x.t.left !== undefined && f(x.t));
  if (all(x => !x.desc && x.left === t.left)) return { left: t.left, right: t.left + w - 1, desc: false };
  if (all(x => x.desc && x.right === t.right)) return { left: t.right + w - 1, right: t.right, desc: true };
  return rets.length && rets.some(x => x.t.w !== w) ? boundsAt(rets.filter(x => x.t.w === w), w) : {};
}

// the few values that the length len can have, a function's result's or made of one's (a sum's, a concatenation's…); null: not known, or many
function fewOf(len, depth = 0) {
  if (len.lengths || len.k === 'c') return len.lengths ?? [V.toNum(len.val)];
  const [a, b] = depth < 20 && (len.k === 'cond' || (len.k === 'bin' && len.o === '+')) ? [len.a, len.b].map(x => fewOf(x, depth + 1)) : [];
  const all = a && b && [...new Set(len.k === 'cond' ? [...a, ...b] : a.flatMap(x => b.map(y => x + y)))];
  return all && all.length <= 64 ? all : null;
}

// the arguments of fn's length function: a vector that it never reads, a constant, so that a signal there does not hide the length
function forLength(fn, args) {
  const read = new Set();
  walk(fn.lengthFn.body, x => { if (x.k === 'loc') read.add(x.i); });
  return args.map((a, k) => (!fn.lengths || a.k === 'c' || a.t.kind !== 'logic' || read.has(fn.params[k].i) ? a : { k: 'c', val: V.mk(a.t.w, 0n, 0n), t: a.t }));
}

/** The call of fn: its result of its own length, where that is known (#10517), or with it (#10547). */
export function resultOf(fn, args) {
  const len = fn.lengthFn && fold({ k: 'call', fn: fn.lengthFn, args: forLength(fn, args), t: INT }), t = resultType(fn, args);
  if (len && fn.lengths) len.lengths = fn.lengths;   // (the few it can be: fewOf)
  const n = fold({ k: 'call', fn, args, t, ...(len && { len }) });
  return fn.lengths && len?.k === 'c' ? exactly(n, V.toNum(len.val), boundsAt(fn.returned, V.toNum(len.val))) : n;
}
const exactly = ({ len: _l, ...n }, w, bounds) => fold({ k: 'conv', a: n, ext: false, t: { ...vecT(w, n.t.s), ...bounds, ...markOf({ ...n.t, moving: false }) } });

/** What f makes of n, whose length is one of a few (a function's result, #10517): of each of them. */
export function perLength(n, f, o, loc) {
  const few = n.len && fewOf(n.len);
  if (!few) return noLength(o, loc);
  const t = vecT(n.t.w, n.t.s), each = few.filter(w => w <= n.t.w).map(w => ({ w, v: fold({ k: 'conv', a: f(exactly(n, w)), ext: !!t.s, t }) }));
  return ofLength(each.slice(1).reduce((e, x) => fold({ k: 'cond', c: { k: 'bin', o: '==', a: n.len, b: cint(x.w), t: BOOL }, a: x.v, b: e, t, vh: true }), each[0].v), n.len, t, n.t);
}

/** The type of the result of the VHDL function fn, bound, whose returned values `rets` have a run-time length, one at
 *  least, of its declared type `t`; fn.lengthFn, the function of the same arguments that gives its length. None for one
 *  whose second run would change something, or that returns what it was given of a run-time length: compared by its value. */
export function movingResult(fn, rets, t) {
  fn.retT = { ...vecT(Math.max(...rets.map(x => x.t.w)), !!t.s), ...markOf({ ...t, moving: false }), moving: true };
  let again = fn.outer == null && !collectRW(fn.body).writes.size && !containsKind(fn.body, ['sys', 'textio', 'svc', 'delay', 'wait', 'event']);
  walk(fn.body, x => {
    if ((x.k === 'call' || x.k === 'task') && x.fn?.impure) again = false;
    if (x.k === 'ret' && !hasLength(x.value) && t.s && x.value.t.w < fn.retT.w) x.value = { ...fold({ k: 'conv', a: x.value, ext: true, t: vecT(fn.retT.w, true) }), len: cint(x.value.t.w) };
    // (a signed slice: its bits, then its sign copied past its length)
    if (x.k === 'ret' && x.value.dyn && x.value.t.s) { const v = x.value; x.value = castSlice({ ...v, t: { ...v.t, s: false } }, vecT(v.t.w, true)); }
  });
  if (!again || rets.some(ofMoving)) return;
  const few = rets.map(x => fewOf(lengthOf(x)));
  if (few.every(Boolean)) Object.assign(fn, { lengths: [...new Set(few.flat())], returned: rets });
  const { _rw, _part, _low, ...same } = fn;
  fn.lengthFn = { ...same, name: `${fn.name}_length`, body: withReturns(fn.body, lengthOf), retT: INT, retType: INT, lengthOf: fn };
}

/** The refusal of the operator or function `o` of such a value. */
export function noLength(o, loc) {
  throw new ElabError(`'${o}' of a slice whose length is known at run time only is not supported (give the slice bounds a constant apart)`, loc);
}

/** The node n of the operator o of one operand, or of two, one of them at least with a run-time length, with its own: the
 *  longer's of a sum, both together of a product, the dividend's of a quotient, the divisor's of a remainder; a bitwise
 *  operator's operands have the same, a known one's where one is. */
export function withLength(o, n, loc) {
  const x = n.k === 'conv' ? n.a : n, { a, b } = x;
  if (n.t.kind !== 'logic' || !a || !(hasLength(a) || (b && hasLength(b)))) return n;
  const made = (len, w = n.t.w) => ofLength(n, len, { ...n.t, w }, ...(n.t.s ? [] : [a.t, ...(b ? [b.t] : [])]));
  if (!b) return made(lengthOf(a));
  if (o === 'rol' || o === 'ror' || (o === '>>>' && x.fill)) return perLength(a, y => ({ ...x, a: y, t: y.t }), o === '>>>' ? 'sra' : o, loc);
  if (['<<', '>>', '<<<', '>>>'].includes(o)) return hasLength(a) ? ofLength(n, lengthOf(a), n.t, ...(n.t.s ? [] : [a.t])) : n;
  // (an integer beside a vector, ofInt, has the vector's length)
  const [la, lb] = [a.ofInt ? b : a, b.ofInt ? a : b].map(lengthOf);
  switch (o) {
    case '+': case '-': return made(longer(la, lb));
    case '*': return made(plus(la, lb));
    case '/': return hasLength(a) || a.ofInt ? made(la) : n;
    case 'mod': case 'rem': return hasLength(b) || b.ofInt ? made(lb) : n;
    default: {
      if ((hasLength(a) || a.t.scalar) && (hasLength(b) || b.t.scalar)) return made(a.t.scalar ? lb : la);
      const t = vecT((hasLength(a) ? b : a).t.w, n.t.s);
      return fold({ k: 'conv', a: n, ext: !!t.s, t: { ...t, ...(!t.s && markOf({ ...a.t, moving: false }, { ...b.t, moving: false })) } });
    }
  }
}

// ---------------------------------------------------------------- conversions between arrays (#11320, IEEE 1076-1993 7.3.5)
// whether two types are one type to a conversion's elements: bits, integers, one enumeration, one record, arrays of them
const sameType = (a, b) => a.kind === b.kind && a.w === b.w && !!a.s === !!b.s && a.names === b.names && (a.base ?? a.fields) === (b.base ?? b.fields) &&
  (a.kind !== 'array' || !!a.fields || (a.len === b.len && sameType(a.elem, b.elem)));
const isBits = t => t.kind === 'logic' && !!t.scalar;

/** VHDL's T(n), T (named `name`) an array type of the design: n's elements left to right, within T's bounds or, T with none, n's own.
 *  n is an array of the same elements, or a vector where they are bits. */
export function toArray(n, T, name, loc) {
  const vector = n.t.kind === 'logic' && !n.t.scalar, of = n.t;
  if (vector ? !isBits(T.elem) : of.kind !== 'array' || of.fields || !sameType(of.elem, T.elem)) throw new ElabError(`a conversion to '${name}' of a value that is no array of the same elements`, loc);
  if (hasLength(n) || of.moving) throw new ElabError(`a conversion to '${name}' of a slice of run-time bounds is not supported`, loc);
  const len = vector ? of.w : of.len, { left, right, desc } = of;
  if (!T.unconstrained && T.len !== len) throw new ElabError(`a conversion to '${name}', of ${T.len} elements, of an array of ${len}`, loc);
  const t = T.unconstrained ? { ...T, unconstrained: false, left, right, desc: !!desc, lo: Math.min(left, right), len } : T;
  return fold({ k: vector ? 'bitsarr' : 'turn', a: n, t, loc });
}

/** VHDL's T(n), T (named `name`) a record type of the design (#11852): n as it is, a record of that type, or of a subtype of it; no other is
 *  closely related (IEEE 1076-1993, 7.3.5). */
export function toRecord(n, T, name, loc) {
  if ((n.t.base ?? n.t.fields) !== (T.base ?? T.fields)) throw new ElabError(`a conversion to '${name}' of a value that is no record of that type`, loc);
  return n;
}

/** The vector of the bits of n, an array of the design's, for std_logic_vector(n), unsigned(n)…; n itself if it is none. */
export function fromArray(n, name, loc) {
  if (n.t.kind !== 'array') return n;
  if (n.t.fields || !isBits(n.t.elem)) throw new ElabError(`a conversion to '${name}' of a value that is no array of the same elements`, loc);
  return fold({ k: 'arrbits', a: n, t: vecT(n.t.len), loc });
}

/** VHDL's < <= > >= of two arrays (#11321, IEEE 1076-1993 7.2.2): of one discrete type, or an error. */
export function orderedArrays(o, a, b, loc) {
  const [x, y] = [a.t, b.t], discrete = t => isBits(t) || ['int', 'integer', 'enum', 'bool'].includes(t.kind);
  if (![x, y].every(t => t.kind === 'array' && !t.fields && discrete(t.elem)) || !sameType(x.elem, y.elem)) throw new ElabError(`operator '${o}' is not defined for these arrays: their elements are not of one discrete type`, loc);
  return { k: 'bin', o, a, b, t: BOOL, order: true };
}
