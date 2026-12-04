// silinx-cortexm - the coprocessor space (#6647, phase 3): the Cortex-M4F's FPU instructions (CP10 and CP11; the
// ARMv7-M ARM's A6, single precision only: a double-precision computation is undefined, its transfers of D registers
// are not, #7151), decoded and run on fpu.js's arithmetic:
//   - data processing: VMLA, VMLS, VNMLA, VNMLS, VMUL, VNMUL, VADD, VSUB, VDIV, VFMA, VFMS, VFNMA, VFNMS, VMOV (immediate,
//     register), VABS, VNEG, VSQRT, VCMP, VCMPE, VCVT (to and from integers, rounded toward zero or as FPSCR says;
//     to and from fixed point; VCVTB and VCVTT, half precision);
//   - transfers: VMOV between a core register and an S register, or two and two; VMRS (APSR_nzcv too), VMSR;
//   - loads and stores: VLDR, VSTR, VLDM, VSTM, VPUSH, VPOP.
// The Cortex-M33's FPv5-SP additions (VSEL, VMAXNM, VRINT…, VCVTA…: #7038) are fpv5.js's.
// Executing one needs CPACR's CP10 access (privileged, or full), else a NOCP UsageFault; it sets CONTROL.FPCA (and
// ARMv8-M's SFPA), so the next exception stacks the FPU's registers too (exceptions.js). Its cycles are the
// Cortex-M4's: 1, a multiply-accumulate 3, VDIV and VSQRT 14, a load or store 2, a multiple 1 + N.
import { Fault, NOCP, undefined32, h4 } from './faults.js';
import { expandImm } from './fpu.js';
import { fpv5, vrint } from './fpv5.js';

const nocp = (hw1, hw2, why) => new Fault('usage', NOCP, `${why} 0x${h4(hw1)} 0x${h4(hw2)}`);

/** A coprocessor instruction (hw1 = 111x11…): the FPU's, a part's coprocessor's (cpu.coprocessors[n]: (cpu, hw1,
 *  hw2) -> its cycles, null for an instruction it has not; the RP2350's GPIO coprocessor), or a NOCP UsageFault. Its
 *  cycles. */
export function coprocessor(cpu, hw1, hw2) {
  const cp = (hw2 >>> 8) & 15, own = cp < 8 ? cpu.coprocessors?.[cp] : null;
  if (own) {
    const access = (cpu.scs.cpacr >>> (2 * cp)) & 3;
    if (access === 0 || access === 2 || (access === 1 && !cpu.privileged())) throw nocp(hw1, hw2, `a coprocessor instruction with CP${cp} off (SCB->CPACR)`);
    const cycles = own(cpu, hw1, hw2);
    if (cycles === null) throw undefined32(hw1, hw2, `an instruction CP${cp} has not`);
    return cycles;
  }
  const fpu = cpu.fpu;
  if (((hw2 >>> 9) & 7) !== 5) throw nocp(hw1, hw2, 'a coprocessor instruction (no coprocessor but the FPU\'s CP10 and CP11)');
  if (!fpu) throw nocp(hw1, hw2, `a floating-point instruction, but the ${cpu.core === 'cortex-m3' ? 'Cortex-M3' : 'core'} has no FPU`);
  const access = (cpu.scs.cpacr >>> 20) & 3;
  if (access === 0 || access === 2 || (access === 1 && !cpu.privileged())) {
    throw nocp(hw1, hw2, 'a floating-point instruction with the FPU off (SCB->CPACR\'s CP10 and CP11)');
  }
  if ((hw1 & 0x1000) && !cpu.timing.fpv5) throw undefined32(hw1, hw2);   // (CDP2, LDC2…: none)
  cpu.control |= cpu.v8 ? 12 : 4;   // CONTROL.FPCA (and SFPA)
  if (hw1 & 0x1000) return fpv5(cpu, hw1, hw2);
  if ((hw1 & 0x0e00) === 0x0c00) return loadStore(cpu, hw1, hw2);
  if ((hw1 & 0x0f00) === 0x0e00) return (hw2 & 0x10) ? transfer(cpu, hw1, hw2) : dataProcessing(cpu, hw1, hw2);
  throw undefined32(hw1, hw2);
}

const sd = (hw1, hw2) => (((hw2 >>> 12) & 15) << 1) | ((hw1 >>> 6) & 1);
const sn = (hw1, hw2) => ((hw1 & 15) << 1) | ((hw2 >>> 7) & 1);
const sm = (hw2) => ((hw2 & 15) << 1) | ((hw2 >>> 5) & 1);

function dataProcessing(cpu, hw1, hw2) {
  if (hw2 & 0x100) throw undefined32(hw1, hw2, 'a double-precision instruction (the FPv4-SP has single precision only)');
  const f = cpu.fpu, s = f.s;
  const d = sd(hw1, hw2), n = sn(hw1, hw2), m = sm(hw2), op = (hw2 >>> 6) & 1;
  const opc1 = ((hw1 >>> 5) & 4) | ((hw1 >>> 4) & 3);
  const neg = (b) => (b ^ 0x80000000) >>> 0;
  switch (opc1) {
    case 0: { const p = f.binary('mul', s[n], s[m]); s[d] = f.binary('add', s[d], op ? neg(p) : p); return 3; }   // VMLA, VMLS
    case 1: { const p = f.binary('mul', s[n], s[m]); s[d] = f.binary('add', neg(s[d]), op ? neg(p) : p); return 3; }   // VNMLS, VNMLA
    case 2: { const p = f.binary('mul', s[n], s[m]); s[d] = op ? neg(p) : p; return 1; }   // VMUL, VNMUL
    case 3: s[d] = f.binary(op ? 'sub' : 'add', s[n], s[m]); return 1;   // VADD, VSUB
    case 4: if (op) break; s[d] = f.binary('div', s[n], s[m]); return 14;
    case 5: s[d] = f.fused(neg(s[d]), op ? neg(s[n]) : s[n], s[m]); return 3;   // VFNMS, VFNMA
    case 6: s[d] = f.fused(s[d], op ? neg(s[n]) : s[n], s[m]); return 3;        // VFMA, VFMS
    case 7: return other(cpu, hw1, hw2, d, m);
    default: break;
  }
  throw undefined32(hw1, hw2);
}

// VMOV (immediate, register), VABS, VNEG, VSQRT, VCMP, VCVT…
function other(cpu, hw1, hw2, d, m) {
  const f = cpu.fpu, s = f.s, opc2 = hw1 & 15, opc3 = (hw2 >>> 6) & 3;
  if (!(opc3 & 1)) { s[d] = expandImm(((hw1 & 15) << 4) | (hw2 & 15)); return 1; }
  const t = (hw2 >>> 7) & 1;
  switch (opc2) {
    case 0: s[d] = t ? s[m] & 0x7fffffff : s[m]; return 1;                // VMOV, VABS
    case 1: s[d] = t ? f.sqrt(s[m]) : (s[m] ^ 0x80000000) >>> 0; return t ? 14 : 1;   // VNEG, VSQRT
    case 2: case 3: {                                                       // VCVTB, VCVTT
      const shift = t ? 16 : 0;
      if (opc2 === 2) s[d] = f.fromHalf((s[m] >>> shift) & 0xffff);
      else s[d] = ((s[d] & ~(0xffff << shift)) | (f.toHalf(s[m]) << shift)) >>> 0;
      return 1;
    }
    case 4: case 5: f.compare(s[d], opc2 === 5 ? 0 : s[m], t); return 1;   // VCMP, VCMPE (with zero)
    case 8: s[d] = f.fromInt(s[m], t === 1); return 1;                      // VCVT.F32.S32 / .U32
    case 12: case 13: s[d] = f.toInt(s[m], opc2 === 13, t === 1); return 1; // VCVT(R).U32 / .S32.F32
    case 6: case 7: { const c = vrint(cpu, opc2, t, d, m); if (c === null) break; return c; }   // VRINTR, VRINTZ, VRINTX
    case 10: case 11: case 14: case 15: {                                  // VCVT with fixed point
      const toFixed = (opc2 & 4) !== 0, unsigned = (opc2 & 1) === 1, size = t ? 32 : 16;
      const imm5 = ((hw2 & 15) << 1) | ((hw2 >>> 5) & 1), fbits = size - imm5;
      if (fbits < 0) throw undefined32(hw1, hw2);
      s[d] = toFixed ? f.toFixed(s[d], fbits, size, unsigned) : f.fromFixed(s[d], fbits, size, unsigned);
      return 1;
    }
    default: break;
  }
  throw undefined32(hw1, hw2);
}

// VMOV (a core register and an S register), VMRS, VMSR
function transfer(cpu, hw1, hw2) {
  const f = cpu.fpu, rt = hw2 >>> 12;
  if ((hw1 & 0xffef) === 0xeee1 && (hw2 & 0x0fff) === 0x0a10) {
    if (hw1 & 0x10) {   // VMRS
      if (rt === 15) cpu.apsr = (cpu.apsr & 0x0fffffff) | (f.fpscr & 0xf0000000);
      else cpu.r[rt] = f.fpscr;
    } else f.fpscr = cpu.r[rt] & 0xf7c0009f;   // VMSR
    return 1;
  }
  if ((hw1 & 0xffe0) === 0xee00 && (hw2 & 0x0f7f) === 0x0a10) {
    const n = sn(hw1, hw2);
    if (hw1 & 0x10) { if (rt === 15 || rt === 13) throw undefined32(hw1, hw2); cpu.r[rt] = f.s[n]; } else f.s[n] = cpu.r[rt];
    return 1;
  }
  throw undefined32(hw1, hw2, 'a floating-point transfer not of the FPv4-SP');
}

// VLDR, VSTR, VLDM, VSTM, VPUSH, VPOP; VMOV between two core registers and two S registers or a D register. The
// transfers of D registers (D0-D15: S0-S31 two by two) are the single-precision FPUs' too, data moved, not computed
// (GCC's VPUSH {d8-d15} of the registers a function keeps)
function loadStore(cpu, hw1, hw2) {
  const f = cpu.fpu, p = (hw1 >>> 8) & 1, u = (hw1 >>> 7) & 1, w = (hw1 >>> 5) & 1, load = (hw1 >>> 4) & 1, rn = hw1 & 15;
  const dbl = (hw2 & 0x100) !== 0, words = dbl ? 2 : 1;
  const d = dbl ? 2 * ((((hw1 >>> 6) & 1) << 4) | (hw2 >>> 12)) : sd(hw1, hw2), imm = (hw2 & 0xff) << 2;
  if ((hw1 & 0x01e0) === 0x0040) {   // VMOV two core registers and Sm, Sm+1 (or Dm)
    const m = dbl ? 2 * ((((hw2 >>> 5) & 1) << 4) | (hw2 & 15)) : sm(hw2), rt2 = hw1 & 15, rt = hw2 >>> 12;
    if (m >= 31) throw undefined32(hw1, hw2);
    if (load) { cpu.r[rt] = f.s[m]; cpu.r[rt2] = f.s[m + 1]; } else { f.s[m] = cpu.r[rt]; f.s[m + 1] = cpu.r[rt2]; }
    return 2;
  }
  if (d + words > 32) throw undefined32(hw1, hw2);
  if (p && !w) {   // VLDR, VSTR
    const base = rn === 15 ? (cpu.pc + 4) & ~3 : cpu.r[rn];
    const address = (u ? base + imm : base - imm) >>> 0;
    for (let i = 0; i < words; i++) {
      if (load) f.s[d + i] = cpu.loadAligned(address + 4 * i, 4); else cpu.storeAligned(address + 4 * i, 4, f.s[d + i]);
    }
    return 1 + words;
  }
  // VLDM, VSTM (increment after, or decrement before with writeback): imm8 words from Sd (D registers: two each)
  const count = hw2 & 0xff;
  if ((p && (u || !w)) || (!p && !u) || !count || (dbl && (count & 1)) || d + count > 32 || rn === 15) throw undefined32(hw1, hw2);
  const base = cpu.r[rn];
  if (w && rn === 13) cpu.spCheck(p ? base - 4 * count : base + 4 * count);
  let address = (p ? base - 4 * count : base) >>> 0;
  for (let i = 0; i < count; i++, address = (address + 4) >>> 0) {
    if (load) f.s[d + i] = cpu.loadAligned(address, 4); else cpu.storeAligned(address, 4, f.s[d + i]);
  }
  if (w) cpu.write(rn, p ? base - 4 * count : base + 4 * count);
  return 1 + count;
}
