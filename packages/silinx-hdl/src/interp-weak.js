// VHDL's comparisons of std_logic's weak values in a simulation (#11184): 'H' is not '1' and 'L' is not '0' to =, /= and case, IEEE 1076's
// equality of an enumeration's values, and to <, their order, as GHDL. The hardware reads such a line's level, so the first time that a weak
// value makes a comparison go another way than its level would, a warning says so and names to_X01. Without a simulation (a constant, the
// synthesis): the level.
import { SimError, caseHit } from './interp.js';
import * as V from './values.js';

// What a comparison of std_logic's values one by one (VHDL's own =, /= and case) has: exact, its place. None in Silinx's own models of the
// primitives, which read a line's level.
export const weakTold = (E, loc) => (E.lang !== 'vhdl' || String(E.file).startsWith('<silinx>/') ? {} : { exact: { file: E.file, line: loc?.line } });

const text = v => { const s = V.toLogic(v); return s.length === 1 ? `'${s}'` : `"${s}"`; };
const nameOf = n => (n.k === 'sig' || n.k === 'loc' ? n.name ?? n.sig?.name : null);

// the warning, once a line of the source: v, the value of the node n; what: 'comparison' or 'case'
function tell(at, n, v, what, sim) {
  const said = (sim.weakSaid ??= new Set()), key = `${at.file}:${at.line}`;
  if (said.has(key)) return;
  said.add(key);
  const name = nameOf(n), to = n.t.scalar || n.t.mark ? 'to_X01' : 'to_01';
  sim.emit({ kind: 'warning', text: `the weak value ${text(v)}${name ? ` of ${name}` : ''} is not ${text(V.weak(v, 0n, v.d))} in this ${what}: ${to}${name ? `(${name})` : ''} reads its level`,
    line: at.line, file: at.file, proc: sim.curProc?.name });
}

/** Whether the comparison n of A and B, equal but for their weak bits, one of them with some, is false: they are not the same. */
export function weakApart(n, A, B, ctx) {
  const apart = (A.h || 0n) ^ (B.h || 0n);
  if (!apart) return false;
  // (constants: left as they are by fold, which catches this, for the simulation or the synthesis to evaluate)
  if (!ctx.sim) { if (ctx.fold) throw new Error('a weak constant'); return false; }
  // (a weak value written in the comparison is meant)
  const [x, v] = A.h ? [n.a, A] : [n.b, B];
  if (apart & ~A.x && A.v === B.v && A.x === B.x && (A.d || 0n) === (B.d || 0n) && x.k !== 'c') tell(n.exact, x, v, 'comparison', ctx.sim);
  return true;
}

// std_logic's values in the order that its type declares them, as letters
const ORDER = { __proto__: null, X: 'b', 0: 'c', 1: 'd', Z: 'e', W: 'f', L: 'g', H: 'h', '-': 'i' };
const rank = v => [...V.toLogic(v)].map(c => ORDER[c]).join('');

/** The comparison n, <, <=, > or >=, of a and b with some weak bits: by the order of std_logic's values, bit by bit from the left; level:
 *  what their levels give. */
export function weakOrder(n, a, b, level, ctx) {
  const x = rank(a), y = rank(b), r = V.fromBool({ '<': x < y, '<=': x <= y, '>': x > y, '>=': x >= y }[n.o]);
  if (r.v === level.v) return level;
  if (!ctx.sim) { if (ctx.fold) throw new Error('a weak constant'); return level; }
  if ((a.h ? n.a : n.b).k !== 'c') tell(n.exact, a.h ? n.a : n.b, a.h ? a : b, 'comparison', ctx.sim);
  return r;
}

/** The warning of the case s, whose selector's value sel has weak bits: when it takes another choice than sel's level would. */
export function weakCase(s, sel, ctx) {
  if (!ctx.sim) return;
  const arm = v => s.items.findIndex(it => it.choices.some(ch => caseHit(s, v, ch, ctx)));
  if (arm(sel) !== arm(V.weak(sel, 0n, sel.d))) tell(s.exact, s.sel, sel, 'case', ctx.sim);
}

// std_ulogic's nine values, by their positions
const STD_VALUES = [V.X1, V.X1, V.ZERO, V.ONE, V.allZ(1), V.weak(V.X1, 1n), V.weak(V.ZERO, 1n), V.weak(V.ONE, 1n), V.weak(V.X1, 0n, 1n)];
/** The values of std_logic from lo to hi, or down to it, one by one, in its type's order: a case's range of them (#12055), which are not
 *  in the order of their levels. */
export function logicValues(lo, hi, down) {
  const [a, b] = [lo, hi].map(v => 'UX01ZWLH-'.indexOf(V.toLogic(v))), [from, to] = down ? [b, a] : [a, b];
  return STD_VALUES.slice(from, to + 1);
}

// The position of a std_ulogic's value (std.pos), or the value of a position (std.val, 0 to std.last), by its nine values (#11438): v, the one given
export function stdPosition(std, v) {
  if (std.pos) return V.fromInt('UX01ZWLH-'.indexOf(V.toLogic(v)));
  if (v.x) return V.X1;
  const i = V.toNum(v);
  if (i < 0 || i > std.last) throw new SimError(`value ${i} out of range 0 to ${std.last}`);
  return std.last === 1 ? V.fromBool(i === 1) : STD_VALUES[i];
}
