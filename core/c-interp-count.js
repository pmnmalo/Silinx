// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A program's loop that only counts, `for (volatile uint32_t i = 0; i < 20000000u; i++) { }`, a delay, passed without
// running each of its turns by the C interpreter (#10589; core/c-interp.js). Each turn adds the same number to one variable,
// does nothing else and takes the same steps; so after n of them the variable and the run's steps are known, and are what the
// turns run would leave.
//
// Only a run whose clock has countPass() (`clock.pass`) passes them: a Zynq PS's program in its engine (core/zynq-ps-engine.js),
// which says how many turns nobody would notice. The C simulation of Silinx HLS has no such clock and runs every turn.
//
// Which loops: a `for` or a `while` with one count (i++, --i, i += 3, i = i - 1, of an integer variable; not of a register, of
// what a pointer or a reference points to, of an element) in its step, its body or its condition, and nothing else in them; its
// condition the variable alone or compared (not ==) with a value made of numbers and of other variables, or none. A
// turn where the count passes the end of its type, or goes from negative to not (a comparison without sign sees a jump
// there), is run, and so are the first turn and the condition that ends the loop.
//
// Isomorphic ES module, no DOM.
import { passWait, waitingLoop } from './c-interp-wait.js';
import { compareType, literalType, wrap } from './c-types.js';

const MOST = 2n ** 40n;   // (the turns passed at once, at most: a Number's steps, exact)
const FLIP = { __proto__: null, '<': '>', '>': '<', '<=': '>=', '>=': '<=', '!=': '!=' };
const ceil = (a, b) => (a + b - 1n) / b;   // (of a >= 0, b > 0)

const number = (e) => (e?.kind === 'num' ? BigInt(e.value) : null);

/** The count an expression is: { name, d (added each time), pre (its value the new one) }, or null. */
function countOf(e) {
  const of = (x, d, pre) => (x?.kind === 'id' && d ? { name: x.name, d, pre } : null);
  switch (e?.kind) {
    case 'postfix': return of(e.e, e.op === '++' ? 1n : -1n, false);
    case 'unary': return e.op === '++' || e.op === '--' ? of(e.e, e.op === '++' ? 1n : -1n, true) : null;
    case 'assign': {
      if (e.op === '+=' || e.op === '-=') { const d = number(e.r); return d === null ? null : of(e.l, e.op === '+=' ? d : -d, true); }
      const r = e.r;
      if (e.op !== '=' || r.kind !== 'binary' || (r.op !== '+' && r.op !== '-') || r.l.kind !== 'id' || r.l.name !== e.l.name) return null;
      const d = number(r.r);
      return d === null ? null : of(e.l, r.op === '+' ? d : -d, true);
    }
    default: return null;
  }
}

/** The names a value is made of, when it is of numbers and variables only (its steps then the same each time), or null. */
function namesOf(e, names = []) {
  switch (e?.kind) {
    case 'num': case 'chr': return names;
    case 'id': names.push(e.name); return names;
    case 'unary': return ['-', '+', '~'].includes(e.op) ? namesOf(e.e, names) : null;
    case 'binary': return ['+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>'].includes(e.op) && namesOf(e.l, names) ? namesOf(e.r, names) : null;
    default: return null;
  }
}

// a body's one statement: null when it has none, undefined when it has more, or another than an expression
function only(s) {
  if (!s || s.kind === 'empty') return null;
  if (s.kind === 'expr') return s.e;
  if (s.kind !== 'block') return undefined;
  let found = null;
  for (const x of s.items) {
    const e = only(x);
    if (e === undefined || (e && found)) return undefined;
    found ??= e;
  }
  return found;
}

/** What a loop that only counts is: { name, d, pre (the condition sees the variable counted already), op, limit, names }, `op`
 *  null when it never ends, '!=' with no limit when its condition is the variable alone; or null, another loop. */
export function countingLoop(s) {
  if (s.kind !== 'for' && s.kind !== 'while') return null;
  const body = only(s.body);
  if (body === undefined) return null;
  const parts = [body, s.kind === 'for' ? s.step : null].filter(Boolean), counts = parts.map(countOf);
  if (counts.length > 1 || counts.includes(null)) return null;
  let count = counts[0] ?? null;
  // (a side of the condition: the variable, or the count itself when it is there)
  const seen = (e) => {
    if (count) return e?.kind === 'id' && e.name === count.name ? { ...count, pre: false } : null;
    return countOf(e);
  };
  const c = s.cond;
  if (!c) return count && { ...count, pre: false, op: null, limit: null, names: [] };
  const alone = seen(c);
  if (alone) return { ...alone, op: '!=', limit: null, names: [] };
  if (c.kind !== 'binary' || !FLIP[c.op]) return null;
  const l = seen(c.l);
  count = l ?? seen(c.r);
  if (!count) return null;
  const limit = l ? c.r : c.l, names = namesOf(limit);
  return names && !names.includes(count.name) ? { ...count, op: l ? c.op : FLIP[c.op], limit, names } : null;
}

/** The turns, from one whose condition sees `x` (`d` more each time), whose condition `x op limit` holds; null: for ever. */
export function turnsWhile(op, x, d, limit) {
  const gap = limit - x, up = d > 0n, by = up ? d : -d;
  switch (op) {
    case null: return null;
    case '<': return gap <= 0n ? 0n : up ? ceil(gap, by) : null;
    case '<=': return gap < 0n ? 0n : up ? gap / by + 1n : null;
    case '>': return gap >= 0n ? 0n : up ? null : ceil(-gap, by);
    case '>=': return gap > 0n ? 0n : up ? null : -gap / by + 1n;
    case '!=': { if (!gap) return 0n; const far = up ? gap : -gap; return far > 0n && far % by === 0n ? far / by : null; }
    default: return 0n;
  }
}

// a variable's cell of its own, a C integer's
const plain = (c) => !!c && c.t && typeof c.v === 'bigint' && !c.arr && !c.ref && !c.fifo && !c.isFile && !c.argv && !c.t.ap && !c.t.fx && !c.t.fl && !c.t.bool;

// what `fn` gives, the run's steps, their limit and its clock as if it were not called
function aside(m, fn) {
  const { steps, clock, maxSteps } = m;
  Object.assign(m, { clock: null, maxSteps: Infinity });
  try { return fn(); } finally { Object.assign(m, { steps, clock, maxSteps }); }
}

/** The `clock.pass` of a run of the interpreter's: of(s), the loop `s` as one that only counts (countingLoop's, looked at once),
 *  as one that waits ({ waits }, core/c-interp-wait.js, when `watch` says what its registers do) or null; turns(m, k, per), the machine `m` in the loop `k` about to test its condition, a turn of it `per` steps: the
 *  turns that may be passed are, the variable and the run's steps as they would leave them. `may(steps, per, most)`: how
 *  many turns, 0 to `most`, nobody would notice. */
export function countPass(may, watch = null) {
  const known = new Map(), seen = { at: -1 };
  return {
    of(s) {
      if (!known.has(s)) known.set(s, countingLoop(s) ?? (watch && waitingLoop(s) ? { waits: true } : null));
      return known.get(s);
    },
    turns(m, k, per) {
      if (k.waits) { passWait(m, seen, per, { may, watch }); return; }
      const cell = m.find(k.name);
      if (!plain(cell) || !k.names.every((n) => plain(m.find(n)))) return;
      const { t, v } = cell, { d } = k, up = d > 0n;
      // (as far as its type's end, or as the sign's change)
      const end = up ? (v < 0n ? -1n : (1n << BigInt(t.s ? t.w - 1 : t.w)) - 1n) : v >= 0n ? 0n : -(1n << BigInt(t.w - 1));
      let most = (up ? end - v : v - end) / (up ? d : -d);
      if (k.op) {
        const limit = k.limit ? aside(m, () => m.eval(k.limit)) : { v: 0n, t: literalType(0n) }, ct = compareType(t, limit.t);
        const n = turnsWhile(k.op, wrap(k.pre ? v + d : v, ct), d, wrap(limit.v, ct));
        if (n !== null && n < most) most = n;
      }
      if (most > MOST) most = MOST;
      const n = most > 0n ? may(m.steps, per, Math.min(Number(most), Math.floor((m.maxSteps - m.steps) / per))) : 0;
      if (!(n > 0)) return;
      cell.v = v + BigInt(n) * d;
      m.steps += n * per;
    },
  };
}
