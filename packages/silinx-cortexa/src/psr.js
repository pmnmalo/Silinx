// silinx-cortexa - the program status registers and the processor's modes (#4690; DDI 0406C B1.3): the CPSR held as its
// fields, the registers banked by mode (R13 and R14 of each exception mode, FIQ's R8-R12 too, User's and System's
// shared), the SPSRs, and the CPSR written by an instruction or by an exception's return; the Thumb state (t) and its IT
// block's (it). The Monitor mode, the Jazelle, ThumbEE and big-endian states are not modelled: a program that enters one
// stops the run.
import { hex, unpredictable, unsupported } from './stops.js';

export const USR = 0x10, FIQ = 0x11, IRQ = 0x12, SVC = 0x13, MON = 0x16, ABT = 0x17, UND = 0x1b, SYS = 0x1f;
export const MODES = { [USR]: 'usr', [FIQ]: 'fiq', [IRQ]: 'irq', [SVC]: 'svc', [ABT]: 'abt', [UND]: 'und', [SYS]: 'sys' };

const T = 1 << 5, F = 1 << 6, I = 1 << 7, A = 1 << 8, E = 1 << 9, J = 1 << 24, IT = 0x0600fc00;
// (the execution state's bits, IT, J and T, which MRS reads as 0)
const STATE = (T | J | IT) >>> 0;

const itOf = (v) => ((v >>> 8) & 0xfc) | ((v >>> 25) & 3);

export class Psr {
  constructor(r) {
    this.r = r;                       // the core's registers, those of the mode it is in
    this.changes = 0;                 // how many times the mode, an SPSR or another mode's register was written (idle.js)
    this.reset();
  }

  /** The Supervisor mode, interrupts and asynchronous aborts masked; the flags 0 (the architecture: UNKNOWN). */
  reset() {
    this.n = 0; this.z = 0; this.c = 0; this.v = 0; this.q = 0; this.ge = 0;
    this.a = 1; this.i = 1; this.f = 1;
    this.t = 0;                       // 1: the Thumb state
    this.it = 0;                      // ITSTATE: the condition's bits and what is left of the IT block; 0 out of one
    this.mode = SVC;
    this.banks = {};                  // by mode, those the core is not in: { r13, r14 }
    for (const m of [USR, FIQ, IRQ, SVC, ABT, UND]) this.banks[m] = { r13: 0, r14: 0 };
    this.spsrs = { [FIQ]: 0, [IRQ]: 0, [SVC]: 0, [ABT]: 0, [UND]: 0 };
    this.high = new Uint32Array(5);   // R8-R12 of FIQ, or of the others while the core is in FIQ
  }

  get privileged() { return this.mode !== USR; }

  get cpsr() {
    return ((this.n << 31) | (this.z << 30) | (this.c << 29) | (this.v << 28) | (this.q << 27) | (this.ge << 16)
      | ((this.it & 3) << 25) | ((this.it & 0xfc) << 8) | (this.a ? A : 0) | (this.i ? I : 0) | (this.f ? F : 0) | (this.t ? T : 0) | this.mode) >>> 0;
  }

  /** The CPSR as MRS reads it. */
  get read() { return (this.cpsr & ~STATE) >>> 0; }

  /** The current mode's SPSR; User and System have none. */
  get spsr() {
    const s = this.spsrs[this.mode];
    if (s === undefined) throw unpredictable(`the SPSR used in the ${MODES[this.mode]} mode, which has none`);
    return s;
  }
  set spsr(v) {
    if (this.spsrs[this.mode] === undefined) throw unpredictable(`the SPSR used in the ${MODES[this.mode]} mode, which has none`);
    this.spsrs[this.mode] = v >>> 0;
    this.changes++;
  }

  /** The core put in `mode`, its registers banked. */
  setMode(mode) {
    const was = this.mode;
    if (mode === was) return;
    checkMode(mode);
    this.changes++;
    const r = this.r, from = this.banks[was === SYS ? USR : was], to = this.banks[mode === SYS ? USR : mode];
    from.r13 = r[13]; from.r14 = r[14];
    r[13] = to.r13; r[14] = to.r14;
    if ((was === FIQ) !== (mode === FIQ)) for (let k = 0; k < 5; k++) { const x = r[8 + k]; r[8 + k] = this.high[k]; this.high[k] = x; }
    this.mode = mode;
  }

  /** Register `k` (0-14) of the User mode, whatever the mode is (LDM and STM's User registers, the debugger's). */
  user(k) {
    if (k >= 8 && k <= 12 && this.mode === FIQ) return this.high[k - 8];
    if (k < 13 || this.mode === USR || this.mode === SYS) return this.r[k];
    return this.banks[USR][`r${k}`];
  }
  setUser(k, v) {
    this.changes++;
    if (k >= 8 && k <= 12 && this.mode === FIQ) this.high[k - 8] = v;
    else if (k < 13 || this.mode === USR || this.mode === SYS) this.r[k] = v;
    else this.banks[USR][`r${k}`] = v >>> 0;
  }

  flags(v) {
    this.n = v >>> 31; this.z = (v >>> 30) & 1; this.c = (v >>> 29) & 1; this.v = (v >>> 28) & 1; this.q = (v >>> 27) & 1;
  }

  /** MSR's write of the CPSR (CPSRWriteByInstr): the bytes of `mask`; in the User mode the flags and GE alone. The
   *  execution state's bits (T, J, IT) are not MSR's. */
  write(v, mask) {
    v >>>= 0;
    const p = this.privileged;
    if (mask & 2 && v & E) throw unsupported('big-endian data (the CPSR\'s E set)');
    if (mask & 1 && p) checkMode(v & 0x1f);
    if (mask & 8) this.flags(v);
    if (mask & 4) this.ge = (v >>> 16) & 15;
    if (mask & 2 && p) this.a = v & A ? 1 : 0;
    if (mask & 1 && p) { this.i = v & I ? 1 : 0; this.f = v & F ? 1 : 0; this.setMode(v & 0x1f); }
  }

  /** MSR's write of the SPSR: the bytes of `mask`. */
  writeSpsr(v, mask) {
    const bits = ((mask & 1 ? 0xff : 0) | (mask & 2 ? 0xff00 : 0) | (mask & 4 ? 0xff0000 : 0) | (mask & 8 ? 0xff000000 : 0)) >>> 0;
    this.spsr = (this.spsr & ~bits) | (v & bits);
  }

  /** Why the whole CPSR `v` cannot be an exception's return, or null's: checked before anything is changed. */
  checkReturn(v) {
    if (v & J) throw unsupported(`the return to the Jazelle or ThumbEE state (the SPSR ${hex(v)})`);
    if (v & E) throw unsupported(`the return to big-endian data (the SPSR ${hex(v)})`);
    if (v & IT && !(v & T)) throw unpredictable(`the return to the ARM state with IT bits set (the SPSR ${hex(v)})`);
    if (v & IT && !(itOf(v) & 15)) throw unpredictable(`the return to an IT block that is none (the SPSR ${hex(v)})`);
    checkMode(v & 0x1f);
  }

  /** The CPSR an exception's return restores. */
  restore(v) {
    this.checkReturn(v);
    this.flags(v);
    this.ge = (v >>> 16) & 15;
    this.a = v & A ? 1 : 0; this.i = v & I ? 1 : 0; this.f = v & F ? 1 : 0;
    this.t = v & T ? 1 : 0; this.it = itOf(v);
    this.setMode(v & 0x1f);
  }
}

/** Stops on a mode the engine has not. */
export function checkMode(mode) {
  if (MODES[mode]) return;
  if (mode === MON) throw unsupported('the Monitor mode (the Security Extensions)');
  throw unpredictable(`the mode 0b${mode.toString(2).padStart(5, '0')}, which is none`);
}
