// silinx-cortexa - the system control coprocessor, CP15 (#4690; DDI 0406C B3.17, the Cortex-A9 Technical Reference
// Manual, DDI 0388, chapter 4): the registers a bare-metal program's start needs. The caches, the branch predictor and
// the TLBs are not modelled, so their maintenance and their enables do nothing; what would change what the program sees
// (the MMU on, exceptions with big-endian data) stops the run, as a register the engine does not have does.
import { hex, undefinedInstruction, unpredictable, unsupported } from './stops.js';

const key = (opc1, crn, crm, opc2) => (opc1 << 12) | (crn << 8) | (crm << 4) | opc2;

// SCTLR's bits
const M = 1, SW = 1 << 10, V = 1 << 13, VE = 1 << 24, EE = 1 << 25, NMFI = 1 << 27, TE = 1 << 30;
const SCTLR_RESET = 0x00c50078;
// (those a program writes: A, C, SW, Z, I, V, HA, TRE, AFE, and those that stop the run; the others read as they were)
const SCTLR_WRITTEN = (M | 1 << 1 | 1 << 2 | SW | 1 << 11 | 1 << 12 | V | 1 << 17 | VE | EE | 1 << 28 | 1 << 29 | TE) >>> 0;

// the registers that keep what is written: their name and their value after a reset
const KEPT = new Map([
  [key(0, 1, 0, 1), ['ACTLR', 0]], [key(0, 1, 0, 2), ['CPACR', 0]],
  [key(0, 2, 0, 0), ['TTBR0', 0]], [key(0, 2, 0, 1), ['TTBR1', 0]], [key(0, 2, 0, 2), ['TTBCR', 0]], [key(0, 3, 0, 0), ['DACR', 0]],
  [key(0, 5, 0, 0), ['DFSR', 0]], [key(0, 5, 0, 1), ['IFSR', 0]], [key(0, 6, 0, 0), ['DFAR', 0]], [key(0, 6, 0, 2), ['IFAR', 0]],
  [key(0, 12, 0, 0), ['VBAR', 0]], [key(0, 13, 0, 1), ['CONTEXTIDR', 0]],
  [key(0, 13, 0, 2), ['TPIDRURW', 0]], [key(0, 13, 0, 3), ['TPIDRURO', 0]], [key(0, 13, 0, 4), ['TPIDRPRW', 0]],
]);
const SCTLR = key(0, 1, 0, 0), VBAR = key(0, 12, 0, 0), URW = key(0, 13, 0, 2), URO = key(0, 13, 0, 3);

// the maintenance operations, written (what is written is an address or a set: nothing to look at)
const OPERATIONS = new Set([
  [7, 1, 0], [7, 1, 6], [7, 5, 0], [7, 5, 1], [7, 5, 4], [7, 5, 6], [7, 5, 7], [7, 6, 1], [7, 6, 2], [7, 10, 1], [7, 10, 2],
  [7, 10, 4], [7, 10, 5], [7, 11, 1], [7, 14, 1], [7, 14, 2],
  [8, 3, 0], [8, 3, 1], [8, 3, 2], [8, 3, 3], [8, 5, 0], [8, 5, 1], [8, 5, 2], [8, 6, 0], [8, 6, 1], [8, 6, 2], [8, 7, 0], [8, 7, 1], [8, 7, 2], [8, 7, 3],
].map(([crn, crm, opc2]) => key(0, crn, crm, opc2)));
// (ISB, DSB and DMB as CP15 operations: the User mode's too)
const BARRIERS = new Set([key(0, 7, 5, 4), key(0, 7, 10, 4), key(0, 7, 10, 5)]);

export class Cp15 {
  /** ids: { midr, mpidr, cbar }: what the part's core says it is, and where its private peripherals are. */
  constructor(cpu, { midr, mpidr, cbar }) {
    this.cpu = cpu;
    this.changes = 0;   // how many times a register was written (idle.js)
    this.ids = new Map([[key(0, 0, 0, 0), midr], [key(0, 0, 0, 5), mpidr], [key(4, 15, 0, 0), cbar]]);
    this.reset();
  }

  reset() {
    this.sctlr = SCTLR_RESET;
    this.values = new Map([...KEPT].map(([k, [, v]]) => [k, v]));
  }

  /** The exceptions' vectors: the high ones (SCTLR.V), or VBAR's. */
  get vectors() { return this.sctlr & V ? 0xffff0000 : this.values.get(VBAR); }
  /** Whether the exceptions are taken in the Thumb state. */
  get thumbExceptions() { return (this.sctlr & TE) !== 0; }
  get swp() { return (this.sctlr & SW) !== 0; }

  /** A fault's status and address: the data's (DFSR, DFAR) or the instruction's (IFSR, IFAR). */
  fault(data, status, address) {
    this.changes++;
    this.values.set(key(0, 5, 0, data ? 0 : 1), status);
    this.values.set(key(0, 6, 0, data ? 0 : 2), address >>> 0);
  }

  read(k, name) {
    if (!this.cpu.psr.privileged && k !== URW && k !== URO) throw undefinedInstruction(`${name} in the User mode`);
    if (k === SCTLR) return this.sctlr;
    const v = this.ids.get(k) ?? this.values.get(k);
    if (v === undefined) throw unsupported(`${name}, a CP15 register the engine does not have`);
    return v;
  }

  write(k, v, name) {
    if (!this.cpu.psr.privileged && k !== URW && !BARRIERS.has(k)) throw undefinedInstruction(`${name} in the User mode`);
    if (OPERATIONS.has(k)) return;
    this.changes++;
    if (k === SCTLR) {
      const s = ((this.sctlr & ~SCTLR_WRITTEN) | (v & SCTLR_WRITTEN)) >>> 0;
      if (s & M) throw unsupported('the MMU turned on (SCTLR.M)');
      if (s & EE) throw unsupported('exceptions taken with big-endian data (SCTLR.EE)');
      if (s & VE) throw unsupported('vectored interrupts (SCTLR.VE)');
      if (v & NMFI && !(this.sctlr & NMFI)) this.cpu.say('SCTLR.NMFI is read only: FIQs stay maskable', 'nmfi');
      this.sctlr = s;
      return;
    }
    if (!this.values.has(k)) throw unsupported(`${name}, a CP15 register the engine does not have`);
    this.values.set(k, k === VBAR ? (v & ~31) >>> 0 : v >>> 0);
  }
}

/** MCR and MRC of CP15; another coprocessor's instruction. */
export function coprocessor(cpu, w) {
  const cp = (w >>> 8) & 15;
  if (cp === 10 || cp === 11) throw unsupported('a floating-point (VFP) or Advanced SIMD (NEON) instruction');
  if (cp === 14) throw unsupported('a CP14 instruction (the debug registers, ThumbEE, Jazelle)');
  if (cp !== 15) throw undefinedInstruction(`coprocessor ${cp}, which the Cortex-A9 does not have`);
  if ((w & 0x0f000010) !== 0x0e000010) {
    if ((w & 0x0fe00000) === 0x0c400000) throw unsupported('a CP15 operation of two registers (MCRR, MRRC)');
    throw undefinedInstruction('CP15 has no CDP, LDC or STC');
  }
  const opc1 = (w >>> 21) & 7, crn = (w >>> 16) & 15, rt = (w >>> 12) & 15, opc2 = (w >>> 5) & 7, crm = w & 15, read = w & (1 << 20);
  const k = key(opc1, crn, crm, opc2);
  const name = `${read ? 'MRC' : 'MCR'} p15, ${opc1}, R${rt}, c${crn}, c${crm}, ${opc2}`;
  if (rt === 15) throw unpredictable(`${name}: the PC`);
  if (read) cpu.r[rt] = cpu.cp15.read(k, name);
  else cpu.cp15.write(k, cpu.r[rt], name);
}

/** The unconditional coprocessor instructions (MCR2, LDC2…): none on CP15. */
export function coprocessorTwo(cpu, w) {
  const cp = (w >>> 8) & 15;
  if (cp === 10 || cp === 11) throw unsupported('a floating-point (VFP) or Advanced SIMD (NEON) instruction');
  throw undefinedInstruction(`no unconditional coprocessor instruction (${hex(w)})`);
}
