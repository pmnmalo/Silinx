// silinx-cortexm - the Cortex-M33's FPv5-SP additions to the FPU's instructions (#7038; ARMv8-M ARM, DDI 0553, C2.4),
// single precision, on fpu.js's arithmetic:
//   - in the unconditional space (hw1 = 1111 1110 …, not in an IT block's condition): VSEL (EQ, VS, GE, GT on APSR's
//     flags), VMAXNM, VMINNM, VRINTA, VRINTN, VRINTP, VRINTM (to an integral value: ties away, ties to even, towards
//     +∞, towards -∞), VCVTA, VCVTN, VCVTP, VCVTM (to a signed or unsigned integer, rounded so);
//   - in the FPU's other data processing (fpu-exec.js): VRINTR (FPSCR's rounding), VRINTZ (towards zero), VRINTX
//     (FPSCR's, IXC when inexact).
// None raises IXC but VRINTX and VCVT…'s; each takes a cycle (the Cortex-M33's).
import { undefined32 } from './faults.js';
import { ROUNDING } from './fpu.js';
import { conditionHolds } from './alu.js';

const sd = (hw1, hw2) => (((hw2 >>> 12) & 15) << 1) | ((hw1 >>> 6) & 1);
const sn = (hw1, hw2) => ((hw1 & 15) << 1) | ((hw2 >>> 7) & 1);
const sm = (hw2) => ((hw2 & 15) << 1) | ((hw2 >>> 5) & 1);

// RM (hw1[1:0]): A, N, P, M
const RM = [ROUNDING.away, ROUNDING.nearest, ROUNDING.plus, ROUNDING.minus];
// VSEL's cc (hw1[5:4]): EQ, VS, GE, GT (as the condition codes 0, 6, 10, 12)
const VSEL = [0, 6, 10, 12];

/** An FPv5 instruction of the unconditional space (hw1 = 1111 1110 …, hw2 = … 101 sz … 0 …): its cycles. */
export function fpv5(cpu, hw1, hw2) {
  if ((hw1 & 0xff00) !== 0xfe00 || ((hw2 >>> 9) & 7) !== 5 || (hw2 & 0x10)) throw undefined32(hw1, hw2);
  if (hw2 & 0x100) throw undefined32(hw1, hw2, 'a double-precision instruction (the FPv5-SP has single precision only)');
  const f = cpu.fpu, s = f.s, d = sd(hw1, hw2), m = sm(hw2);
  if (!(hw1 & 0x80)) {   // VSEL
    if (hw2 & 0x40) throw undefined32(hw1, hw2);
    const cond = VSEL[(hw1 >>> 4) & 3];
    s[d] = conditionHolds(cond, cpu.n, cpu.z, cpu.c, cpu.v) ? s[sn(hw1, hw2)] : s[m];
    return 1;
  }
  if ((hw1 & 0xffb0) === 0xfe80) {   // VMAXNM, VMINNM
    s[d] = f.maxNum(s[sn(hw1, hw2)], s[m], (hw2 & 0x40) !== 0);
    return 1;
  }
  if ((hw1 & 0xffbc) === 0xfeb8 && (hw2 & 0xc0) === 0x40) {   // VRINTA, VRINTN, VRINTP, VRINTM
    s[d] = f.roundInt(s[m], RM[hw1 & 3]);
    return 1;
  }
  if ((hw1 & 0xffbc) === 0xfebc && (hw2 & 0x40)) {   // VCVTA, VCVTN, VCVTP, VCVTM (to S32 with hw2[7], else U32)
    s[d] = f.toInt(s[m], (hw2 & 0x80) !== 0, false, RM[hw1 & 3]);
    return 1;
  }
  throw undefined32(hw1, hw2);
}

/** VRINTR, VRINTZ (opc2 6, t 0 or 1) and VRINTX (opc2 7, t 0): Sd = Sm rounded to an integral value; null for another. */
export function vrint(cpu, opc2, t, d, m) {
  if (!cpu.timing.fpv5 || (opc2 === 7 && t)) return null;
  const f = cpu.fpu;
  f.s[d] = opc2 === 7 ? f.roundInt(f.s[m], f.mode, true) : f.roundInt(f.s[m], t ? ROUNDING.zero : f.mode);
  return 1;
}
