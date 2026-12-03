// silinx-msp430 - the addressing modes (#6648): an instruction's source and destination resolved to an operand, read
// and written by its size (8, 16 or 20 bits). SLAU144 §3.3 and SLAU445 §4.4: register, indexed x(Rn), symbolic
// (x(PC)), absolute (&ADDR, x(SR)), indirect @Rn, indirect autoincrement @Rn+, immediate (@PC+), and the constant
// generators R2 and R3 (0, 1, 2, 4, 8, -1).
//
// An operand: { kind, reg } (a register), { kind, addr } (memory), { kind, value } (a constant or an immediate);
// kind is the cycle tables' (cycles.js): reg, ind, inc, imm, idx, sym, abs.

import { SR_MASK } from './devices.js';

export const PC = 0, SP = 1, SR = 2, CG = 3;
export const MASK = { 8: 0xff, 16: 0xffff, 20: 0xfffff };
const sext16 = (w) => (w & 0x8000 ? w - 0x10000 : w);

/**
 * The source operand of mode As on register reg. hi: the extension word's bits 19:16 for its index, immediate or
 * address (null with no extension word). The index or immediate word is fetched here, and @Rn+ increments here.
 */
export function source(cpu, reg, as, size, hi = null) {
  if (reg === CG) return { kind: 'reg', value: [0, 1, 2, MASK[size]][as] };
  if (reg === SR && as >= 2) return { kind: 'reg', value: as === 2 ? 4 : 8 };
  if (reg === PC && as === 3) {
    const w = cpu.fetch();
    return { kind: 'imm', value: hi === null ? w : (hi << 16) | w };
  }
  return operand(cpu, reg, as, size, hi);
}

/** The destination operand of mode Ad (0 register, 1 indexed / symbolic / absolute). */
export function destination(cpu, reg, ad, size, hi = null) {
  return operand(cpu, reg, ad, size, hi);
}

function operand(cpu, reg, mode, size, hi) {
  if (mode === 0) return { kind: 'reg', reg };
  if (mode === 1) {
    const at = cpu.r[PC];
    const w = cpu.fetch();
    if (reg === SR) return { kind: 'abs', addr: hi === null ? w : (hi << 16) | w };
    const base = reg === PC ? at : cpu.r[reg];
    return { kind: reg === PC ? 'sym' : 'idx', addr: indexed(cpu, base, w, hi, reg === PC) };
  }
  const addr = cpu.r[reg];
  if (mode === 3) cpu.r[reg] = (addr + (size === 20 ? 4 : size === 8 && reg !== SP ? 1 : 2)) & cpu.amask;
  return { kind: mode === 2 ? 'ind' : 'inc', addr };
}

/** An indexed operand's address (SLAU445 §4.4.2-4.4.3): with an extension word, the base plus the 20-bit index; an
 *  MSP430 instruction's, the 16-bit index signed, its result in the lower 64 KB when the base is (bits 19:16 of a
 *  symbolic one from the PC). */
function indexed(cpu, base, w, hi, symbolic) {
  if (!cpu.x) return (base + w) & 0xffff;
  if (hi !== null) return (base + ((hi << 16) | w)) & 0xfffff;
  if (!symbolic && base <= 0xffff) return (base + w) & 0xffff;
  return (base + sext16(w)) & 0xfffff;
}

/** An operand's value, size bits. */
export function read(cpu, op, size) {
  if (op.value !== undefined) return op.value & MASK[size];
  if (op.reg !== undefined) return cpu.r[op.reg] & MASK[size];
  if (size === 8) return cpu.bus.read8(op.addr);
  if (size === 16) return cpu.bus.read16(op.addr);
  return cpu.bus.read20(op.addr);
}

/**
 * An operand written. A register keeps the result's bits only (a byte's write clears bits 19:8 of it, a word's bits
 * 19:16); R3 and a constant are not written; SR keeps its own bits. With word20 a word written to a register keeps
 * bits 19:16 as given (SXT's and SWPBX.A's register modes).
 */
export function write(cpu, op, size, value) {
  if (op.value !== undefined) return;
  if (op.reg !== undefined) {
    if (op.reg === CG) return;
    if (op.reg === SR) { cpu.r[SR] = value & SR_MASK; return; }
    cpu.r[op.reg] = (op.reg === PC ? value & ~1 : value) & (cpu.x ? MASK[size] : MASK[size] & 0xffff);
    return;
  }
  if (size === 8) cpu.bus.write8(op.addr, value);
  else if (size === 16) cpu.bus.write16(op.addr, value);
  else cpu.bus.write20(op.addr, value);
}

/** A destination's kind for the cycle tables: reg, pc or mem. */
export const dstKind = (op) => (op.reg === undefined ? 'mem' : op.reg === PC ? 'pc' : 'reg');
