// Test helper (not a test file): the reference the Cortex-A9 emulator's data instructions are checked against (#4690,
// test/cortexa-isa.test.js): each instruction's operation as the ARM Architecture Reference Manual defines it
// (DDI 0406C A8.8; not yet compared with its text line by line), on BigInt integers of unlimited width (UInt, SInt, the bits of a value), nothing shared with the
// emulator. An instruction is f(s): s.r its registers, s.n … s.q its flags, s.ge, changed in place.
const W = 1n << 32n;
export const U = (x) => BigInt.asUintN(32, BigInt(x)), S = (x) => BigInt.asIntN(32, BigInt(x));
const bitsOf = (x, hi, lo) => (BigInt(x) >> BigInt(lo)) & ((1n << BigInt(hi - lo + 1)) - 1n);
const sbits = (x, hi, lo) => BigInt.asIntN(hi - lo + 1, bitsOf(x, hi, lo));

/** Shift_C (A8.4.3): [result, carry]. */
export function shiftC(x, type, n, carry) {
  x = U(x);
  if (type === 'rrx') return [(BigInt(carry) << 31n) | (x >> 1n), Number(x & 1n)];
  if (n === 0) return [x, carry];
  const N = BigInt(n);
  switch (type) {
    case 'lsl': return [U(x << N), Number(((x << N) >> 32n) & 1n)];
    case 'lsr': return [x >> N, Number((x >> (N - 1n)) & 1n)];
    case 'asr': return [U(S(x) >> N), Number((S(x) >> (N - 1n)) & 1n)];
    default: { const m = N % 32n, r = U((x >> m) | (x << (32n - m))); return [r, Number(r >> 31n)]; }
  }
}

/** AddWithCarry (A2.2.1): [result, carry, overflow]. */
function add(x, y, c) {
  const u = U(x) + U(y) + BigInt(c), s = S(x) + S(y) + BigInt(c), r = U(u);
  return [r, r === u ? 0 : 1, S(r) === s ? 0 : 1];
}
const NOT = (x) => W - 1n - U(x);

/** A data-processing instruction's result: `op` its name, a and b its operands, c the shifter's carry; { v, c, o }. */
export function alu(op, a, b, carry, sc, s) {
  const logical = (v) => ({ v: U(v), c: sc, o: s.v }), sum = ([v, c, o]) => ({ v, c, o });
  switch (op) {
    case 'and': case 'tst': return logical(U(a) & U(b));
    case 'eor': case 'teq': return logical(U(a) ^ U(b));
    case 'orr': return logical(U(a) | U(b));
    case 'bic': return logical(U(a) & NOT(b));
    case 'mov': return logical(b);
    case 'mvn': return logical(NOT(b));
    case 'add': case 'cmn': return sum(add(a, b, 0));
    case 'adc': return sum(add(a, b, carry));
    case 'sub': case 'cmp': return sum(add(a, NOT(b), 1));
    case 'sbc': return sum(add(a, NOT(b), carry));
    case 'rsb': return sum(add(NOT(a), b, 1));
    default: return sum(add(NOT(a), b, carry));   // rsc
  }
}
export const setNZ = (s, v, bits = 32) => { s.n = Number((v >> BigInt(bits - 1)) & 1n); s.z = v === 0n ? 1 : 0; };

const sat = (s, x, bits, unsigned = false) => {
  const max = unsigned ? (1n << BigInt(bits)) - 1n : (1n << BigInt(bits - 1)) - 1n, min = unsigned ? 0n : -(1n << BigInt(bits - 1));
  if (x > max) { if (s) s.q = 1; return max; }
  if (x < min) { if (s) s.q = 1; return min; }
  return x;
};
const overflow = (s, x) => { if (x !== S(x)) s.q = 1; return x; };
const long = (s, hi, lo) => (U(s.r[hi]) << 32n) | U(s.r[lo]);
const setLong = (s, hi, lo, v) => { s.r[lo] = Number(U(v)); s.r[hi] = Number(U(v >> 32n)); };
const set = (s, d, v) => { s.r[d] = Number(U(v)); };
const h = (x, top) => (top ? sbits(x, 31, 16) : sbits(x, 15, 0));
const lanes = (parts, width) => parts.reduce((v, p, i) => v | (BigInt.asUintN(width, p) << BigInt(i * width)), 0n);

// The operations on fixed registers: Rd R0 (RdHi R1), Rn R2, Rm R3, Ra R4 — [assembly, f(s)].
export const OPS = [];
const op = (text, f) => OPS.push([text, f]);

// the multiplies
op('mul r0, r2, r3', (s) => set(s, 0, U(s.r[2]) * U(s.r[3])));
op('mla r0, r2, r3, r4', (s) => set(s, 0, U(s.r[2]) * U(s.r[3]) + U(s.r[4])));
op('mls r0, r2, r3, r4', (s) => set(s, 0, U(s.r[4]) - U(s.r[2]) * U(s.r[3])));
op('muls r0, r2, r3', (s) => { const v = U(U(s.r[2]) * U(s.r[3])); set(s, 0, v); setNZ(s, v); });
op('mlas r0, r2, r3, r4', (s) => { const v = U(U(s.r[2]) * U(s.r[3]) + U(s.r[4])); set(s, 0, v); setNZ(s, v); });
for (const f of ['', 's']) {
  const end = (s, v) => { setLong(s, 1, 0, v); if (f) setNZ(s, BigInt.asUintN(64, v), 64); };
  op(`umull${f} r0, r1, r2, r3`, (s) => end(s, U(s.r[2]) * U(s.r[3])));
  op(`umlal${f} r0, r1, r2, r3`, (s) => end(s, U(s.r[2]) * U(s.r[3]) + long(s, 1, 0)));
  op(`smull${f} r0, r1, r2, r3`, (s) => end(s, S(s.r[2]) * S(s.r[3])));
  op(`smlal${f} r0, r1, r2, r3`, (s) => end(s, S(s.r[2]) * S(s.r[3]) + long(s, 1, 0)));
}
op('umaal r0, r1, r2, r3', (s) => setLong(s, 1, 0, U(s.r[2]) * U(s.r[3]) + U(s.r[0]) + U(s.r[1])));
for (const x of ['b', 't']) for (const y of ['b', 't']) {
  const p = (s) => h(s.r[2], x === 't') * h(s.r[3], y === 't');
  op(`smul${x}${y} r0, r2, r3`, (s) => set(s, 0, p(s)));
  op(`smla${x}${y} r0, r2, r3, r4`, (s) => set(s, 0, overflow(s, p(s) + S(s.r[4]))));
  op(`smlal${x}${y} r0, r1, r2, r3`, (s) => setLong(s, 1, 0, p(s) + long(s, 1, 0)));
}
for (const y of ['b', 't']) {
  op(`smulw${y} r0, r2, r3`, (s) => set(s, 0, (S(s.r[2]) * h(s.r[3], y === 't')) >> 16n));
  op(`smlaw${y} r0, r2, r3, r4`, (s) => set(s, 0, overflow(s, ((S(s.r[2]) * h(s.r[3], y === 't')) + (S(s.r[4]) << 16n)) >> 16n)));
}
for (const x of ['', 'x']) {
  const p = (s, sign) => { const m = x ? shiftC(s.r[3], 'ror', 16, 0)[0] : s.r[3]; return h(s.r[2], false) * h(m, false) + sign * h(s.r[2], true) * h(m, true); };
  op(`smuad${x} r0, r2, r3`, (s) => set(s, 0, overflow(s, p(s, 1n))));
  op(`smusd${x} r0, r2, r3`, (s) => set(s, 0, p(s, -1n)));
  op(`smlad${x} r0, r2, r3, r4`, (s) => set(s, 0, overflow(s, p(s, 1n) + S(s.r[4]))));
  op(`smlsd${x} r0, r2, r3, r4`, (s) => set(s, 0, overflow(s, p(s, -1n) + S(s.r[4]))));
  op(`smlald${x} r0, r1, r2, r3`, (s) => setLong(s, 1, 0, p(s, 1n) + long(s, 1, 0)));
  op(`smlsld${x} r0, r1, r2, r3`, (s) => setLong(s, 1, 0, p(s, -1n) + long(s, 1, 0)));
}
for (const r of ['', 'r']) {
  const round = r ? 1n << 31n : 0n, p = (s) => S(s.r[2]) * S(s.r[3]), a = (s) => S(s.r[4]) << 32n;
  op(`smmul${r} r0, r2, r3`, (s) => set(s, 0, (p(s) + round) >> 32n));
  op(`smmla${r} r0, r2, r3, r4`, (s) => set(s, 0, (a(s) + p(s) + round) >> 32n));
  op(`smmls${r} r0, r2, r3, r4`, (s) => set(s, 0, (a(s) - p(s) + round) >> 32n));
}
const sad = (s) => [0, 8, 16, 24].reduce((v, i) => { const d = bitsOf(s.r[2], i + 7, i) - bitsOf(s.r[3], i + 7, i); return v + (d < 0n ? -d : d); }, 0n);
op('usad8 r0, r2, r3', (s) => set(s, 0, sad(s)));
op('usada8 r0, r2, r3, r4', (s) => set(s, 0, sad(s) + U(s.r[4])));

// the saturating ones (QADD Rd, Rm, Rn: Rm R2, Rn R3)
op('qadd r0, r2, r3', (s) => set(s, 0, sat(s, S(s.r[2]) + S(s.r[3]), 32)));
op('qsub r0, r2, r3', (s) => set(s, 0, sat(s, S(s.r[2]) - S(s.r[3]), 32)));
op('qdadd r0, r2, r3', (s) => set(s, 0, sat(s, S(s.r[2]) + sat(s, 2n * S(s.r[3]), 32), 32)));
op('qdsub r0, r2, r3', (s) => set(s, 0, sat(s, S(s.r[2]) - sat(s, 2n * S(s.r[3]), 32), 32)));
for (const [t, n] of [['', 0], [', lsl #5', 5], [', lsl #31', 31], [', asr #1', -1], [', asr #32', -32]]) {
  const v = (s) => S(n >= 0 ? S(s.r[3]) << BigInt(n) : S(s.r[3]) >> BigInt(-n));
  for (const b of [1, 8, 31, 32]) op(`ssat r0, #${b}, r3${t}`, (s) => set(s, 0, sat(s, v(s), b)));
  for (const b of [0, 8, 31]) op(`usat r0, #${b}, r3${t}`, (s) => set(s, 0, sat(s, v(s), b, true)));
}
for (const b of [1, 9, 16]) op(`ssat16 r0, #${b}, r3`, (s) => set(s, 0, lanes([sat(s, h(s.r[3], false), b), sat(s, h(s.r[3], true), b)], 16)));
for (const b of [0, 9, 15]) op(`usat16 r0, #${b}, r3`, (s) => set(s, 0, lanes([sat(s, h(s.r[3], false), b, true), sat(s, h(s.r[3], true), b, true)], 16)));

// the parallel additions and subtractions
for (const [form, unsigned, kind] of [['s', false, 'ge'], ['q', false, 'sat'], ['sh', false, 'half'], ['u', true, 'ge'], ['uq', true, 'sat'], ['uh', true, 'half']]) {
  const get = unsigned ? bitsOf : sbits;
  const put = (s, results, width, adds) => {
    if (kind === 'ge') {
      const each = 4 / results.length;
      s.ge = results.reduce((g, x, i) => g | ((unsigned && adds[i] ? x >= 1n << BigInt(width) : x >= 0n) ? ((1 << each) - 1) << (i * each) : 0), 0);
    }
    set(s, 0, lanes(results.map((x) => (kind === 'sat' ? sat(null, x, width, unsigned) : kind === 'half' ? x >> 1n : x)), width));
  };
  const half = (f, adds) => (s) => { const [a0, a1, b0, b1] = [get(s.r[2], 15, 0), get(s.r[2], 31, 16), get(s.r[3], 15, 0), get(s.r[3], 31, 16)]; put(s, f(a0, a1, b0, b1), 16, adds); };
  op(`${form}add16 r0, r2, r3`, half((a, A, b, B) => [a + b, A + B], [1, 1]));
  op(`${form}sub16 r0, r2, r3`, half((a, A, b, B) => [a - b, A - B], [0, 0]));
  op(`${form}asx r0, r2, r3`, half((a, A, b, B) => [a - B, A + b], [0, 1]));
  op(`${form}sax r0, r2, r3`, half((a, A, b, B) => [a + B, A - b], [1, 0]));
  for (const [name, sign] of [['add8', 1n], ['sub8', -1n]]) {
    op(`${form}${name} r0, r2, r3`, (s) => put(s, [0, 8, 16, 24].map((i) => get(s.r[2], i + 7, i) + sign * get(s.r[3], i + 7, i)), 8, Array(4).fill(sign > 0n)));
  }
}
op('sel r0, r2, r3', (s) => set(s, 0, lanes([0, 1, 2, 3].map((i) => bitsOf(s.r[(s.ge >> i) & 1 ? 2 : 3], 8 * i + 7, 8 * i)), 8)));

// packing, extending, reversing, the bit fields
op('pkhbt r0, r2, r3, lsl #7', (s) => set(s, 0, lanes([bitsOf(s.r[2], 15, 0), bitsOf(U(U(s.r[3]) << 7n), 31, 16)], 16)));
op('pkhtb r0, r2, r3, asr #7', (s) => set(s, 0, lanes([bitsOf(U(S(s.r[3]) >> 7n), 15, 0), bitsOf(s.r[2], 31, 16)], 16)));
op('pkhtb r0, r2, r3, asr #32', (s) => set(s, 0, lanes([bitsOf(U(S(s.r[3]) >> 32n), 15, 0), bitsOf(s.r[2], 31, 16)], 16)));
for (const n of [0, 8, 16, 24]) {
  const t = n ? `, ror #${n}` : '', v = (s) => shiftC(s.r[3], 'ror', n, 0)[0];
  for (const [u, get] of [['s', sbits], ['u', bitsOf]]) {
    op(`${u}xtb r0, r3${t}`, (s) => set(s, 0, get(v(s), 7, 0)));
    op(`${u}xth r0, r3${t}`, (s) => set(s, 0, get(v(s), 15, 0)));
    op(`${u}xtab r0, r2, r3${t}`, (s) => set(s, 0, U(s.r[2]) + get(v(s), 7, 0)));
    op(`${u}xtah r0, r2, r3${t}`, (s) => set(s, 0, U(s.r[2]) + get(v(s), 15, 0)));
    op(`${u}xtb16 r0, r3${t}`, (s) => set(s, 0, lanes([get(v(s), 7, 0), get(v(s), 23, 16)], 16)));
    op(`${u}xtab16 r0, r2, r3${t}`, (s) => set(s, 0, lanes([bitsOf(s.r[2], 15, 0) + get(v(s), 7, 0), bitsOf(s.r[2], 31, 16) + get(v(s), 23, 16)], 16)));
  }
}
const byte = (s, i) => bitsOf(s.r[3], 8 * i + 7, 8 * i);
op('rev r0, r3', (s) => set(s, 0, lanes([3, 2, 1, 0].map((i) => byte(s, i)), 8)));
op('rev16 r0, r3', (s) => set(s, 0, lanes([1, 0, 3, 2].map((i) => byte(s, i)), 8)));
op('revsh r0, r3', (s) => set(s, 0, BigInt.asIntN(16, lanes([1, 0].map((i) => byte(s, i)), 8))));
op('rbit r0, r3', (s) => set(s, 0, BigInt(`0b${U(s.r[3]).toString(2).padStart(32, '0').split('').reverse().join('')}`)));
op('clz r0, r3', (s) => set(s, 0, U(s.r[3]) ? 32n - BigInt(U(s.r[3]).toString(2).length) : 32n));
for (const [lsb, width] of [[0, 1], [0, 32], [5, 9], [31, 1], [16, 16]]) {
  const mask = ((1n << BigInt(width)) - 1n) << BigInt(lsb);
  op(`sbfx r0, r3, #${lsb}, #${width}`, (s) => set(s, 0, sbits(s.r[3], lsb + width - 1, lsb)));
  op(`ubfx r0, r3, #${lsb}, #${width}`, (s) => set(s, 0, bitsOf(s.r[3], lsb + width - 1, lsb)));
  op(`bfi r0, r3, #${lsb}, #${width}`, (s) => set(s, 0, (U(s.r[0]) & NOT(mask)) | ((U(s.r[3]) << BigInt(lsb)) & mask)));
  op(`bfc r0, #${lsb}, #${width}`, (s) => set(s, 0, U(s.r[0]) & NOT(mask)));
}
op('movw r0, #0xabcd', (s) => set(s, 0, 0xabcdn));
op('movt r0, #0xabcd', (s) => set(s, 0, 0xabcd0000n | (U(s.r[0]) & 0xffffn)));
