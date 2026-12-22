// silinx-cortexa - the arithmetic the A32 instructions share (#4690): AddWithCarry, the shifts with their carry out,
// ARMExpandImm_C, the conditions and the 64-bit products, the functions the ARM Architecture Reference Manual, ARMv7-A and
// ARMv7-R edition, defines (DDI 0406C: A2.2.1, A5.2.4, A8.3, A8.4.3). AddWithCarry, the shifts and ARMExpandImm_C were
// compared with Arm's pseudocode (DDI 0597, the AArch32 state of Armv8-A). The values are unsigned 32-bit numbers; the
// carry and overflow out of the last operation are left in `out` (no object made per instruction).

export const out = { c: 0, v: 0 };

/** x + y + carry, its carry and overflow in out.c, out.v (AddWithCarry). */
export function addWithCarry(x, y, carry) {
  const u = x + y + carry, r = u >>> 0;
  out.c = u > 0xffffffff ? 1 : 0;
  out.v = ((~(x ^ y) & (x ^ r)) >>> 31) & 1;
  return r;
}

/** value shifted by an immediate (DecodeImmShift, Shift_C): type 0 LSL, 1 LSR, 2 ASR, 3 ROR; LSR and ASR #0 are #32,
 *  ROR #0 is RRX. Its carry out in out.c. */
export function shiftImm(value, type, imm5, carryIn) {
  if (imm5) return shiftReg(value, type, imm5, carryIn);
  switch (type) {
    case 0: out.c = carryIn; return value;
    case 1: out.c = value >>> 31; return 0;
    case 2: out.c = value >>> 31; return (value >> 31) >>> 0;
    default: out.c = value & 1; return ((carryIn << 31) | (value >>> 1)) >>> 0;
  }
}

/** value shifted by `amount` (0-255, a register's low byte): 0 leaves the value and the carry as they are. */
export function shiftReg(value, type, amount, carryIn) {
  if (amount === 0) { out.c = carryIn; return value; }
  switch (type) {
    case 0:
      if (amount >= 32) { out.c = amount === 32 ? value & 1 : 0; return 0; }
      out.c = (value >>> (32 - amount)) & 1;
      return (value << amount) >>> 0;
    case 1:
      if (amount >= 32) { out.c = amount === 32 ? value >>> 31 : 0; return 0; }
      out.c = (value >>> (amount - 1)) & 1;
      return value >>> amount;
    case 2:
      if (amount >= 32) { out.c = value >>> 31; return (value >> 31) >>> 0; }
      out.c = (value >>> (amount - 1)) & 1;
      return (value >> amount) >>> 0;
    default: {
      const r = ror(value, amount & 31);
      out.c = r >>> 31;
      return r;
    }
  }
}

/** value rotated right by n (0-31). */
export const ror = (value, n) => (n ? ((value >>> n) | (value << (32 - n))) >>> 0 : value >>> 0);

/** A modified immediate's 32-bit value (ARMExpandImm_C): 8 bits rotated right by twice 4 bits; its carry in out.c. */
export function expandImm(imm12, carryIn) {
  const n = (imm12 >>> 8) * 2, r = ror(imm12 & 0xff, n);
  out.c = n ? r >>> 31 : carryIn;
  return r;
}

/** Whether condition `cond` (0-14) holds on the flags (ConditionPassed, A8.3). */
export function conditionHolds(cond, n, z, c, v) {
  let r;
  switch (cond >>> 1) {
    case 0: r = z === 1; break;
    case 1: r = c === 1; break;
    case 2: r = n === 1; break;
    case 3: r = v === 1; break;
    case 4: r = c === 1 && z === 0; break;
    case 5: r = n === v; break;
    case 6: r = z === 0 && n === v; break;
    default: return true;
  }
  return cond & 1 ? !r : r;
}

/** The high word of the unsigned product a × b. */
export function umulh(a, b) {
  const al = a & 0xffff, ah = a >>> 16, bl = b & 0xffff, bh = b >>> 16;
  const m = ah * bl + Math.floor(al * bl / 65536), k = al * bh + (m % 65536);
  return (ah * bh + Math.floor(m / 65536) + Math.floor(k / 65536)) >>> 0;
}

/** The high word of the signed product of the words a × b. */
export const smulh = (a, b) => (umulh(a >>> 0, b >>> 0) - (a >> 31 ? b >>> 0 : 0) - (b >> 31 ? a >>> 0 : 0)) >>> 0;
