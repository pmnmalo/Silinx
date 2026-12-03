// silinx-msp430 - the arithmetic and logic of the instructions (#6648) and their status bits, as the instruction set's
// descriptions give them (SLAU144 §3.4.6, SLAU445 §4.6): on 8, 16 or 20 bits, the status bits from the operation's
// own size (N its most significant bit, C its carry out, V its signed overflow).

import { C, Z, N, V } from './devices.js';
import { MASK } from './operands.js';

const MSB = { 8: 0x80, 16: 0x8000, 20: 0x80000 };

/** The SR with N, Z, C and V set from flags ({ n, z, c, v }: a flag left undefined keeps its bit). */
export function setFlags(sr, { n, z, c, v }) {
  if (n !== undefined) sr = n ? sr | N : sr & ~N;
  if (z !== undefined) sr = z ? sr | Z : sr & ~Z;
  if (c !== undefined) sr = c ? sr | C : sr & ~C;
  if (v !== undefined) sr = v ? sr | V : sr & ~V;
  return sr;
}

/** dst + src + carry: { value, flags }. */
export function add(dst, src, carry, size) {
  const m = MASK[size], sum = dst + src + carry, value = sum & m;
  return { value, flags: { n: value & MSB[size], z: value === 0, c: sum > m, v: ~(dst ^ src) & (dst ^ value) & MSB[size] } };
}

/** The decimal (BCD) dst + src + carry, digit by digit; V is undefined (kept). */
function dadd(dst, src, carry, size) {
  let value = 0, c = carry;
  for (let sh = 0; sh < size; sh += 4) {
    let d = ((dst >> sh) & 0xf) + ((src >> sh) & 0xf) + c;
    c = d > 9 ? 1 : 0;
    if (c) d -= 10;
    value |= (d & 0xf) << sh;
  }
  return { value, flags: { n: value & MSB[size], z: value === 0, c: !!c } };
}

/** The Format I operation op on dst and src with the carry in: { value, flags, write } (write: whether dst is
 *  written: not by CMP or BIT). */
export function format1(op, dst, src, carry, size) {
  const m = MASK[size], msb = MSB[size];
  const logic = (value, v) => ({ value, flags: { n: value & msb, z: value === 0, c: value !== 0, v }, write: true });
  switch (op) {
    case 'MOV': return { value: src, flags: {}, write: true };
    case 'ADD': return { ...add(dst, src, 0, size), write: true };
    case 'ADDC': return { ...add(dst, src, carry, size), write: true };
    case 'SUB': return { ...add(dst, ~src & m, 1, size), write: true };
    case 'SUBC': return { ...add(dst, ~src & m, carry, size), write: true };
    case 'CMP': return { ...add(dst, ~src & m, 1, size), write: false };
    case 'DADD': return { ...dadd(dst, src, carry, size), write: true };
    case 'BIT': return { ...logic(dst & src, false), write: false };
    case 'BIC': return { value: dst & ~src & m, flags: {}, write: true };
    case 'BIS': return { value: dst | src, flags: {}, write: true };
    case 'XOR': return logic(dst ^ src, (dst & msb) && (src & msb));
    case 'AND': return logic(dst & src, false);
    default: throw new Error(`no Format I operation ${op}`);
  }
}

/** RRC (through the carry, carry the carry in) and RRA (arithmetic) on v. */
export function rotateRight(v, arithmetic, carry, size) {
  const msb = MSB[size];
  const value = (v >>> 1) | (arithmetic ? v & msb : carry ? msb : 0);
  return { value, flags: { n: value & msb, z: value === 0, c: v & 1, v: false } };
}

/** The bytes of v's low word swapped; bits 19:16 kept when keepHigh (SWPBX.A), else cleared. */
export const swapBytes = (v, keepHigh) => (keepHigh ? v & 0xf0000 : 0) | ((v & 0xff) << 8) | ((v >> 8) & 0xff);

/** v's low byte sign-extended to size bits; the flags of its result on flagSize bits. */
export function signExtend(v, size, flagSize = size) {
  const value = v & 0x80 ? (v | ~0xff) & MASK[size] : v & 0xff;
  const f = value & MASK[flagSize];
  return { value, flags: { n: f & MSB[flagSize], z: f === 0, c: f !== 0, v: false } };
}
