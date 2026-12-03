// silinx-msp430 - the instructions' cycles (#6648), MCLK's, by their format and their operands' addressing modes:
// the MSP430 CPU's by SLAU144 §3.4.4 (tables 3-14 to 3-16), the CPUXv2's by SLAU445 §4.5.1 and §4.5.2 (tables 4-8
// to 4-10 and 4-17 to 4-19).
//
// An operand's kind: reg (a register, or a constant of the constant generators), ind (@Rn), inc (@Rn+), imm (#N),
// idx (x(Rn)), sym (EDE, x(PC)), abs (&EDE); a destination's: reg, pc, mem.

export const INTERRUPT_CYCLES = 6;
export const RETI_CYCLES = 5;
export const RESET_CYCLES = 4;
export const JUMP_CYCLES = 2;

const memo = (k) => (k === 'sym' || k === 'abs' ? 'idx' : k);

// Format I: source kind -> [Rm, PC, memory]
const FORMAT1 = {
  MSP430: { reg: [1, 2, 4], ind: [2, 2, 5], inc: [2, 3, 5], imm: [2, 3, 5], idx: [3, 3, 6] },
  MSP430X: { reg: [1, 3, 4], ind: [2, 4, 5], inc: [2, 4, 5], imm: [2, 3, 5], idx: [3, 5, 6] },
};
// the extended Format I (table 4-18): source kind -> [[Rm, PC, memory] .B/.W, [Rm, PC, memory] .A]
const FORMAT1X = {
  reg: [[2, 4, 5], [2, 4, 7]], ind: [[3, 5, 6], [4, 6, 9]], inc: [[3, 5, 6], [4, 6, 9]],
  imm: [[3, 4, 6], [3, 4, 8]], idx: [[4, 6, 7], [5, 7, 10]],
};
const DST = { reg: 0, pc: 1, mem: 2 };
const MOV_BIT_CMP = new Set(['MOV', 'BIT', 'CMP']);
const MOV_ADD_SUB = new Set(['MOV', 'ADD', 'SUB']);

/** A Format I instruction's cycles: op its mnemonic (MOV, ADD…), src and dst their kinds, cpu MSP430 or MSP430X,
 *  ext whether an extension word precedes it, size 8, 16 or 20, n its repetitions (an extended register mode's). */
export function format1Cycles(op, src, dst, { cpu = 'MSP430', ext = false, size = 16, n = 1 } = {}) {
  const s = memo(src), d = DST[dst];
  if (!ext) {
    let c = FORMAT1[cpu][s][d];
    if (cpu === 'MSP430X' && d === 2 && MOV_BIT_CMP.has(op)) c -= 1;    // table 4-10's note
    return c;
  }
  if (s === 'reg' && d === 0) return n + 1;                             // table 4-18's note 1: n + 1
  let c = FORMAT1X[s][size === 20 ? 1 : 0][d];
  if (d === 2 && MOV_BIT_CMP.has(op)) c -= size === 20 ? 2 : 1;         // notes 2 and 3
  if (d === 1 && s !== 'reg' && s !== 'ind' && s !== 'inc' && MOV_ADD_SUB.has(op)) c -= 1;   // note 4
  return c;
}

// Format II: [Rn, @Rn, @Rn+, #N, x(Rn), EDE, &EDE] per instruction group
const KINDS = ['reg', 'ind', 'inc', 'imm', 'idx', 'sym', 'abs'];
const FORMAT2 = {
  MSP430: { shift: [1, 3, 3, 1, 4, 4, 4], PUSH: [3, 4, 5, 4, 5, 5, 5], CALL: [4, 4, 5, 5, 5, 5, 5] },
  MSP430X: { shift: [1, 3, 3, 1, 4, 4, 4], PUSH: [3, 3, 3, 3, 4, 4, 4], CALL: [4, 4, 4, 4, 5, 5, 6] },
};
// the extended Format II (table 4-17), .B/.W and .A; RRAX's and RRCX's Rn is 1 + n
const FORMAT2X = {
  shift: [[1, 4, 4, 1, 5, 5, 5], [1, 6, 6, 1, 7, 7, 7]],
  PUSH: [[4, 4, 4, 4, 5, 5, 5], [5, 6, 6, 5, 7, 7, 7]],
};

/** A Format II instruction's cycles: op RRC, RRA, SWPB, SXT, PUSH or CALL; kind its operand's; spIndexed whether it is
 *  x(SP) (table 4-17's note: one more for PUSHX and CALLA). */
export function format2Cycles(op, kind, { cpu = 'MSP430', ext = false, size = 16, n = 1, spIndexed = false } = {}) {
  const group = op === 'PUSH' || op === 'CALL' ? op : 'shift';
  const i = KINDS.indexOf(kind);
  if (!ext) return FORMAT2[cpu][group][i];
  if (group === 'shift' && kind === 'reg') return 1 + n;
  return FORMAT2X[group][size === 20 ? 1 : 0][i] + (group === 'PUSH' && spIndexed && kind === 'idx' ? 1 : 0);
}

/** CALLA's cycles (table 4-17). */
export function callaCycles(kind, spIndexed = false) {
  return { reg: 5, ind: 6, inc: 6, imm: 5, idx: 5 + (spIndexed ? 1 : 0), sym: 7, abs: 7 }[kind];
}

/** PUSHM's and POPM's (2 + n, 2 + 2n for .A), RRCM's, RRAM's, RLAM's and RRUM's (n). */
export const pushmCycles = (n, a) => 2 + (a ? 2 * n : n);
export const rrmCycles = (n) => n;

/** An address instruction's cycles (table 4-19): op MOVA or CMPA / ADDA / SUBA, src its kind, dst reg, pc or mem. */
export function addressCycles(op, src, dst) {
  const d = DST[dst];
  if (op !== 'MOVA') return src === 'imm' ? 3 : [1, 3][d];
  const s = memo(src);
  return { reg: [1, 3, 4], ind: [3, 5], inc: [3, 5], imm: [2, 3], idx: [4, 6] }[s][d];
}
