// silinx-pic24 - the PIC32MX's MIPS16e instructions (#5506): the 16-bit ones, the EXTEND prefix that widens an immediate,
// and the 32-bit JAL and JALX. Eight registers have a 3-bit name (r16, r17, r2 to r7); T, the comparisons' register, is
// r24. JAL, JALX, JR and JALR have a delay slot; the branches and the compact jumps (JRC, JALRC) have none.

import { Trap, BP } from './cpu.js';
import { multiply, divide, reserved } from './exec.js';

const REG = [16, 17, 2, 3, 4, 5, 6, 7];
const SP = 29, RA = 31, T = 24;
const s8 = (v) => (v << 24) >> 24;
const hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

/** The instruction whose first halfword is `op`. */
export function exec16(cpu, op) {
  const { pc } = cpu;
  if (op >>> 11 === 0x1e) {
    const second = cpu.fetch((pc + 2) >>> 0, 2);
    cpu.npc = (pc + 4) >>> 0;
    run(cpu, second, op & 0x7ff);
    return;
  }
  if (op >>> 11 === 0x03) {                                                              // JAL, JALX: the target's bits 20-16, then 25-21
    const low = cpu.fetch((pc + 2) >>> 0, 2), index = ((op & 31) << 21) | (((op >> 5) & 31) << 16) | low;
    cpu.npc = (pc + 4) >>> 0;
    cpu.r[RA] = (pc + 6) | 1;
    cpu.branch(((pc + 4) & 0xf0000000) | (index << 2), op & 0x400 ? 0 : 1);
    return;
  }
  cpu.npc = (pc + 2) >>> 0;
  run(cpu, op, null);
}

/** `x`: EXTEND's 11 bits, null without it. */
function run(cpu, op, x) {
  const r = cpu.r, rx = REG[(op >> 8) & 7], ry = REG[(op >> 5) & 7], f = op & 31;
  const bad = () => reserved(x === null ? `0x${hex(op)} (MIPS16e)` : `0x${hex(0xf000 | x)} 0x${hex(op)} (MIPS16e)`);
  // the extended immediate, 16 bits: EXTEND's low 5 the top, its next 6, the instruction's 5
  const wide = x === null ? 0 : ((x & 31) << 11) | (x & 0x7e0) | f, swide = (wide << 16) >> 16;
  const off = (scale) => (x === null ? (op & 0xff) << scale : swide);                    // an unsigned 8-bit offset
  const off5 = (scale) => (x === null ? f << scale : swide);
  // the address PC-relative instructions count from: the jump's, in its delay slot
  const base = () => (cpu.slot ? cpu.branchPc : cpu.pc) & ~3;
  const go = (yes, short) => { if (yes) cpu.jumpNow(cpu.npc + 2 * (x === null ? short : swide)); };
  switch (op >>> 11) {
    case 0x00: r[rx] = r[SP] + off(2); break;                                            // ADDIU rx, sp
    case 0x01: r[rx] = base() + off(2); break;                                           // ADDIU rx, pc
    case 0x02: go(true, (op << 21) >> 21); break;                                        // B
    case 0x04: go(r[rx] === 0, s8(op)); break;                                           // BEQZ
    case 0x05: go(r[rx] !== 0, s8(op)); break;                                           // BNEZ
    case 0x06: {                                                                         // SLL, SRL, SRA
      const n = x === null ? ((op >> 2) & 7) || 8 : (x >> 6) & 31, v = r[ry];
      if ((op & 3) === 1) throw bad();
      r[rx] = (op & 3) === 0 ? v << n : (op & 3) === 2 ? v >>> n : v >> n;
      break;
    }
    case 0x08: {                                                                         // ADDIU ry, rx
      if (op & 16) throw bad();
      const k = x === null ? ((op & 15) << 28) >> 28 : ((((x & 15) << 11) | (x & 0x7f0) | (op & 15)) << 17) >> 17;
      r[ry] = r[rx] + k;
      break;
    }
    case 0x09: r[rx] += x === null ? s8(op) : swide; break;                              // ADDIU rx
    case 0x0a: r[T] = r[rx] < (x === null ? op & 0xff : swide) ? 1 : 0; break;           // SLTI
    case 0x0b: r[T] = (r[rx] >>> 0) < (x === null ? op & 0xff : swide >>> 0) ? 1 : 0; break;   // SLTIU
    case 0x0c: i8(cpu, op, x, { r, wide, swide, go, bad }); break;
    case 0x0d: r[rx] = x === null ? op & 0xff : wide; break;                             // LI
    case 0x0e: r[T] = r[rx] ^ (x === null ? op & 0xff : wide); break;                    // CMPI
    case 0x10: r[ry] = (cpu.load(r[rx] + off5(0), 1) << 24) >> 24; break;                // LB
    case 0x11: r[ry] = (cpu.load(r[rx] + off5(1), 2) << 16) >> 16; break;                // LH
    case 0x12: r[rx] = cpu.load(r[SP] + off(2), 4); break;                               // LW rx, sp
    case 0x13: r[ry] = cpu.load(r[rx] + off5(2), 4); break;                              // LW
    case 0x14: r[ry] = cpu.load(r[rx] + off5(0), 1); break;                              // LBU
    case 0x15: r[ry] = cpu.load(r[rx] + off5(1), 2); break;                              // LHU
    case 0x16: r[rx] = cpu.load(base() + off(2), 4); break;                              // LW rx, pc
    case 0x18: cpu.store(r[rx] + off5(0), 1, r[ry] & 0xff); break;                       // SB
    case 0x19: cpu.store(r[rx] + off5(1), 2, r[ry] & 0xffff); break;                     // SH
    case 0x1a: cpu.store(r[SP] + off(2), 4, r[rx]); break;                               // SW rx, sp
    case 0x1b: cpu.store(r[rx] + off5(2), 4, r[ry]); break;                              // SW
    case 0x1c: {                                                                         // ADDU, SUBU
      if (x !== null || !(op & 1)) throw bad();
      r[REG[(op >> 2) & 7]] = op & 2 ? r[rx] - r[ry] : r[rx] + r[ry];
      break;
    }
    case 0x1d: if (x !== null) throw bad(); rr(cpu, op, r, rx, ry, bad); break;
    default: throw bad();                                                                // (the 64-bit ones)
  }
}

function i8(cpu, op, x, { r, wide, swide, go, bad }) {
  switch ((op >> 8) & 7) {
    case 0: go(r[T] === 0, s8(op)); break;                                               // BTEQZ
    case 1: go(r[T] !== 0, s8(op)); break;                                               // BTNEZ
    case 2: cpu.store(r[SP] + (x === null ? (op & 0xff) << 2 : swide), 4, r[RA]); break; // SW ra, sp
    case 3: r[SP] += x === null ? s8(op) * 8 : swide; break;                             // ADDIU sp
    case 4: saveRestore(cpu, op, x, bad); break;
    case 5: if (x !== null) throw bad(); r[((op >> 5) & 7) | (op & 0x18)] = r[REG[op & 7]]; break;   // MOVE r32, rz
    case 7: if (x !== null) throw bad(); r[REG[(op >> 5) & 7]] = r[op & 31]; break;      // MOVE ry, r32
    default: throw bad();
  }
}

/** SAVE's and RESTORE's extended form's a0-a3 by its 4 bits: how many are arguments (saved in the caller's frame), how many,
 *  from a3 down, statics (saved in this one). */
const AREGS = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0], [1, 1], [1, 2], [1, 3], [2, 0], [2, 1], [2, 2], [0, 4], [3, 0], [3, 1], [4, 0], null];

function saveRestore(cpu, op, x, bad) {
  const r = cpu.r, save = (op & 0x80) !== 0, low = op & 15;
  const args = x === null ? [0, 0] : AREGS[x & 15];
  if (!args) throw bad();
  const frame = x === null ? (low || 16) * 8 : ((x & 0xf0) | low) * 8, more = x === null ? 0 : (x >> 8) & 7;
  const list = [];
  if (op & 0x40) list.push(RA);
  for (let i = more; i >= 1; i--) list.push(i === 7 ? 30 : 17 + i);                      // s8, then s7 down to s2
  if (op & 0x10) list.push(17);
  if (op & 0x20) list.push(16);
  for (let i = 0; i < args[1]; i++) list.push(7 - i);
  const top = save ? r[SP] : r[SP] + frame;
  if (save) for (let i = 0; i < args[0]; i++) cpu.store(top + 4 * i, 4, r[4 + i]);
  const values = [];
  list.forEach((n, i) => { const a = top - 4 * (i + 1); if (save) cpu.store(a, 4, r[n]); else values.push(cpu.load(a, 4)); });
  values.forEach((v, i) => { r[list[i]] = v; });                                         // (none changed by one that raises)
  r[SP] = save ? r[SP] - frame : top;
  cpu.cyc += Math.max(0, list.length + (save ? args[0] : 0) - 1);
}

function rr(cpu, op, r, rx, ry, bad) {
  const sub = (op >> 5) & 7;
  switch (op & 31) {
    case 0x00: {
      if (sub === 3 || sub === 7) throw bad();
      const to = r[sub & 1 ? RA : rx], compact = (sub & 4) !== 0;                        // JR rx, JR ra, JALR, JRC rx, JRC ra, JALRC
      if ((sub & 1) && (op >> 8) & 7) throw bad();
      if (sub & 2) r[RA] = (cpu.pc + (compact ? 2 : 4)) | 1;
      cpu.jumpTo(to, compact);
      break;
    }
    case 0x01: cpu.breakpoint(); break;                                                  // SDBBP
    case 0x02: r[T] = r[rx] < r[ry] ? 1 : 0; break;                                      // SLT
    case 0x03: r[T] = (r[rx] >>> 0) < (r[ry] >>> 0) ? 1 : 0; break;                      // SLTU
    case 0x04: r[ry] = r[ry] << (r[rx] & 31); break;                                     // SLLV
    case 0x05: throw new Trap(BP);
    case 0x06: r[ry] = r[ry] >>> (r[rx] & 31); break;                                    // SRLV
    case 0x07: r[ry] = r[ry] >> (r[rx] & 31); break;                                     // SRAV
    case 0x0a: r[T] = r[rx] ^ r[ry]; break;                                              // CMP
    case 0x0b: r[rx] = -r[ry]; break;                                                    // NEG
    case 0x0c: r[rx] &= r[ry]; break;
    case 0x0d: r[rx] |= r[ry]; break;
    case 0x0e: r[rx] ^= r[ry]; break;
    case 0x0f: r[rx] = ~r[ry]; break;                                                    // NOT
    case 0x10: if (sub) throw bad(); cpu.mduWait(); r[rx] = cpu.hi; break;               // MFHI
    case 0x12: if (sub) throw bad(); cpu.mduWait(); r[rx] = cpu.lo; break;               // MFLO
    case 0x11:
      if (sub === 0) r[rx] &= 0xff;                                                      // ZEB
      else if (sub === 1) r[rx] &= 0xffff;                                               // ZEH
      else if (sub === 4) r[rx] = s8(r[rx]);                                             // SEB
      else if (sub === 5) r[rx] = (r[rx] << 16) >> 16;                                   // SEH
      else throw bad();
      break;
    case 0x18: multiply(cpu, r[rx], r[ry], true); break;
    case 0x19: multiply(cpu, r[rx], r[ry], false); break;
    case 0x1a: divide(cpu, r[rx], r[ry], true); break;
    case 0x1b: divide(cpu, r[rx], r[ry], false); break;
    default: throw bad();
  }
}
