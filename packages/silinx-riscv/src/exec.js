// silinx-riscv - the instructions (#9232): RV32I, the M and A extensions, Zicsr and Zifencei, each a 32-bit word (a
// 16-bit one expanded first: compressed.js). exec(cpu, w) runs one at cpu.pc and gives its cycles (cpu.timing's); it
// sets cpu.next when the program goes elsewhere, and throws a Trap for an exception, the registers and the memory then
// as they were before the instruction. The encodings are the Unprivileged Architecture's "RV32/64G Instruction Set
// Listings"; one that is not there, or of an extension the core has not, is an illegal instruction.
import { Trap, ILLEGAL, BREAKPOINT, ECALL_U, ECALL_M } from './traps.js';
import { mulhu, mulh, mulhsu, div, divu, rem, remu } from './alu.js';
import { atomic } from './atomic.js';

/** What an instruction was, for a performance counter (csr.js, the ESP32-C3's mpcer). */
export const EV_LOAD = 1, EV_STORE = 2, EV_JUMP = 4, EV_BRANCH = 8, EV_TAKEN = 16;

const word = (w) => `0x${(w >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

/** An illegal instruction at the PC: mtval its bits, as they are in the memory. */
export const illegal = (cpu, why = '') => {
  const bits = cpu.fetched;
  return new Trap(ILLEGAL, bits, `illegal instruction ${(bits & 3) === 3 ? word(bits) : `0x${bits.toString(16).toUpperCase().padStart(4, '0')}`}${why}`);
};

const immB = (w) => ((w >> 31) << 12) | ((w << 4) & 0x800) | ((w >>> 20) & 0x7e0) | ((w >>> 7) & 0x1e);
const immJ = (w) => ((w >> 31) << 20) | (w & 0xff000) | ((w >>> 9) & 0x800) | ((w >>> 20) & 0x7fe);

export function exec(cpu, w) {
  const x = cpu.x, rd = (w >>> 7) & 31, f3 = (w >>> 12) & 7, rs1 = (w >>> 15) & 31, t = cpu.timing;
  switch (w & 0x7f) {
    case 0x13: {   // OP-IMM
      const v = opImm(cpu, w, f3, x[rs1], w >> 20);
      if (rd) x[rd] = v;
      return 1;
    }
    case 0x33: return op(cpu, w, rd, f3, x[rs1], x[(w >>> 20) & 31]);
    case 0x03: {   // LOAD
      const a = x[rs1] + (w >> 20);
      let v;
      switch (f3) {
        case 0: v = cpu.load(a, 1) << 24 >> 24; break;
        case 1: v = cpu.load(a, 2) << 16 >> 16; break;
        case 2: v = cpu.load(a, 4); break;
        case 4: v = cpu.load(a, 1); break;
        case 5: v = cpu.load(a, 2); break;
        default: throw illegal(cpu);
      }
      if (rd) x[rd] = v;
      cpu.event = EV_LOAD;
      return t.load;
    }
    case 0x23: {   // STORE
      if (f3 > 2) throw illegal(cpu);
      cpu.store(x[rs1] + ((w >> 25) << 5 | rd), 1 << f3, x[(w >>> 20) & 31]);
      cpu.event = EV_STORE;
      return t.store;
    }
    case 0x63: {   // BRANCH
      const a = x[rs1], b = x[(w >>> 20) & 31];
      let taken;
      switch (f3) {
        case 0: taken = a === b; break;
        case 1: taken = a !== b; break;
        case 4: taken = a < b; break;
        case 5: taken = a >= b; break;
        case 6: taken = a >>> 0 < b >>> 0; break;
        case 7: taken = a >>> 0 >= b >>> 0; break;
        default: throw illegal(cpu);
      }
      if (!taken) { cpu.event = EV_BRANCH; return 1; }
      cpu.next = (cpu.pc + immB(w)) >>> 0;
      cpu.event = EV_BRANCH | EV_TAKEN;
      return t.jump;
    }
    case 0x37: if (rd) x[rd] = w & 0xfffff000; return 1;              // LUI
    case 0x17: if (rd) x[rd] = cpu.pc + (w & 0xfffff000); return 1;   // AUIPC
    case 0x6f: {   // JAL
      const link = cpu.next;
      cpu.next = (cpu.pc + immJ(w)) >>> 0;
      if (rd) x[rd] = link;
      cpu.event = EV_JUMP;
      return t.jump;
    }
    case 0x67: {   // JALR: the target's bit 0 cleared; rs1 read before rd is written
      if (f3) throw illegal(cpu);
      const link = cpu.next;
      cpu.next = ((x[rs1] + (w >> 20)) & ~1) >>> 0;
      if (rd) x[rd] = link;
      cpu.event = EV_JUMP;
      return t.jump;
    }
    case 0x0f:   // FENCE and FENCE.I: one hart, its memory in order and no cache modelled; their other fields ignored
      if (f3 > 1) throw illegal(cpu);
      return 1;
    case 0x73: return f3 ? csrOp(cpu, w, rd, f3, rs1) : system(cpu, w);
    case 0x2f:
      if (!cpu.isa.a || f3 !== 2) throw illegal(cpu);
      return atomic(cpu, w, rd, rs1);
    default: throw illegal(cpu);
  }
}

function opImm(cpu, w, f3, a, imm) {
  switch (f3) {
    case 0: return a + imm;
    case 2: return a < imm ? 1 : 0;
    case 3: return a >>> 0 < imm >>> 0 ? 1 : 0;
    case 4: return a ^ imm;
    case 6: return a | imm;
    case 7: return a & imm;
    case 1:
      if (w >>> 25) throw illegal(cpu);
      return a << (imm & 31);
    default:
      if (w >>> 25 === 0) return a >>> (imm & 31);
      if (w >>> 25 === 0x20) return a >> (imm & 31);
      throw illegal(cpu);
  }
}

function op(cpu, w, rd, f3, a, b) {
  let v, cycles = 1;
  switch (((w >>> 25) << 3) | f3) {
    case 0: v = a + b; break;
    case 0x100: v = a - b; break;
    case 1: v = a << (b & 31); break;
    case 2: v = a < b ? 1 : 0; break;
    case 3: v = a >>> 0 < b >>> 0 ? 1 : 0; break;
    case 4: v = a ^ b; break;
    case 5: v = a >>> (b & 31); break;
    case 0x105: v = a >> (b & 31); break;
    case 6: v = a | b; break;
    case 7: v = a & b; break;
    // the M extension
    case 8: v = Math.imul(a, b); cycles = cpu.timing.mul; break;
    case 9: v = mulh(a, b); cycles = cpu.timing.mul; break;
    case 10: v = mulhsu(a, b); cycles = cpu.timing.mul; break;
    case 11: v = mulhu(a, b); cycles = cpu.timing.mul; break;
    case 12: v = div(a, b); cycles = cpu.timing.div; break;
    case 13: v = divu(a, b); cycles = cpu.timing.div; break;
    case 14: v = rem(a, b); cycles = cpu.timing.div; break;
    case 15: v = remu(a, b); cycles = cpu.timing.div; break;
    default: throw illegal(cpu);
  }
  if (rd) cpu.x[rd] = v;
  return cycles;
}

/** CSRRW, CSRRS, CSRRC and their immediate forms: no read for a CSRRW to x0, no write for a CSRRS or a CSRRC of x0
 *  (or of an immediate of 0). */
function csrOp(cpu, w, rd, f3, rs1) {
  if (f3 === 4) throw illegal(cpu);
  const n = w >>> 20, kind = f3 & 3, v = f3 & 4 ? rs1 : cpu.x[rs1];
  const writes = kind === 1 || rs1 !== 0;
  const csr = cpu.csrs.access(n, writes);
  if (!csr) throw illegal(cpu, ` (${cpu.csrs.why(n, writes)})`);
  const old = kind === 1 && !rd ? 0 : csr.get();
  if (writes) csr.set(kind === 1 ? v : kind === 2 ? old | v : old & ~v);
  if (rd) cpu.x[rd] = old;
  return 1;
}

function system(cpu, w) {
  switch (w >>> 0) {
    case 0x00000073: throw new Trap(cpu.mode === 3 ? ECALL_M : ECALL_U);
    case 0x00100073: throw new Trap(BREAKPOINT);
    case 0x30200073:   // MRET
      if (cpu.mode !== 3) throw illegal(cpu, ' (MRET in user mode)');
      cpu.trapReturn();
      return cpu.timing.jump;
    case 0x10500073:   // WFI
      if (cpu.mode !== 3 && cpu.tw) throw illegal(cpu, ' (WFI in user mode with mstatus.TW set)');
      cpu.sleeping = true;
      return 1;
    default: throw illegal(cpu);
  }
}
