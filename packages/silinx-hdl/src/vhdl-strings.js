// A VHDL string's own bounds (#12140): one declared string(1 to n), or with none, is numbered from 1 upwards, and its type says no more;
// another's, string(4 downto 1) or string(3 to 5), has its left bound (sleft) and its direction (sdesc: downto).
import { MAX_BITS, widthMessage } from './util.js';
import { SimError } from './interp.js';
import { toNum } from './values.js';

// One whose left bound is known only as it runs (#12182), a parameter given the slice s(n to 5), is `open`: its value keeps the bound
// (left; none: 1), its type the direction; one that may go either way, a function's result (#12196), is `both`, its value's `desc` the direction. Any other's value may have one left of where it came from: its type's count.
const leftOf = (t, v) => (t?.open ? v?.left ?? 1 : t?.sleft ?? 1);

const descOf = (t, v) => !!(t?.both ? v?.desc : t?.sdesc);

/** Where a string of type t, its value v, has its character i, from 0. */
export const strAt = (t, i, v) => (descOf(t, v) ? leftOf(t, v) - i : i - leftOf(t, v));

/** The left, right, low or high bound of a string of type t whose value is v; 'ascending: 1 or 0. */
export function strBound(t, v, at) {
  const desc = descOf(t, v);
  if (at === 'ascending') return desc ? 0 : 1;
  return at === 'left' || at === (desc ? 'high' : 'low') ? leftOf(t, v) : v.right ?? leftOf(t, v) + (v.str.length - 1) * (desc ? -1 : 1);
}

/** The characters that a slice of it takes, { from, to }; null: none (a null slice). */
export function strPart(t, dir, l, r, v) {
  const from = strAt(t, l, v), to = strAt(t, r, v);
  return dir && ((dir === 'downto') !== descOf(t, v) || from > to) ? null : { from, to };
}
const partLength = (t, dir, l, r) => { const p = strPart(t, dir, l, r); return p ? Math.max(0, p.to - p.from + 1) : 0; };

/** The bounds of a string of a known length, [left, right]: a null slice's right one as it is written, s(6 to 3). */
export const strBounds = t => { const left = t.sleft ?? 1; return [left, !t.slen && t.sright !== undefined ? t.sright : t.sdesc ? left - t.slen + 1 : left + t.slen - 1]; };

/** What is said of its slice l dir r, a target, when it is against its direction (of one character: as a vector's, its own); else null. */
export function strAgainst({ t, name }, dir, l, r, chrs, v) {
  if (!dir || l === r || (dir === 'downto') === descOf(t, v)) return null;
  const [left, right] = t.open ? ['left', 'right'].map(at => strBound(t, v, at)) : strBounds({ ...t, slen: chrs ?? t.slen });
  return `slice ${l} ${dir} ${r} of '${name ?? 'the value'}' against its direction (${left} ${descOf(t, v) ? 'downto' : 'to'} ${Number.isNaN(right) ? '?' : right})`;
}

/** What a string's type keeps of the range r it is declared with. */
export const ownBounds = r => (r.left !== 1 || r.desc ? { sleft: r.left, sdesc: !!r.desc } : {});

/** The type of a parameter of type t whose actual's is at: a string with no bounds takes the actual's. */
export const stringFor = (t, at) => (t.kind === 'str' && t.slen === undefined && at?.kind === 'str' && (at.sleft !== undefined || at.open) ? at : t);

/** The actual a of a subprogram that is being bound (#12140): a string whose bounds its value has, as one of a slice x(x'left + 1 to x'right) of the
 *  parameter would be another type at each call, with no end. */
export function looseString(a) {
  if (a?.t?.kind !== 'str' || a.t.sleft === undefined) return a;
  const { sleft, sdesc, slen, ...t } = a.t;
  return { ...a, t: { ...t, open: true, sdesc: !!sdesc } };
}

/** The value v of an actual of type t as an `open` parameter keeps it, with its left bound. */
export const withLeft = (v, t) => (t.open ? v : { str: v.str, left: t.sleft ?? 1, ...(t.sright !== undefined && { right: t.sright }) });

/** The type of its slice l dir r, of constants: its length and its own bounds, which a parameter with none takes. */
export const partType = (t, dir, l, r) => {
  const slen = partLength(t, dir, l, r), desc = dir ? dir === 'downto' : !!t?.sdesc;
  return { slen, ...ownBounds({ left: l, desc }), ...(!slen && { sleft: l, sdesc: desc, sright: r }) };
};

/** The type of a slice of bounds known only as it runs. */
export const openPart = (t, dir) => ({ open: true, sdesc: dir ? dir === 'downto' : !!t?.sdesc });

/** A string of the length `len`: the aggregate n's characters, and the others' (#12171). */
export function strFill(n, len, left) {
  const w = len.x ? NaN : Math.max(0, toNum(len));
  if (!(8 * w <= MAX_BITS)) throw new SimError(len.x ? 'a string of an unknown length' : widthMessage('the string', 8 * w));
  if (n.chars.length > w) throw new SimError(`a string of length ${n.chars.length} given to a slice of ${w}`);
  return { str: Array.from({ length: w }, (_, i) => n.chars[i] ?? n.other).join(''), ...(left && { left: toNum(left) }) };
}

/** The type of the result of a function fn that returns a string with no bounds (#12196), by its return statements: each value keeps its own
 *  bounds (IEEE 1076-1993 7.3.3); null: every one is numbered from 1. `first`: its calls of itself were bound before its type was known, and
 *  say no direction. */
export function ownResult(rets, fn, first) {
  const own = rets.map(s => s.value).filter(v => v.value !== '' && v.val?.str !== '' && v.fn !== fn);   // (a "" has no direction to keep)
  if (!own.some(v => v.t.open || v.t.sleft !== undefined)) return null;
  const others = first ? own.filter(v => v.fn?.loc !== fn.loc) : own, of = others.length ? others : own, sdesc = !!of[0].t.sdesc;
  return of.some(v => v.t.both || !!v.t.sdesc !== sdesc) ? { open: true, sdesc: false, both: true } : { open: true, sdesc };
}

/** The value v of type t that such a function returns. */
export function returned(v, t) {
  if (!v.str && v.right === undefined && !t.open && t.sleft === undefined) return { ...v, left: 1, right: 0, desc: false };
  const own = withLeft(v, t);
  return { ...own, left: own.left ?? 1, desc: descOf(t, v) };
}
