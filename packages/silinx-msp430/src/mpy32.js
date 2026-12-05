// silinx-msp430 - the FR2433's 32-bit hardware multiplier, MPY32 (#7365, SLAU445 chapter 16), at 0x04C0: the first
// operand's registers (MPY, MPYS, MAC, MACS for 16 bits; MPY32L/H, MPYS32L/H, MAC32L/H, MACS32L/H for 32: the register
// written selects the operation, a 32H write after its 32L the 32-bit width), the second's (OP2 starts a 16-bit one,
// OP2L a 32-bit one, OP2H completes it), the 64-bit result RES0..RES3 (RESLO and RESHI RES0's and RES1's), SUMEXT and
// MPY32CTL0 (its mode, the operands' widths, MPYC). A byte written to an operand is an 8-bit operand, sign-extended in a
// signed operation. MAC and MACS add the product to the result there (the program may write it first). The G2553 has
// no multiplier: msp430-gcc's code for it multiplies in software (libmul_none).
//
// The product is ready at once (the device's 3 to 11 MCLK cycles, the next instructions' reads, Table 16-1). Not
// modelled: saturation (MPYSAT) and fractional mode (MPYFRAC), said once; the delayed writes (MPYDLYWRTEN).

const BASE = 0x04c0;
// the first operand's registers: [offset, mode (0 MPY, 1 MPYS, 2 MAC, 3 MACS), 'L' its low word (16-bit), 'H' its
// high word (32-bit), '16' a 16-bit operand]
const OP1 = [
  [0x00, 0, '16'], [0x02, 1, '16'], [0x04, 2, '16'], [0x06, 3, '16'],
  [0x10, 0, 'L'], [0x12, 0, 'H'], [0x14, 1, 'L'], [0x16, 1, 'H'], [0x18, 2, 'L'], [0x1a, 2, 'H'], [0x1c, 3, 'L'], [0x1e, 3, 'H'],
];
const M32 = 0xffffffffn, M64 = (1n << 64n) - 1n;

export function attachMpy32(cpu) {
  const s = { lo: 0, hi: 0, op1_32: false, mode: 0, op2lo: 0, op2hi: 0, op2_32: false, res: 0n, sumext: 0, c: 0, ctl: 0, pending: false };
  const signed = () => s.mode & 1;
  // a word or a byte written to an operand's half: a byte an 8-bit operand (sign-extended when signed)
  const half = (v, mask) => (mask === 0xff ? (signed() && v & 0x80 ? (v & 0xff) | 0xff00 : v & 0xff) : v & 0xffff);
  const value = (lo, hi, wide) => {
    const w = wide ? 32 : 16, u = wide ? ((hi << 16) | lo) >>> 0 : lo;
    return BigInt(signed() && u >= 2 ** (w - 1) ? u - 2 ** w : u);
  };
  const multiply = () => {
    if (s.ctl & 0x0c) cpu.bus.say('mpy32 frac', 'MPY32\'s saturation and fractional modes (MPYSAT, MPYFRAC) are not modelled: the plain product taken');
    const product = value(s.lo, s.hi, s.op1_32) * value(s.op2lo, s.op2hi, s.op2_32);
    const wide = s.op1_32 || s.op2_32, bits = wide ? 64n : 32n, mask = wide ? M64 : M32;
    // (64 bits always: a 16 × 16 bits' product's RES2 and RES3 its sign's, or 0)
    if (s.mode < 2) {
      s.res = BigInt.asUintN(64, product);
      s.c = s.mode === 1 && product < 0n ? 1 : 0;
      s.sumext = s.c ? 0xffff : 0;
    } else {
      // (MAC and MACS: the product added to the result, its width's; the carry out of it MPYC)
      const acc = s.res & mask, sum = acc + BigInt.asUintN(Number(bits), product);
      s.c = sum > mask ? 1 : 0;
      const r = sum & mask;
      s.res = s.mode === 3 ? BigInt.asUintN(64, BigInt.asIntN(Number(bits), r)) : r;
      s.sumext = s.mode === 3 ? (BigInt.asIntN(Number(bits), r) < 0n ? 0xffff : 0) : s.c;
    }
  };
  const reg = (off, read, write) => cpu.bus.attach(BASE + off, { read, write, reset: () => {} });
  for (const [off, mode, part] of OP1) {
    reg(off, () => (part === 'H' ? s.hi : s.lo), (v, mask) => {
      s.mode = mode;
      if (part === 'H') { s.hi = half(v, mask); s.op1_32 = true; } else { s.lo = half(v, mask); s.op1_32 = false; }
    });
  }
  reg(0x08, () => s.op2lo, (v, mask) => { s.op2lo = half(v, mask); s.op2_32 = false; s.pending = false; multiply(); });
  reg(0x20, () => s.op2lo, (v, mask) => { s.op2lo = half(v, mask); s.op2_32 = true; s.pending = true; multiply(); });
  reg(0x22, () => s.op2hi, (v, mask) => { if (!s.pending) return; s.op2hi = half(v, mask); s.pending = false; multiply(); });
  // the result's words (RESLO RES0's, RESHI RES1's): written, a MAC's starting sum
  const word = (i) => Number((s.res >> BigInt(16 * i)) & 0xffffn);
  const setWord = (i, v, mask) => {
    const w = BigInt((word(i) & ~mask) | (v & mask)), sh = BigInt(16 * i);
    s.res = (s.res & ~(0xffffn << sh)) | (w << sh);
  };
  for (const [off, i] of [[0x0a, 0], [0x0c, 1], [0x24, 0], [0x26, 1], [0x28, 2], [0x2a, 3]]) reg(off, () => word(i), (v, mask) => setWord(i, v, mask));
  reg(0x0e, () => s.sumext, () => {});
  reg(0x2c, () => (s.ctl & 0x030c) | (s.op2_32 ? 0x80 : 0) | (s.op1_32 ? 0x40 : 0) | (s.mode << 4) | s.c, (v, mask) => {
    const w = (((s.ctl | (s.op2_32 ? 0x80 : 0) | (s.op1_32 ? 0x40 : 0) | (s.mode << 4) | s.c) & ~mask) | (v & mask)) & 0x03fd;
    s.ctl = w & 0x030c;
    s.op2_32 = !!(w & 0x80);
    s.op1_32 = !!(w & 0x40);
    s.mode = (w >> 4) & 3;
    s.c = w & 1;
  });
  const api = {
    reset() { Object.assign(s, { lo: 0, hi: 0, op1_32: false, mode: 0, op2lo: 0, op2hi: 0, op2_32: false, res: 0n, sumext: 0, c: 0, ctl: 0, pending: false }); },
  };
  cpu.mpy32 = api;
  return api;
}
