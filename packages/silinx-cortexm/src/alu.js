// silinx-cortexm - the arithmetic the instructions share (#6647): AddWithCarry, the shifts with their carry out,
// ThumbExpandImm_C, DecodeImmShift and the conditions, as the ARMv7-M Architecture Reference Manual (DDI 0403E) writes
// them in its pseudocode (A2.2, A2.3, A5.3.2, A7.3). The values are unsigned 32-bit numbers; the carry and overflow out
// of the last operation are left in `out` (no object made per instruction).

export const out = { c: 0, v: 0 };

/** x + y + carry, its carry and overflow in out.c, out.v (AddWithCarry). */
export function addWithCarry(x, y, carry) {
  const u = x + y + carry;
  const r = u >>> 0;
  out.c = u > 0xffffffff ? 1 : 0;
  out.v = ((~(x ^ y) & (x ^ r)) >>> 31) & 1;
  return r;
}

// the shift types (DecodeImmShift's SRType)
export const LSL = 0, LSR = 1, ASR = 2, ROR = 3, RRX = 4;

/** (type, amount) of an immediate shift's two bits and five (DecodeImmShift): LSR and ASR #0 are #32, ROR #0 is RRX. */
export function decodeImmShift(type, imm5) {
  switch (type) {
    case 0: return [LSL, imm5];
    case 1: return [LSR, imm5 || 32];
    case 2: return [ASR, imm5 || 32];
    default: return imm5 ? [ROR, imm5] : [RRX, 1];
  }
}

/** value shifted (Shift_C), its carry out in out.c; amount 0 leaves both as they are. The register-specified shifts'
 *  amounts go up to 255. */
export function shiftC(value, type, amount, carryIn) {
  out.c = carryIn;
  if (amount === 0 && type !== RRX) return value >>> 0;
  switch (type) {
    case LSL:
      if (amount >= 32) { out.c = amount === 32 ? value & 1 : 0; return 0; }
      out.c = (value >>> (32 - amount)) & 1;
      return (value << amount) >>> 0;
    case LSR:
      if (amount >= 32) { out.c = amount === 32 ? value >>> 31 : 0; return 0; }
      out.c = (value >>> (amount - 1)) & 1;
      return value >>> amount;
    case ASR:
      if (amount >= 32) { out.c = value >>> 31; return (value >> 31) >>> 0; }
      out.c = ((value | 0) >> (amount - 1)) & 1;
      return ((value | 0) >> amount) >>> 0;
    case ROR: {
      const n = amount & 31;
      const r = n ? ((value >>> n) | (value << (32 - n))) >>> 0 : value >>> 0;
      out.c = r >>> 31;
      return r;
    }
    default:   // RRX
      out.c = value & 1;
      return ((carryIn << 31) | (value >>> 1)) >>> 0;
  }
}

/** A modified immediate's 32-bit value (ThumbExpandImm_C), its carry out in out.c; null when UNPREDICTABLE (a
 *  replicated pattern of a zero byte). */
export function thumbExpandImmC(imm12, carryIn) {
  out.c = carryIn;
  if ((imm12 >>> 10) === 0) {
    const b = imm12 & 0xff;
    switch ((imm12 >>> 8) & 3) {
      case 0: return b;
      case 1: return b ? (b << 16 | b) >>> 0 : null;
      case 2: return b ? (b << 24 | b << 8) >>> 0 : null;
      default: return b ? (b << 24 | b << 16 | b << 8 | b) >>> 0 : null;
    }
  }
  const n = imm12 >>> 7;
  const r = ((0x80 | (imm12 & 0x7f)) >>> n | (0x80 | (imm12 & 0x7f)) << (32 - n)) >>> 0;
  out.c = r >>> 31;
  return r;
}

/** Whether condition `cond` (0-15) holds on the flags (ConditionPassed's table, A7.3). */
export function conditionHolds(cond, n, z, c, v) {
  let r;
  switch (cond >>> 1) {
    case 0: r = z; break;
    case 1: r = c; break;
    case 2: r = n; break;
    case 3: r = v; break;
    case 4: r = c && !z; break;
    case 5: r = n === v; break;
    case 6: r = !z && n === v; break;
    default: return true;   // AL (and 0b1111, as AL)
  }
  return (cond & 1) ? !r : !!r;
}

/** value's `bits` low bits sign-extended. */
export const signExtend = (value, bits) => (value << (32 - bits)) >> (32 - bits);

/** Signed saturation of a (JavaScript) integer to n bits (SignedSatQ): [result, saturated]. */
export function signedSat(x, n) {
  const max = 2 ** (n - 1) - 1, min = -(2 ** (n - 1));
  if (x > max) return [max >>> 0, true];
  if (x < min) return [min >>> 0, true];
  return [x >>> 0, false];
}

/** Unsigned saturation of a (JavaScript) integer to n bits (UnsignedSatQ): [result, saturated]. */
export function unsignedSat(x, n) {
  const max = 2 ** n - 1;
  if (x > max) return [max >>> 0, true];
  if (x < 0) return [0, true];
  return [x >>> 0, false];
}
