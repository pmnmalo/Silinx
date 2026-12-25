// A VHDL subprogram given a slice whose length is known at run time only (`f(c(k downto 0))`, #10694): the parameter's length
// and its right bound are arguments of their own, after the declared ones, which its 'length, its bounds, its indexes and
// lengthOf read. Its value is kept from bit 0, as such a slice's is: v(i) is its bit i - right, or right - i ascending.
// Where the body needs the length as a constant (a variable of v'range, an alias), or calls itself with a part of what it
// was given, it is bound once for each length the slice can have, and the call takes the one of its length.
import * as V from './values.js';
import { BIT, BOOL, ElabError, INT, fold, locNode, probeCtx, vecT, walk } from './elaborate.js';
import { evalE, locFrame } from './interp.js';
import { castSlice, hasLength, lengthOf, ofLength } from './elab-sign.js';
import { sliceNode } from './elab-expr.js';

const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });
const op = (o, a, b, t = INT) => fold({ k: 'bin', o, a, b, t });
const int = x => fold({ k: 'conv', a: x, ext: !!x.t.s, t: INT });
const isSlice = n => n.k === 'dslice' && !!n.dyn;

// the bounds of the vector n of a run-time length: { right, desc }; a value made of slices: from 0, descending
const boundsOf = n => n.own ?? (isSlice(n) ? { right: int(n.right), desc: n.dir === 'downto' } : { right: cint(0), desc: true });

// ---- the parameter

/** What the call's actual `a`, of a run-time length, gives its parameter: null for any other actual. */
function ownLength(a) {
  if (!a || !hasLength(a) || a.t.kind !== 'logic') return null;
  const { right, desc } = boundsOf(a), b = isSlice(a) ? a.base.t : a.t;
  // (the values its right bound can have: its prefix's indexes, and one past them, a null slice's)
  const lim = a.own ? null : [Math.min(b.left, b.right) - 1, Math.max(b.left, b.right) + 1];
  return { len: lengthOf(a), right, desc, lim: right.k === 'c' ? null : lim ?? right.lim ?? [-1, b.w] };
}

/** The part of a binding's key that the actual's own length and bounds are. */
export const ownKey = a => { const o = ownLength(a); return o ? `l${o.desc ? 'd' : 'a'}${o.right.k === 'c' ? V.toNum(o.right.val) : `[${o.lim}]`}` : ''; };

/** The slots of the parameter's length and right bound (the arguments `extra` after the declared ones), as its entry's `own`. */
export function ownSlots(fn, fb, a, name, extra) {
  const o = ownLength(a);
  if (!o) return null;
  const slot = (what, lim) => {
    const i = fb.alloc(INT, V.fromInt(0), `${name}'${what}`);
    extra.push({ i, t: INT, dir: 'in', name: `${name}'${what}` });
    return { i, t: INT, lvl: fb.level, lim };
  };
  return { fn, len: slot('length', [0, a.t.w]), right: o.right.k === 'c' ? o.right : slot('right', o.lim), desc: o.desc };
}

/** The node of such a parameter: with its length and its bounds. */
export function withOwn(E, n, own, name) {
  if (n.up != null) own.fn.fixed = true;   // (read by a function in the function: the synthesis passes it no variable)
  const at = x => (x.k ? x : { ...locNode(E, x, name), lim: x.lim });
  return { ...n, len: at(own.len), own: { right: at(own.right), desc: own.desc } };
}

// the arguments of a call of fn, with those `extra` ones after the declared ones
function withLengths(fn, args) {
  const extra = [];
  const own = args.map((a, k) => {
    const o = fn.params[k]?.own && ownLength(a);
    if (!o) return a;
    extra.push(o.len, ...(o.right.k === 'c' ? [] : [o.right]));
    // (a signed slice: its bits, then its sign copied past its length)
    return isSlice(a) && a.t.s ? castSlice({ ...a, t: { ...a.t, s: false } }, vecT(a.t.w, true)) : a;
  });
  return extra.length ? [...own, ...extra] : args;
}

// ---- its attributes, its indexes and its slices

const leftOf = (n, { right, desc }) => (isSlice(n) && !n.own ? int(n.left) : op(desc ? '-' : '+', op(desc ? '+' : '-', right, lengthOf(n)), cint(1)));

/** The attribute `at` of n, a vector of a run-time length: null for any other. */
export function ownAttr(n, at) {
  if (!n || !hasLength(n) || !(n.own || isSlice(n))) return null;
  if (at === 'length') return lengthOf(n);
  const b = boundsOf(n);
  switch (at) {
    case 'right': return b.right;
    case 'left': return leftOf(n, b);
    case 'high': return b.desc ? leftOf(n, b) : b.right;
    case 'low': return b.desc ? b.right : leftOf(n, b);
    case 'ascending': return { k: 'c', val: V.fromBool(!b.desc), t: BOOL };
    default: return null;
  }
}

/** The range of n for a loop, turned (reverse) or not: { from, to, down }; null for a vector of a known one. */
export function ownRange(n, reverse) {
  if (!n.own) return null;
  const l = ownAttr(n, 'left'), r = ownAttr(n, 'right');
  return reverse ? { from: r, to: l, down: !n.own.desc } : { from: l, to: r, down: n.own.desc };
}

// n without its own bounds, its bits from 0, and the place of its index i among them
const plain = ({ own, len, ...n }) => n;
const place = ({ own }, i) => op('-', ...(own.desc ? [int(i), own.right] : [own.right, int(i)]));

/** v(i), v such a parameter (own: the index and the bounds an error names). */
export const ownIndex = (base, index) => ({ k: 'bit', base: plain(base), index: place(base, index), t: BIT, chk: true,
  own: { index, left: ownAttr(base, 'left'), right: ownAttr(base, 'right'), desc: base.own.desc } });

/** v(left downto right), or to, of such a parameter. */
export function ownSlice(E, base, left, right, loc, dir) {
  const [h, l] = (base.own.desc ? [left, right] : [right, left]).map(x => ({ op: 'bound', node: place(base, x) }));
  // (against its direction: null, as any slice)
  const n = sliceNode(E, plain(base), ...(dir === 'downto' === base.own.desc ? [h, l] : [l, h]), loc, 'downto');
  if (hasLength(n)) return { ...n, own: { right: int(right), desc: dir === 'downto' } };
  if (left.k !== 'c' || right.k !== 'c') return n;
  return { ...n, t: { ...n.t, left: V.toNum(left.val), right: V.toNum(right.val), desc: dir === 'downto' } };
}

// ---- a loop over it

const MAX_PROBES = 4096;

/** The least and the greatest value of a loop's bounds that depend on such parameters' lengths and bounds alone, [lo, hi]
 *  (the synthesis's loop goes over them all, its body where the bounds have it); null for others. */
export function loopSpan(E, from, to, down) {
  const locs = new Map(), at = [];
  let known = true;
  for (const b of [from, to]) walk(b, x => {
    if (x.k === 'sig' || (x.k === 'loc' && !x.lim) || x.k === 'call') known = false;
    else if (x.k === 'loc') locs.set(`${x.up ?? ''}.${x.i}`, x);
    return known;
  });
  const vs = [...locs.values()];
  if (!known || !vs.length || vs.reduce((n, x) => n * (x.lim[1] - x.lim[0] + 1), 1) > MAX_PROBES) return null;
  const ctx = probeCtx(E);
  let span = null;
  const probe = k => {
    if (k < vs.length) { for (let v = vs[k].lim[0]; v <= vs[k].lim[1]; v++) { at[k] = v; probe(k + 1); } return; }
    vs.forEach((x, i) => { locFrame(x, ctx)[x.i] = V.fromInt(at[i]); });
    const a = V.toNum(evalE(from, ctx)), b = V.toNum(evalE(to, ctx));
    if (down ? a < b : a > b) return;
    span = span ? [Math.min(span[0], a, b), Math.max(span[1], a, b)] : [Math.min(a, b), Math.max(a, b)];
  };
  try { probe(0); } catch { return null; }
  return span ?? [0, -1];
}

/** Such a loop s for the synthesis: over its whole span, its body where its variable is within its bounds; any other, itself. */
export function overSpan(s) {
  if (!s.span || (s.from.k === 'c' && s.to.k === 'c')) return s;
  const i = { k: 'loc', i: s.var, t: INT }, is = (o, b) => ({ k: 'bin', o, a: i, b, t: BOOL });
  const [least, most] = s.down ? [s.to, s.from] : [s.from, s.to], [from, to] = (s.down ? [s.span[1], s.span[0]] : s.span).map(cint);
  const body = { k: 'if', c: { k: 'bin', o: '&', a: is('>=', least), b: is('<=', most), t: BOOL }, then: s.body, else: null, loc: s.loc };
  return { ...s, from, to, body };
}

// ---- bound once for each length

const MAX_LENGTHS = 128;

/** The subprogram bound for `args` (open(k): whether its parameter k takes its actual's length): bind(args) for one that knows its lengths at run time; its `lengths` ([{ is, fn, args }],
 *  the longest first, `is` the condition of the others') where its body needs them constant. */
export function bindLengths(E, args, bind, open, diags) {
  const k = args.findIndex((a, i) => ownLength(a) && open(i));
  if (k < 0) return { fn: bind(args), args };
  const n0 = diags.length;
  let fn = null, error = null;   // (fn.fixed: its body needs them constant, as found at its first call)
  try { fn = bind(args); } catch (e) { if (!(e instanceof ElabError) || e.callNesting) throw e; error = e; }
  if (fn && !fn.recursive && !fn.fixed && !diags.slice(n0).some(d => d.severity === 'error')) return { fn, args: withLengths(fn, args) };
  const first = diags.splice(n0), w = args[k].t.w;
  if (fn) fn.fixed = true;
  const again = () => { diags.push(...first); if (error) throw error; return { fn, args: withLengths(fn, args) }; };
  if (w > MAX_LENGTHS) return again();
  const all = [];
  for (let len = w; len >= 0; len--) {
    const n1 = diags.length, a = args.map((x, i) => (i === k ? ofKnown(x, len) : x));
    let one = null;
    try { one = bindLengths(E, a, bind, open, diags); } catch (e) { if (!(e instanceof ElabError) || e.callNesting) throw e; }
    const good = one && !(len < w && one.fn?.recursive) && !diags.slice(n1).some(d => d.severity === 'error');
    // (a length its body cannot have, v(v'length - 2) of 1 bit, or with which it calls itself without end: the longest's; its messages are the longest's alone)
    if (!good || len < w) diags.length = n1;
    if (!good && len === w) return again();
    if (good) all.push({ is: op('==', lengthOf(args[k]), cint(len), BOOL), ...one });
  }
  return { lengths: all };
}

// the actual a with the length len: a vector of it, with a's bounds where one of them is known
function ofKnown(a, len) {
  const b = boundsOf(a), l = leftOf(a, b), t = vecT(len, a.t.s), known = x => (x.k === 'c' ? V.toNum(x.val) : null);
  const right = known(b.right) ?? (known(l) === null ? 0 : known(l) + (b.desc ? 1 - len : len - 1));
  const n = fold({ k: 'conv', a: isSlice(a) && a.t.s ? { ...a, t: { ...a.t, s: false } } : a, ext: false, t });
  return { ...n, t: { ...t, right, left: b.desc ? right + len - 1 : right - len + 1, desc: b.desc } };
}

/** The value of a call bound so: call(one) for each length, the one of its actual's. */
export function chooseLength({ lengths }, call) {
  const each = lengths.map(x => ({ is: x.is, n: x.lengths ? chooseLength(x, call) : call(x) }));
  const pick = (of, t) => each.slice(1).reduce((e, x) => fold({ k: 'cond', c: x.is, a: of(x.n), b: e, t, vh: true }), of(each[0].n));
  const t = each[0].n.t;
  if (each.some(x => x.n.t.kind !== 'logic') || each.every(x => x.n.t.w === t.w && !hasLength(x.n))) return pick(n => n, t);
  const wide = vecT(Math.max(...each.map(x => x.n.t.w)), t.s);
  return ofLength(pick(n => fold({ k: 'conv', a: n, ext: !!t.s, t: wide }), wide), pick(lengthOf, INT), wide, ...(t.s ? [] : each.map(x => x.n.t)));
}

/** A procedure's call bound so: call(one), a statement, for each length. */
export const chooseCall = ({ lengths }, call, loc) => lengths.slice(1).reduce((s, x) => ({ k: 'if', c: x.is, then: x.lengths ? chooseCall(x, call, loc) : call(x), else: s, loc }),
  lengths[0].lengths ? chooseCall(lengths[0], call, loc) : call(lengths[0]));
