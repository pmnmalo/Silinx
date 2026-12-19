// Silinx - SystemVerilog's string methods (#8782; IEEE 1800-2017 6.16): s.len(), s.substr(i, j), s.itoa(n)…, bound as
// elab-call.js's string nodes ({ k: 'svs', op }, interp-format.js's evalSvs). Out of the start-up's bundle, loaded with
// the classes (sv-class.js re-exports it; elab-call.js reaches it through svClasses, #9074).
import { ElabError, INT, REAL, STR, vecT } from './elaborate.js';
import { stringOf } from './elab-call.js';

// the methods: their result's type (null: a statement, its string replaced) and their arguments' count (a function:
// elaborate.js's types read when it runs, an import cycle through the interpreter)
const METHODS = () => ({
  __proto__: null, len: [INT, 0], getc: [vecT(8), 1], toupper: [STR, 0], tolower: [STR, 0], compare: [INT, 1], icompare: [INT, 1],
  substr: [STR, 2], atoi: [INT, 0], atohex: [INT, 0], atooct: [INT, 0], atobin: [INT, 0], atoreal: [REAL, 0],
  putc: [null, 2], itoa: [null, 1], hextoa: [null, 1], octtoa: [null, 1], bintoa: [null, 1], realtoa: [null, 1],
});

/**
 * The method `name` of string node s, its arguments args (bound): { node } (an expression) or { node, assign: true }
 * (a statement: s takes the node's value). Unknown, or the wrong count of arguments: an error.
 */
export function bindString(s, name, args, loc) {
  const m = METHODS()[name];
  if (!m) throw new ElabError(`'${name}' is not a method of a string (len, getc, putc, toupper, tolower, compare, icompare, substr, atoi, atohex, atooct, atobin, atoreal, itoa, hextoa, octtoa, bintoa, realtoa)`, loc);
  if (args.length !== m[1]) throw new ElabError(`a string's ${name}() takes ${m[1] || 'no'} argument${m[1] === 1 ? '' : 's'}`, loc);
  const node = { k: 'svs', op: name, args: [s, ...args.map(x => (name === 'compare' || name === 'icompare' ? stringOf(x) : x))], t: m[0] ?? STR };
  return m[0] ? { node } : { node, assign: true };
}

