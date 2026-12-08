// @silinx/xc16's helpers program's results (#7810, packages/silinx-xc16/build/oracle-libs/helpers/helpers.c) computed
// by JavaScript, in its order: out[]'s 16-bit words, least significant first. C's arithmetic on the PIC24: int 16 bits,
// long 32, long long 64 (two's complement, division truncated), float IEEE single (JavaScript's Math.fround of the exact
// double result: rounded once), long double IEEE double (JavaScript's number). A NaN is 'nan2' (a float) or 'nan4' (a long
// double), then nulls for its other words: its bits are the library's choice, not the language's (isNaN checks one).
// != is XC16's: false where an operand is a NaN (IEEE says true; build/oracle-libs.json, XC16 v2.10's own results).
// The Silinx helpers do the same (build/libgcc/fp-bit-pic24.c's __nesf2 and __nedf2): the project's choice, #7810.

const S32 = [123456789, -987654, 7, -1, 0x7fffffff, -65536, 1, -2147483647].map(BigInt);
const U32 = [0xdeadbeef, 1, 65535, 65536, 0x80000000, 3, 0xffffffff, 1000000007].map(BigInt);
const S64 = [1234567890123456789n, -98765432109876n, 3n, -1n, 0x7fffffffffffffffn, -4294967296n, 4294967297n];
const U64 = [0xfedcba9876543210n, 1n, 0xffffffffn, 0x100000000n, 0x8000000000000000n, 10n, 0xffffffffffffffffn];
const SHIFTS = [0n, 1n, 13n, 31n, 32n, 33n, 63n];
const F32 = [0, -0, 1, -1.5, 3.14159265, 0.1, 1e-40, 1.17549435e-38, 3.0e38, -7.0e-3, Infinity, -Infinity, NaN, 16777217].map(Math.fround);
const F64 = [0, -0, 1, -1.5, 3.141592653589793, 0.1, 5e-324, 2.2250738585072014e-308, 1.7e308, -7.0e-3, Infinity, -Infinity, NaN, 9007199254740993];
const FIN = [0, -0, 1.5, -1.5, 2.5, 0.999, 32767, -32768, 123456.7, -2147483520, 2147483520].map(Math.fround);
const DIN = [0, -0, 1.5, -1.5, 2.5, 0.999, 32767, -32768, 123456.7, -2147483648, 2147483647];
const S16 = [0, 1, -1, 32767, -32768, 12345];

/** The expected out[]: 16-bit words, a NaN as 'nan2' or 'nan4' and nulls; bits: with the bit counts (Silinx's build). */
export function expected({ bits = true } = {}) {
  const out = [];
  const w16 = (x) => out.push(Number(BigInt.asUintN(16, BigInt(x))));
  const w32 = (x) => { const v = BigInt.asUintN(32, BigInt(x)); w16(v); w16(v >> 16n); };
  const w64 = (x) => { const v = BigInt.asUintN(64, BigInt(x)); w32(v); w32(v >> 32n); };
  const dv = new DataView(new ArrayBuffer(8));
  const wf = (x) => { if (Number.isNaN(x)) { out.push('nan2', null); return; } dv.setFloat32(0, x, true); w16(dv.getUint16(0, true)); w16(dv.getUint16(2, true)); };
  const wd = (x) => { if (Number.isNaN(x)) { out.push('nan4', null, null, null); return; } dv.setFloat64(0, x, true); for (let i = 0; i < 8; i += 2) w16(dv.getUint16(i, true)); };
  const s32 = (x) => BigInt.asIntN(32, x), u32 = (x) => BigInt.asUintN(32, x), s64 = (x) => BigInt.asIntN(64, x), u64 = (x) => BigInt.asUintN(64, x);
  const clz = (x, bits) => { let n = 0; for (let b = BigInt(bits) - 1n; b >= 0n && !((x >> b) & 1n); b--) n++; return n; };
  const ctz = (x) => { let n = 0; while (!((x >> BigInt(n)) & 1n)) n++; return n; };
  const ffs = (x, bits) => (BigInt.asUintN(bits, x) === 0n ? 0 : ctz(BigInt.asUintN(bits, x)) + 1);
  const pop = (x) => x.toString(2).split('').filter((c) => c === '1').length;
  const flags = (a, b) => (a < b) | (a <= b) << 1 | (a > b) << 2 | (a >= b) << 3 | (a === b) << 4 | (a !== b && a === a && b === b) << 5;

  // integers
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    w32(s32(S32[i] / S32[j])); w32(S32[i] % S32[j]); w32(U32[i] / U32[j]); w32(U32[i] % U32[j]);
  }
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    w64(s64(S64[i] * S64[j])); w64(S64[i] / S64[j]); w64(S64[i] % S64[j]); w64(U64[i] / U64[j]); w64(U64[i] % U64[j]);
    w16((S64[i] < S64[j]) | (U64[i] < U64[j]) << 1 | (S64[i] === S64[j]) << 2 | (S64[i] >= S64[j]) << 3);
  }
  for (let i = 0; i < 7; i++) for (const k of SHIFTS) { w64(u64(U64[i] << k)); w64(S64[i] >> k); w64(U64[i] >> k); }

  // float
  const f = Math.fround;
  for (const a of F32) for (const b of F32) { wf(f(a + b)); wf(f(a - b)); wf(f(a * b)); wf(f(a / b)); w16(flags(a, b)); }
  for (const a of F32) { wf(-a); wd(a); }
  for (const a of FIN) {
    const t = BigInt(Math.trunc(a));
    w16(t); w32(t); w64(t);
    if (a >= 0) { w16(t); w32(t); w64(t); }
  }
  // long double
  for (const a of F64) for (const b of F64) { wd(a + b); wd(a - b); wd(a * b); wd(a / b); w16(flags(a, b)); }
  for (const a of F64) { wd(-a); wf(f(a)); }
  for (const a of DIN) {
    const t = BigInt(Math.trunc(a));
    w16(t); w32(t); w64(t);
    if (a >= 0) { w16(t); w32(t); w64(t); }
  }
  // integers to float and long double (Number(BigInt) rounds once; to float, toFloat32 does)
  for (const x of S16) { wf(x); wf(Number(BigInt.asUintN(16, BigInt(x)))); wd(x); wd(Number(BigInt.asUintN(16, BigInt(x)))); }
  for (let i = 0; i < 8; i++) { wf(toFloat32(S32[i])); wf(toFloat32(U32[i])); wd(Number(S32[i])); wd(Number(U32[i])); }
  for (let i = 0; i < 7; i++) { wf(toFloat32(S64[i])); wf(toFloat32(U64[i])); wd(Number(S64[i])); wd(Number(U64[i])); }
  // the bit counts (not in XC16's own build: its libraries lack their helpers)
  if (bits) {
    for (let i = 0; i < 8; i++) { w16(clz(U32[i], 32)); w16(ctz(U32[i])); w16(ffs(S32[i], 32)); }
    for (let i = 0; i < 7; i++) { w16(clz(U64[i], 64)); w16(ctz(U64[i])); w16(ffs(S64[i], 64)); w16(pop(U64[i])); w16(pop(U64[i]) & 1); }
  }
  w16(0xd0e5);
  return out;
}

/** An integer rounded once to IEEE single (to nearest, ties to even). */
export function toFloat32(x) {
  const neg = x < 0n, m = neg ? -x : x;
  const bits = m.toString(2).length;
  if (bits <= 24) return neg ? -Number(m) : Number(m);
  // its 24 high bits, rounded on the rest
  const sh = BigInt(bits - 24), half = 1n << (sh - 1n);
  let q = m >> sh;
  const r = m - (q << sh);
  if (r > half || (r === half && (q & 1n))) q++;
  return (neg ? -1 : 1) * Number(q) * 2 ** Number(sh);
}

/** A build of helpers.c run in the PIC24 emulator (silinx-pic24's Pic24Node) until RA0..RA7 show 0xA5 (at most 5 s):
 *  out[]'s words, from 0x1000 to the end mark 0xD0E5 (included); null if it never got there. */
export function results(hex, Pic24Node) {
  const node = new Pic24Node({ hex });
  const LATA = 0x666;
  for (let ms = 50; ms <= 5000 && (node.mcu.get(LATA) & 0xff) !== 0xa5; ms += 50) node.run(ms * 1e9, []);
  if ((node.mcu.get(LATA) & 0xff) !== 0xa5) return null;
  const words = [];
  for (let a = 0x1000; words.at(-1) !== 0xd0e5 && a < 0x1000 + 2 * 8600; a += 2) words.push(node.mcu.get(a));
  return words;
}

/** Whether out[]'s words from `i` are a NaN of `n` words (float 2, long double 4): its exponent all ones, a fraction. */
export function isNaN(words, i, n) {
  const hi = words[i + n - 1];
  const exp = n === 2 ? (hi >> 7) & 0xff : (hi >> 4) & 0x7ff, max = n === 2 ? 0xff : 0x7ff;
  const frac = n === 2 ? (hi & 0x7f) | words[i] : (hi & 0xf) | words[i] | words[i + 1] | words[i + 2];
  return exp === max && frac !== 0;
}

/** out[]'s words against expected()'s: { index: the word there } where they differ (a NaN expected: where its words are
 *  not one), and `length` if out[] is longer or shorter. */
export function compare(words, want) {
  const diff = {};
  if (words.length !== want.length) diff.length = words.length;
  for (let i = 0; i < Math.min(words.length, want.length); i++) {
    const w = want[i];
    if (w === 'nan2' || w === 'nan4') { if (!isNaN(words, i, w === 'nan2' ? 2 : 4)) diff[i] = words[i]; } else if (w !== null && w !== words[i]) diff[i] = words[i];
  }
  return diff;
}
