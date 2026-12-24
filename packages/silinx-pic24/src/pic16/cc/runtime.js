// silinx-pic24/pic16-cc - what the chip has no instruction for (#10325): a product, a division with its remainder, in C, compiled
// with the program that uses them, once each, and in the same way: their memory, their pages and their calls are counted as
// any function's. And the reading of a byte by a pointer that may go to either memory (READ), which is instructions (gen.js).

import { preprocess } from './pre.js';
import { Parser } from './parse.js';

const TYPES = { 1: 'unsigned char', 2: 'unsigned int', 4: 'unsigned long' };
const TOP = { 1: '0x80', 2: '0x8000', 4: '0x80000000' };
// (a, b: the operands; r: the remainder, 0 at the call, where the caller reads it; before a step it has fewer bits than its type, so none is lost)
const STEPS = (n) => `unsigned char i = ${8 * n};
  do {
    r <<= 1;
    if (a & ${TOP[n]}) r |= 1;
    a <<= 1;
    if (r >= b) { r -= b; a |= 1; }
  } while (--i);`;
const SOURCES = {
  multiply: (n) => `${TYPES[n]} f(${TYPES[n]} a, ${TYPES[n]} b) { ${TYPES[n]} r = 0; while (b) { if (b & 1) r += a; a <<= 1; b >>= 1; } return r; }`,
  divide: (n) => `${TYPES[n]} f(${TYPES[n]} a, ${TYPES[n]} b, ${TYPES[n]} r) { ${STEPS(n)} return a; }`,
  // (without their signs; then the quotient's, and the remainder's, the first operand's)
  divideSigned: (n) => `${TYPES[n]} f(${TYPES[n]} a, ${TYPES[n]} b, ${TYPES[n]} r) {
  unsigned char s = 0;
  if (a & ${TOP[n]}) { a = -a; s = 3; }
  if (b & ${TOP[n]}) { b = -b; s ^= 1; }
  ${STEPS(n)}
  if (s & 2) r = -r;
  if (s & 1) a = -a;
  return a; }`,
};
const NAMES = { multiply: 'the product', divide: 'the division', divideSigned: 'the signed division' };

/** The byte s1:s0 points to, in W: its code is gen.js's. */
export const READ = { name: 'the reading of a const', params: [], defined: 'the compiler', at: null };

/** The program's own copies of them, made when one is asked for: get(what, bytes) → a function, as parse.js's. */
export class Runtime {
  constructor(names) { this.names = names; this.made = new Map(); }
  get(what, n) {
    const key = `${what}${n}`;
    if (!this.made.has(key)) {
      const report = { error: (at, text) => { throw new Error(`pic16-cc: ${key}: ${text}`); }, warning: () => {} };
      const [f] = new Parser(preprocess({ f: SOURCES[what](n) }, 'f', report), { names: this.names, shared: { names: new Map(), structs: new Map(), strings: new Map() }, report, file: 'f' }).read();
      this.made.set(key, Object.assign(f, { name: `${NAMES[what]} of ${8 * n} bits`, runtime: true, at: null }));
    }
    return this.made.get(key);
  }
}
