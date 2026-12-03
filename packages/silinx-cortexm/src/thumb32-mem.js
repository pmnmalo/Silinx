// silinx-cortexm - the 32-bit loads and stores (#6647), as the ARMv7-M Architecture Reference Manual (DDI 0403E)
// groups them: load and store multiple (LDM, LDMDB, STM, STMDB, PUSH.W and POP.W among them: A5.3.5); load and store
// dual, exclusive, table branch (LDRD, STRD, LDREX, STREX and their byte and halfword forms, TBB, TBH: A5.3.6); load
// and store single (LDR, LDRB, LDRH, LDRSB, LDRSH, STR, STRB, STRH, with a 12-bit offset, an 8-bit one indexed before
// or after with its writeback, a shifted register, the literal; PLD and PLI as hints: A5.3.7-A5.3.10). Each returns its
// cycles (the TRM's: a load or a store 2, a multiple 1 + N, a load of the PC adds the refill).
import { signExtend } from './alu.js';
import { undefined32 } from './faults.js';
import { acquireRelease, testTarget } from './v8m.js';

/** LDM, LDMDB, STM, STMDB (POP.W, PUSH.W): hw1[8:7] 01 increment after, 10 decrement before. */
export function loadStoreMultiple(cpu, hw1, hw2) {
  const op = (hw1 >>> 7) & 3, w = (hw1 >>> 5) & 1, rn = hw1 & 15;
  if ((op !== 1 && op !== 2) || rn === 15 || (hw2 & 0x2000)) throw undefined32(hw1, hw2);
  const db = op === 2;
  if (hw1 & 0x10) {
    if ((hw2 & 0xc000) === 0xc000 || !(hw2 & 0xdfff)) throw undefined32(hw1, hw2);
    return cpu.loadMultiple(rn, hw2, w && !(hw2 & (1 << rn)), db);
  }
  if (hw2 & 0x8000 || !hw2) throw undefined32(hw1, hw2);
  return cpu.storeMultiple(rn, hw2, !!w, db);
}

/** LDRD, STRD; LDREX, STREX (B, H); TBB, TBH; ARMv8-M's SG, TT, the load-acquires and store-releases. */
export function loadStoreDual(cpu, hw1, hw2) {
  if (cpu.v8 && hw1 === 0xe97f && hw2 === 0xe97f) return 1;   // SG: a NOP in the Secure state
  const p = (hw1 >>> 8) & 1, u = (hw1 >>> 7) & 1, w = (hw1 >>> 5) & 1, load = (hw1 >>> 4) & 1, rn = hw1 & 15;
  const rt = hw2 >>> 12;
  if (p || w) {
    const rt2 = (hw2 >>> 8) & 15, imm = (hw2 & 0xff) << 2;
    const base = rn === 15 ? (cpu.pc + 4) & ~3 : cpu.r[rn];
    if (rn === 15 && (w || !load)) throw undefined32(hw1, hw2);
    const offset = (u ? base + imm : base - imm) >>> 0;
    const address = p ? offset : base >>> 0;
    if (w && rn === 13) cpu.spCheck(offset);
    if (load) {
      const a = cpu.loadAligned(address, 4), b = cpu.loadAligned(address + 4, 4);
      cpu.r[rt] = a;
      cpu.r[rt2] = b;
    } else {
      cpu.storeAligned(address, 4, cpu.r[rt]);
      cpu.storeAligned(address + 4, 4, cpu.r[rt2]);
    }
    if (w) cpu.write(rn, offset);
    return 3;
  }
  if (!u) {   // LDREX, STREX: [Rn, #imm8 * 4]; TT (STREX's Rt 15)
    if (cpu.v8 && !load && rt === 15 && (hw2 & 0x3f) === 0) return testTarget(cpu, hw1, hw2);
    const address = (cpu.r[rn] + ((hw2 & 0xff) << 2)) >>> 0;
    if (load) return exclusiveLoad(cpu, rt, address, 4);
    return exclusiveStore(cpu, (hw2 >>> 8) & 15, rt, address, 4);
  }
  const op3 = (hw2 >>> 4) & 15;
  if (load && op3 < 2) {   // TBB, TBH
    if (cpu.inIt() && !cpu.lastInIt()) throw undefined32(hw1, hw2);
    const base = cpu.reg(rn), index = cpu.r[hw2 & 15];
    const halfwords = op3 ? cpu.load((base + (index << 1)) >>> 0, 2) : cpu.load((base + index) >>> 0, 1);
    cpu.branch(cpu.pc + 4 + 2 * halfwords);
    return 2 + cpu.refill;
  }
  if (op3 === 4 || op3 === 5) {
    const size = op3 === 4 ? 1 : 2;
    if (load) return exclusiveLoad(cpu, rt, cpu.r[rn], size);
    return exclusiveStore(cpu, hw2 & 15, rt, cpu.r[rn], size);
  }
  if (op3 >= 8) return acquireRelease(cpu, hw1, hw2);
  throw undefined32(hw1, hw2);
}

// the local exclusive monitor: LDREX opens it on its address, STREX writes (Rd 0) only while it is open there, and
// closes it (as CLREX, an exception's entry and return do); LDAEX and STLEX the same (v8m.js)
export function exclusiveLoad(cpu, rt, address, size) {
  cpu.r[rt] = cpu.loadAligned(address, size);
  cpu.monitor = address;
  return 2;
}

export function exclusiveStore(cpu, rd, rt, address, size) {
  if (address & (size - 1)) throw cpu.unaligned(address);
  const ok = cpu.monitor === address;
  if (ok) cpu.storeAligned(address, size, cpu.r[rt]);
  cpu.monitor = null;
  cpu.r[rd] = ok ? 0 : 1;
  return 2;
}

/** LDR, LDRB, LDRH, LDRSB, LDRSH, STR, STRB, STRH and the hints: hw1 = 1111100 S U size(2) L Rn. */
export function loadStoreSingle(cpu, hw1, hw2) {
  const signed = (hw1 >>> 8) & 1, imm12Form = (hw1 >>> 7) & 1, sizeBits = (hw1 >>> 5) & 3, load = (hw1 >>> 4) & 1;
  const rn = hw1 & 15, rt = hw2 >>> 12;
  if (sizeBits === 3 || (signed && (!load || sizeBits === 2))) throw undefined32(hw1, hw2);
  const size = 1 << sizeBits;
  let address, writeback = null;
  if (rn === 15) {
    if (!load) throw undefined32(hw1, hw2);
    const base = (cpu.pc + 4) & ~3, imm = hw2 & 0xfff;
    address = (imm12Form ? base + imm : base - imm) >>> 0;
  } else if (imm12Form) {
    address = (cpu.r[rn] + (hw2 & 0xfff)) >>> 0;
  } else if (hw2 & 0x0800) {
    const p = (hw2 >>> 10) & 1, u = (hw2 >>> 9) & 1, w = (hw2 >>> 8) & 1, imm = hw2 & 0xff;
    if (!p && !w) throw undefined32(hw1, hw2);
    const offset = (u ? cpu.r[rn] + imm : cpu.r[rn] - imm) >>> 0;
    address = p ? offset : cpu.r[rn];
    if (w) writeback = offset;
  } else if ((hw2 & 0x0fc0) === 0) {
    address = (cpu.r[rn] + (cpu.r[hw2 & 15] << ((hw2 >>> 4) & 3))) >>> 0;
  } else throw undefined32(hw1, hw2);
  if (load && rt === 15 && size < 4) return 1;   // PLD, PLI
  if (writeback !== null && rn === 13) cpu.spCheck(writeback);
  if (!load) {
    cpu.store(address, size, cpu.r[rt]);
    if (writeback !== null) cpu.write(rn, writeback);
    return 2;
  }
  let v = cpu.load(address, size);
  if (signed) v = signExtend(v, 8 * size);
  if (writeback !== null) cpu.write(rn, writeback);
  if (rt === 15) { cpu.bxWrite(v); return 2 + cpu.refill; }
  cpu.write(rt, v);
  return 2;
}
