// A VHDL subprogram given a slice whose length is known at run time only (`f(c(k downto 0))`, #10694): the parameter's length
// and its right bound are arguments of their own, after the declared ones, which its 'length, its bounds, its indexes and
// lengthOf read. Its value is kept from bit 0, as such a slice's is: v(i) is its bit i - right, or right - i ascending.
// Where the body needs the length as a constant (a variable of v'range, an alias), or calls itself with a part of what it
// was given, it is bound once for each length the slice can have, and the call takes the one of its length.
import * as V from './values.js';
import { BIT, BOOL, ElabError, INT, diag, fold, locNode, probeCtx, vecT, walk } from './elaborate.js';
import { evalE, locFrame } from './interp.js';
import { castSlice, hasLength, lengthOf, ofLength } from './elab-sign.js';
import { sliceNode } from './elab-expr.js';

const cint = v => ({ k: 'c', val: V.fromInt(v), t: INT });
const op = (o, a, b, t = INT) => fold({ k: 'bin', o, a, b, t });
const int = x => fold({ k: 'conv', a: x, ext: !!x.t.s, t: INT });
export const isSlice = n => n.k === 'dslice' && !!n.dyn;

// the bounds of the vector n of a run-time length: { right, desc }; a value made of slices: from 0, descending
/** The right bound and the direction of n, a vector of a run-time length. */
export const boundsOf = n => n.own ?? (isSlice(n) ? { right: int(n.right), desc: n.dir === 'downto' } : { right: cint(0), desc: true });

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

// The check that the bounds left and right (dir null: an index) of a part of the vector `of`, of a run-time length, are in that vector's own
// ({ l, r, desc }); outer: that of the part `of` is of itself. The interpreter's, as its part is read or written (#11434, #11435)
const within = (of, left, right, dir) => ({ left, right, dir, l: ownAttr(of, 'left'), r: ownAttr(of, 'right'), desc: boundsOf(of).desc, name: of.name, ...(of.inRange && { outer: of.inRange }) });

/** The slice (dir) or the index (left alone) of a slice of run-time bounds, which keeps its prefix's indexes: make(prefix) is that of the
 *  prefix, `g(h downto l)(5 downto 3)` g(5 downto 3), checked against the slice's bounds (#11434). null for any other base. */
export function ofPrefix(base, make, left, right = left, dir = null) {
  if (!isSlice(base) || base.own) return null;
  // (and the slice's own bounds in its vector's: it is not made)
  const { t, inRange: outer } = base.base, of = { left: base.left, right: base.right, dir: base.dir, l: cint(t.left ?? t.w - 1), r: cint(t.right ?? 0), desc: t.desc !== false, ...(outer && { outer }) };
  return { ...make(base.base), inRange: within({ ...base, inRange: base.inRange ?? of }, left, right, dir) };
}

/** v(i), v such a parameter (own: the index and the bounds an error names). */
export const ownIndex = (base, index) => ({ k: 'bit', base: plain(base), index: place(base, index), t: BIT, chk: true,
  own: { index, left: ownAttr(base, 'left'), right: ownAttr(base, 'right'), desc: base.own.desc } });

/** v(left downto right), or to, of such a parameter; written(): the two bounds as the source has them. */
export function ownSlice(E, base, left, right, loc, dir, written) {
  const [h, l] = (base.own.desc ? [left, right] : [right, left]).map(x => ({ op: 'bound', node: place(base, x) }));
  // (against its direction: null, as any slice)
  const cs = [left, right].map(x => (x.k === 'c' ? V.toNum(x.val) : null)), isNull = !cs.includes(null) && (dir === 'downto' ? cs[0] < cs[1] : cs[0] > cs[1]);
  const n = { ...sliceNode(E, plain(base), ...(dir === 'downto' === base.own.desc ? [h, l] : [l, h]), loc, 'downto'), inRange: within(base, left, right, dir) };
  // (against its direction and not null: an error where it is reached, #11339; checkWithin's where its bounds are known when it runs)
  if (dir === 'downto' !== base.own.desc && !isNull && (cs.includes(null) || cs[0] !== cs[1])) {
    const [a, b] = cs.includes(null) ? written() : cs, against = `slice ${a} ${dir} ${b} of '${base.name ?? 'the value'}' against its direction (${base.own.desc ? 'downto' : 'to'})`;
    if (cs.includes(null)) return { ...n, ...(n.k === 'dslice' && { against }), ...(hasLength(n) && { own: { right: int(right), desc: dir === 'downto' } }) };
    return { k: 'slice', base: plain(base), lo: 0, against, inRange: n.inRange, t: { ...vecT(Math.abs(cs[0] - cs[1]) + 1, base.t.s), left: cs[0], right: cs[1], desc: dir === 'downto', ...(base.t.mark ? { mark: base.t.mark } : {}) } };
  }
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

/** The subprogram bound for `args` (open(k): whether its parameter k takes its actual's length; turns(args):
 *  bound for one with none, bindTurns): bind(args) for one that knows its lengths at run time; its `lengths` ([{ is, fn, args }],
 *  the longest first, `is` the condition of the others') where its body needs them constant. */
export function bindLengths(E, args, bind, open, diags, turns = a => ({ fn: bind(a), args: a })) {
  const k = args.findIndex((a, i) => ownLength(a) && open(i));
  if (k < 0) return turns(args);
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
    try { one = bindLengths(E, a, bind, open, diags, turns); } catch (e) { if (!(e instanceof ElabError) || e.callNesting) throw e; }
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

// ---- a function that calls itself (#10695): bound once for each value of its integer arguments, so that each turn has the
// lengths of its own, and ends at the one whose condition returns

const MAX_TURNS = 128;

// the least and the greatest value of the integer n; null when it has no known ones, or more than MAX_TURNS
function rangeOf(E, n) {
  const of = (lo, hi) => (hi >= lo && hi - lo < MAX_TURNS ? [lo, hi] : null);
  if (n.k === 'c') return n.val.x ? null : of(V.toNum(n.val), V.toNum(n.val));
  if (n.k === 'bin' && (n.o === '+' || n.o === '-')) {
    const a = rangeOf(E, n.a), b = rangeOf(E, n.b);
    return a && b && (n.o === '+' ? of(a[0] + b[0], a[1] + b[1]) : of(a[0] - b[1], a[1] - b[0]));
  }
  if (n.k === 'conv' && n.a.t.kind === 'logic' && n.a.t.w < 8) return n.a.t.s ? of(-(2 ** (n.a.t.w - 1)), 2 ** (n.a.t.w - 1) - 1) : of(0, 2 ** n.a.t.w - 1);
  if (n.k === 'conv' && n.a.t.kind === 'int') return rangeOf(E, n.a);
  const loop = n.k === 'loc' && !n.up && E.loops?.find(l => l.fb === E.fb && l.i === n.i);
  if (loop) {
    const a = rangeOf(E, loop.from), b = rangeOf(E, loop.to);
    return a && b && of(Math.min(a[0], b[0]), Math.max(a[1], b[1]));
  }
  return n.t.kind === 'int' && n.t.rlo !== undefined ? of(n.t.rlo, n.t.rhi) : null;
}

/** The function bound for `args`, with bind(args); one that calls itself, or that calls such a one with its own arguments
 *  (fn.turns), with exact(args), its integer arguments constants: its `lengths`, as bindLengths's, of their values. As bind
 *  gives it when their values are not known: with a warning when what it returns has not one length. */
export function bindTurns(E, args, bind, exact, diags, loc) {
  const n0 = diags.length, fn = bind(args), plain = { fn, args };
  if (!fn.recursive && !fn.turns) return plain;
  const ints = args.flatMap((a, k) => (a.t.kind === 'int' ? [k] : [])), moving = ints.filter(k => args[k].k !== 'c');
  if (!fn.differs && args.every(a => a.k === 'c')) return plain;   // (a constant: evaluated)
  const spans = moving.map(k => rangeOf(E, args[k])), all = [];
  const ends = one => one.body && !one.recursive && !one.turns;
  const left = spans.some(x => !x) || !ints.length ? 0 : spans.reduce((n, [lo, hi]) => n * (hi - lo + 1), 1);
  const first = left && left <= MAX_TURNS ? diags.splice(n0) : [];
  const each = (k, as, is) => {
    if (k < moving.length) {
      for (let v = spans[k][0]; v <= spans[k][1]; v++) {
        const it = op('==', int(args[moving[k]]), cint(v), BOOL);
        each(k + 1, as.map((a, i) => (i === moving[k] ? { ...cint(v), t: a.t } : a)), is ? op('&', is, it, BOOL) : it);
      }
      return;
    }
    const n1 = diags.length;
    let one = null;
    try { one = exact(as); } catch (e) { if (!(e instanceof ElabError)) throw e; }
    if (one && ends(one) && !diags.slice(n1).some(d => d.severity === 'error')) all.push({ is, fn: one, args: as });
    else diags.length = n1;
  };
  if (left && left <= MAX_TURNS) each(0, args, null);
  if (all.length) return moving.length ? { lengths: all } : all[0];
  diags.push(...first);
  if (E.boundFn) { if (fn.body) E.boundFn.turns = true; }
  else if (fn.differs) diag(E, `'${fn.name}' calls itself a number of times that is not known: the length of what it returns, and its value, may be wrong (give its integer argument a range of ${MAX_TURNS} values at most)`, loc, 'warning');
  return plain;
}

// call(x), its call of x.fn told the subprograms `all` bound for the lengths, one of which is the one called (elab-turns.js, #12310; a Set, which no walk of the code goes into)
const fnsOf = lengths => lengths.flatMap(x => (x.lengths ? fnsOf(x.lengths) : [x.fn]));
function oneOf(x, call, all) {
  const n = call(x);
  walk(n, y => { if ((y.k === 'call' || y.k === 'task') && y.fn === x.fn) y.oneOf = all; });
  return n;
}

/** The value of a call bound so: call(one) for each length, the one of its actual's. */
export function chooseLength({ lengths }, call, all = new Set(fnsOf(lengths))) {
  const each = lengths.map(x => ({ is: x.is, n: x.lengths ? chooseLength(x, call, all) : oneOf(x, call, all) }));
  const pick = (of, t) => each.slice(1).reduce((e, x) => fold({ k: 'cond', c: x.is, a: of(x.n), b: e, t, vh: true }), of(each[0].n));
  const t = each[0].n.t;
  if (each.some(x => x.n.t.kind !== 'logic') || each.every(x => x.n.t.w === t.w && !hasLength(x.n))) return pick(n => n, t);
  const wide = vecT(Math.max(...each.map(x => x.n.t.w)), t.s);
  return ofLength(pick(n => fold({ k: 'conv', a: n, ext: !!t.s, t: wide }), wide), pick(lengthOf, INT), wide, ...(t.s ? [] : each.map(x => x.n.t)));
}

/** A procedure's call bound so: call(one), a statement, for each length. */
export function chooseCall({ lengths }, call, loc, all = new Set(fnsOf(lengths))) {
  const [first, ...rest] = lengths.map(x => (x.lengths ? chooseCall(x, call, loc, all) : oneOf(x, call, all)));
  return rest.reduce((s, then, k) => ({ k: 'if', c: lengths[k + 1].is, then, else: s, loc }), first);
}
