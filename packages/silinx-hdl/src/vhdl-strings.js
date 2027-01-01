// A VHDL string's own bounds (#12140): one declared string(1 to n), or with none, is numbered from 1 upwards, and its type says no more;
// another's, string(4 downto 1) or string(3 to 5), has its left bound (sleft) and its direction (sdesc: downto).
import { MAX_BITS, widthMessage } from './util.js';
import { SimError } from './interp.js';
import { toNum } from './values.js';

/** Where a string of type t has its character i, from 0. */
export const strAt = (t, i) => (t?.sleft === undefined ? i - 1 : t.sdesc ? t.sleft - i : i - t.sleft);

/** The characters that a slice of it takes, { from, to }; null: none (a null slice). */
export function strPart(t, dir, l, r) {
  const from = strAt(t, l), to = strAt(t, r);
  return dir && ((dir === 'downto') !== !!t?.sdesc || from > to) ? null : { from, to };
}
const partLength = (t, dir, l, r) => { const p = strPart(t, dir, l, r); return p ? Math.max(0, p.to - p.from + 1) : 0; };

/** The bounds of a string of a known length, [left, right]. */
export const strBounds = t => { const left = t.sleft ?? 1; return [left, t.sdesc ? left - t.slen + 1 : left + t.slen - 1]; };

/** What is said of its slice l dir r, a target, when it is against its direction (of one character: as a vector's, its own); else null. */
export function strAgainst({ t, name }, dir, l, r, chrs) {
  if (!dir || l === r || (dir === 'downto') === !!t.sdesc) return null;
  const [left, right] = strBounds({ ...t, slen: chrs ?? t.slen });
  return `slice ${l} ${dir} ${r} of '${name ?? 'the value'}' against its direction (${left} ${t.sdesc ? 'downto' : 'to'} ${Number.isNaN(right) ? '?' : right})`;
}

/** What a string's type keeps of the range r it is declared with. */
export const ownBounds = r => (r.left !== 1 || r.desc ? { sleft: r.left, sdesc: !!r.desc } : {});

/** The type of a parameter of type t whose actual's is at: a string with no bounds takes the actual's. */
export const stringFor = (t, at) => (t.kind === 'str' && t.slen === undefined && at?.kind === 'str' && at.sleft !== undefined ? at : t);

/** The actual a of a subprogram that is being bound (#12140): a string with no bounds, as one of a slice x(x'left + 1 to x'right) of the
 *  parameter would be another type at each call, with no end. */
export function looseString(a) {
  if (a?.t?.kind !== 'str' || a.t.sleft === undefined) return a;
  const { sleft, sdesc, slen, ...t } = a.t;
  return { ...a, t };
}

/** The type of its slice l dir r, of constants: its length and its own bounds, which a parameter with none takes. */
export const partType = (t, dir, l, r) => ({ slen: partLength(t, dir, l, r), ...ownBounds({ left: l, desc: dir ? dir === 'downto' : t?.sdesc }) });

/** A string of the length `len`: the aggregate n's characters, and the others' (#12171). */
export function strFill(n, len) {
  const w = len.x ? NaN : Math.max(0, toNum(len));
  if (!(8 * w <= MAX_BITS)) throw new SimError(len.x ? 'a string of an unknown length' : widthMessage('the string', 8 * w));
  if (n.chars.length > w) throw new SimError(`a string of length ${n.chars.length} given to a slice of ${w}`);
  return { str: Array.from({ length: w }, (_, i) => n.chars[i] ?? n.other).join('') };
}
