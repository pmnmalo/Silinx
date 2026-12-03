// silinx-msp430 - the MSP430 instructions (#6648): Format I (two operands), Format II (one operand) and the jumps,
// with or without the MSP430X's extension word before them (SLAU445 §4.5.2): its data length (A/L with the
// instruction's B/W), its operands' bits 19:16, or, in register mode, its repetitions and its ZC (the carry taken as 0).
// Each returns the instruction's cycles (cycles.js).

import { C, SR_MASK } from './devices.js';
import { PC, SP, SR, source, destination, read, write, dstKind } from './operands.js';
import { setFlags, format1, rotateRight, swapBytes, signExtend } from './alu.js';
import { format1Cycles, format2Cycles, JUMP_CYCLES, RETI_CYCLES } from './cycles.js';

const FORMAT1 = [null, null, null, null, 'MOV', 'ADD', 'ADDC', 'SUBC', 'SUB', 'CMP', 'DADD', 'BIT', 'BIC', 'BIS', 'XOR', 'AND'];
const FORMAT2 = ['RRC', 'SWPB', 'RRA', 'SXT', 'PUSH', 'CALL'];
const USES_CARRY = new Set(['ADDC', 'SUBC', 'DADD']);

/** The extension word decoded: { size, regMode fields (zc, n / nReg), hiSrc, hiDst } for the instruction op. */
function extension(ext, op, regMode) {
  const al = (ext >> 6) & 1, bw = (op >> 6) & 1;
  const size = al ? (bw ? 8 : 16) : bw ? 20 : 0;   // (0: A/L 0 and B/W 0, SWPBX.A's and SXTX.A's)
  if (regMode) return { size, zc: !!(ext & 0x100), nReg: ext & 0x80 ? ext & 0xf : null, n: (ext & 0xf) + 1, hiSrc: null, hiDst: null };
  return { size, zc: false, nReg: null, n: 1, hiSrc: (ext >> 7) & 0xf, hiDst: ext & 0xf };
}

const repeats = (cpu, e) => (e.nReg === null ? e.n : (cpu.r[e.nReg] & 0xf) + 1);

/** A Format I instruction (opcode 0x4000-0xFFFF); ext: its extension word or null. */
export function execFormat1(cpu, op, ext) {
  const name = FORMAT1[op >> 12];
  const sreg = (op >> 8) & 0xf, ad = (op >> 7) & 1, as = (op >> 4) & 3, dreg = op & 0xf;
  const e = ext === null ? null : extension(ext, op, as === 0 && ad === 0);
  const size = e ? e.size || 16 : op & 0x40 ? 8 : 16;
  const n = e && as === 0 && ad === 0 ? repeats(cpu, e) : 1;
  const src = source(cpu, sreg, as, size, e?.hiSrc ?? null);
  const dst = destination(cpu, dreg, ad, size, e?.hiDst ?? null);
  for (let i = 0; i < n; i++) {
    const s = read(cpu, src, size), d = name === 'MOV' ? 0 : read(cpu, dst, size);
    const carry = e?.zc || !(cpu.r[SR] & C) ? 0 : 1;
    const r = format1(name, d, s, USES_CARRY.has(name) ? carry : 0, size);
    const flags = setFlags(cpu.r[SR], r.flags);
    if (r.write) write(cpu, dst, size, r.value);
    // (a result written to SR is SR's; the flags of an operation on another destination are set after it)
    if (!(r.write && dst.reg === SR)) cpu.r[SR] = flags & SR_MASK;
  }
  return format1Cycles(name, src.kind, dstKind(dst), { cpu: cpu.kind, ext: !!e, size, n });
}

/** A Format II instruction (0x1000-0x12FF, RETI 0x1300). */
export function execFormat2(cpu, op, ext) {
  if (op === 0x1300) return reti(cpu);
  const name = FORMAT2[(op >> 7) & 7];
  if (!name) return cpu.illegal(op);
  const as = (op >> 4) & 3, reg = op & 0xf;
  const e = ext === null ? null : extension(ext, op, as === 0);
  if (e && name === 'CALL') return cpu.illegal(op);
  // SWPB and SXT have no byte form: B/W 1 is illegal; with an extension word A/L 0 B/W 0 is their .A
  const word = name === 'SWPB' || name === 'SXT';
  const size = e ? e.size || (word ? 20 : 16) : op & 0x40 && !word ? 8 : 16;
  const n = e && as === 0 ? repeats(cpu, e) : 1;
  // (the operand is As's, the constant generators included: RRC, RRA, SWPB and SXT write it back, @Rn+ incremented)
  const opnd = source(cpu, reg, as, size, e?.hiDst ?? null);
  const kind = opnd.kind;
  const cyc = { cpu: cpu.kind, ext: !!e, size, n, spIndexed: reg === SP && as === 1 };
  switch (name) {
    case 'RRC': case 'RRA':
      for (let i = 0; i < n; i++) {
        const carry = name === 'RRC' && !e?.zc && cpu.r[SR] & C ? 1 : 0;
        const r = rotateRight(read(cpu, opnd, size), name === 'RRA', carry, size);
        write(cpu, opnd, size, r.value);
        cpu.r[SR] = setFlags(cpu.r[SR], r.flags);
      }
      break;
    case 'SWPB': {
      const reg20 = opnd.reg !== undefined && cpu.x;
      const v = read(cpu, opnd, reg20 ? 20 : size);
      write(cpu, opnd, reg20 ? 20 : size, swapBytes(v, size === 20));
      break;
    }
    case 'SXT': {
      // register mode: the sign into bits 19:8 on the MSP430X (SLAU445 SXT, SXTX)
      const reg20 = opnd.reg !== undefined && cpu.x;
      const r = signExtend(read(cpu, opnd, size), reg20 ? 20 : size, size);
      write(cpu, opnd, reg20 ? 20 : size, r.value);
      cpu.r[SR] = setFlags(cpu.r[SR], r.flags);
      break;
    }
    case 'PUSH': {
      const v = read(cpu, opnd, size);
      if (size === 20) cpu.push20(v);
      else { cpu.r[SP] = (cpu.r[SP] - 2) & cpu.amask; write(cpu, { addr: cpu.r[SP] }, size, v); }
      break;
    }
    case 'CALL': {
      const to = read(cpu, opnd, 16);
      cpu.push16(cpu.r[PC]);
      cpu.r[PC] = to & 0xfffe;
      break;
    }
    default: break;
  }
  return format2Cycles(name === 'RRC' || name === 'RRA' || word ? 'shift' : name, kind, cyc);
}

/** RETI: SR then PC from the stack; the MSP430X's PC bits 19:16 from the SR word's bits 15:12. */
function reti(cpu) {
  const sr = cpu.pop16();
  const pc = cpu.pop16();
  cpu.r[SR] = sr & SR_MASK;
  cpu.r[PC] = (cpu.x ? ((sr & 0xf000) << 4) | pc : pc) & 0xffffe;
  return RETI_CYCLES;
}

/** A jump (0x2000-0x3FFF): its condition on the SR, its signed 10-bit word offset from the next instruction. */
export function execJump(cpu, op) {
  const sr = cpu.r[SR], c = sr & 1, z = (sr >> 1) & 1, n = (sr >> 2) & 1, v = (sr >> 8) & 1;
  const take = [!z, z, !c, c, n, !(n ^ v), n ^ v, true][(op >> 10) & 7];
  if (take) {
    const off = op & 0x200 ? (op & 0x3ff) - 0x400 : op & 0x3ff;
    cpu.r[PC] = (cpu.r[PC] + 2 * off) & cpu.amask;
  }
  return JUMP_CYCLES;
}
