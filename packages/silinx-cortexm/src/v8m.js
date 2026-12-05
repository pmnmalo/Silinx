// silinx-cortexm - ARMv8-M Mainline's additions to the core (#7038, the Cortex-M33 of the RP2350), as the ARMv8-M
// Architecture Reference Manual (DDI 0553) gives them, in the Secure state the RP2350's programs run in (the Pico SDK's,
// MicroPython's): the Non-secure state's registers are kept, its code is not run.
//   - load-acquire and store-release: LDA, LDAB, LDAH, STL, STLB, STLH, and their exclusives LDAEX(B, H), STLEX(B, H)
//     (aligned, the local monitor's as LDREX and STREX);
//   - TT, TTT, TTA, TTAT: an address's attribution (the SAU's region and its security, its accesses);
//   - SG (a NOP in Secure state), BXNS and BLXNS (BX and BLX to a Secure address; a call into the Non-secure state
//     stops the run, said as not emulated);
//   - the special registers MSPLIM and PSPLIM (the stack limits: cpu.js's spCheck, exceptions.js's entry) and the
//     Non-secure state's banked ones reached from the Secure state (MSP_NS, PSP_NS, MSPLIM_NS, PSPLIM_NS, PRIMASK_NS,
//     BASEPRI_NS, FAULTMASK_NS, CONTROL_NS, SP_NS);
//   - the System Control Space's: the SAU (CTRL, TYPE, RNR, RBAR, RLAR), SFSR and SFAR, NVIC_ITNS.
import { undefined32 } from './faults.js';
import { exclusiveLoad, exclusiveStore } from './thumb32-mem.js';

const hex = (v) => `0x${(v >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
const SAU_REGIONS = 8;

/** The ARMv8-M state of a core at its reset: the stack limits, the Non-secure bank, the SAU, SFSR, SFAR, ITNS. */
export function v8State(irqs) {
  return {
    msplim: 0, psplim: 0,
    ns: { msp: 0, psp: 0, msplim: 0, psplim: 0, primask: 0, basepri: 0, faultmask: 0, control: 0 },
    sau: { ctrl: 0, rnr: 0, rbar: new Uint32Array(SAU_REGIONS), rlar: new Uint32Array(SAU_REGIONS) },
    sfsr: 0, sfar: 0,
    itns: new Uint32Array(Math.ceil(irqs / 32)),
  };
}

// the instructions

/** LDA, LDAB, LDAH, LDAEX(B, H), STL, STLB, STLH, STLEX(B, H): hw1 = 1110 1000 110L Rn, hw2 = Rt 1111 1 X sz Rd. */
export function acquireRelease(cpu, hw1, hw2) {
  if (!cpu.v8) throw undefined32(hw1, hw2);
  const op3 = (hw2 >>> 4) & 15, load = (hw1 >>> 4) & 1, rn = hw1 & 15, rt = hw2 >>> 12, rd = hw2 & 15;
  const size = 1 << (op3 & 3), exclusive = (op3 & 4) !== 0;
  if ((op3 & 3) === 3 || ((hw2 >>> 8) & 15) !== 15 || rn === 15 || rt === 13 || rt === 15) throw undefined32(hw1, hw2);
  if (load || !exclusive) { if (rd !== 15) throw undefined32(hw1, hw2); }
  else if (rd === 13 || rd === 15 || rd === rn || rd === rt) throw undefined32(hw1, hw2);
  const address = cpu.r[rn];
  if (exclusive) return load ? exclusiveLoad(cpu, rt, address, size) : exclusiveStore(cpu, rd, rt, address, size);
  if (load) cpu.r[rt] = cpu.loadAligned(address, size);
  else cpu.storeAligned(address, size, cpu.r[rt]);
  return 2;
}

/** TT, TTT, TTA, TTAT: hw1 = 1110 1000 0100 Rn, hw2 = 1111 Rd A T 00 0000. Rd the TT_RESP of Rn's address. */
export function testTarget(cpu, hw1, hw2) {
  const rn = hw1 & 15, rd = (hw2 >>> 8) & 15, alt = (hw2 >>> 7) & 1, unpriv = (hw2 >>> 6) & 1;
  if (rn === 15 || rd === 13 || rd === 15) throw undefined32(hw1, hw2);
  // (TT and TTA at the current privilege, the Secure state's or the Non-secure's; TTT and TTAT unprivileged)
  const current = alt ? !cpu.handler() && (cpu.v8.ns.control & 1) === 1 : !cpu.privileged();
  cpu.r[rd] = attribution(cpu, cpu.r[rn], unpriv === 1 || current);
  return 1;
}

/**
 * TT_RESP (DDI 0553, C2.4.250) for `address`, its accesses at the unprivileged level when `unprivileged`: the SAU's
 * region (SREGION, SRVALID: one enabled region holding it, the SAU on), its security (S: in no region, or in two, or
 * in a Non-secure callable one, it is Secure; with the SAU off, ALLNS says), its read and write accesses (R, RW: the
 * default memory map's, the MPU's regions not modelled, MRVALID 0; the Private Peripheral Bus privileged) and the
 * Non-secure ones (NSR, NSRW). No IDAU (IRVALID 0).
 */
function attribution(cpu, address, unprivileged) {
  const sau = cpu.v8.sau;
  address >>>= 0;
  let secure, region = -1;
  if (sau.ctrl & 1) {
    const hits = [];
    for (let i = 0; i < SAU_REGIONS; i++) {
      const rlar = sau.rlar[i];
      if ((rlar & 1) && address >= (sau.rbar[i] & ~31) >>> 0 && address <= ((rlar & ~31) | 31) >>> 0) hits.push(i);
    }
    if (hits.length === 1) region = hits[0];
    secure = hits.length !== 1 || (sau.rlar[hits[0]] & 2) !== 0;
  } else secure = !(sau.ctrl & 2);
  const ppb = address >= 0xe0000000 && address < 0xe0100000;
  const r = !(ppb && unprivileged);
  let v = 0;
  if (region >= 0) v |= (region << 8) | (1 << 17);
  if (r) v |= (1 << 18) | (1 << 19);
  if (r && !secure) v |= (1 << 20) | (1 << 21);
  if (secure) v |= 1 << 22;
  return v >>> 0;
}

/** BXNS, BLXNS (0100 0111 L Rm 100; Rm checked by the caller): to a Secure address (bit 0 set) as BX and BLX; to a
 *  Non-secure one, the run stopped. Its cycles. */
export function branchNs(cpu, hw) {
  const rm = (hw >>> 3) & 15, link = (hw & 0x80) !== 0;
  const target = cpu.reg(rm);
  if (!(target & 1)) {
    cpu.stop(`${link ? 'BLXNS' : 'BXNS'} to ${hex(target & ~1)}: a call into the Non-secure state, which is not emulated`);
    cpu.next = cpu.pc;
    return 1;
  }
  if (link) cpu.r[14] = (cpu.pc + 2) | 1;
  cpu.branch(target);
  return 1 + cpu.refill;
}

// the special registers (MRS, MSR: SYSm)

const NS_REGISTERS = { 0x88: 'msp', 0x89: 'psp', 0x8a: 'msplim', 0x8b: 'psplim', 0x90: 'primask', 0x91: 'basepri', 0x93: 'faultmask', 0x94: 'control' };

/** MRS of an ARMv8-M special register: its value, or null when SYSm is none of them. */
export function readSpecial(cpu, sysm) {
  const v8 = cpu.v8;
  if (!v8) return null;
  const priv = cpu.privileged();
  if (sysm === 10) return priv ? v8.msplim : 0;
  if (sysm === 11) return priv ? v8.psplim : 0;
  if (sysm === 0x98) return priv ? (v8.ns.control & 2 ? v8.ns.psp : v8.ns.msp) : 0;
  const name = NS_REGISTERS[sysm];
  if (!name) return null;
  return priv || name === 'control' ? v8.ns[name] : 0;
}

/** MSR of an ARMv8-M special register (privileged only; a limit's 3 low bits zero); false when SYSm is none of them. */
export function writeSpecial(cpu, sysm, value) {
  const v8 = cpu.v8;
  if (!v8) return false;
  if (sysm !== 10 && sysm !== 11 && sysm !== 0x98 && !NS_REGISTERS[sysm]) return false;
  if (!cpu.privileged()) return true;
  const ns = v8.ns;
  switch (sysm) {
    case 10: v8.msplim = value & ~7; break;
    case 11: v8.psplim = value & ~7; break;
    case 0x98: if (ns.control & 2) ns.psp = value & ~3; else ns.msp = value & ~3; break;
    case 0x8a: case 0x8b: ns[NS_REGISTERS[sysm]] = value & ~7; break;
    case 0x88: case 0x89: ns[NS_REGISTERS[sysm]] = value & ~3; break;
    case 0x94: ns.control = value & 7; break;
    case 0x91: ns.basepri = value & cpu.exceptions.priorityMask; break;
    default: ns[NS_REGISTERS[sysm]] = value & 1;
  }
  return true;
}

// the System Control Space's registers

/** A read of an ARMv8-M register of the SCS at offset `off` (a word's): its value, or null when it is none. */
export function readScs(cpu, off) {
  const v8 = cpu.v8, sau = v8.sau;
  if (off >= 0x380 && off < 0x380 + 4 * v8.itns.length) return v8.itns[(off - 0x380) >> 2];
  switch (off) {
    case 0xdd0: return sau.ctrl;
    case 0xdd4: return SAU_REGIONS;
    case 0xdd8: return sau.rnr;
    case 0xddc: return sau.rbar[sau.rnr];
    case 0xde0: return sau.rlar[sau.rnr];
    case 0xde4: return v8.sfsr;
    case 0xde8: return v8.sfar;
    case 0xf48: return cpu.fpu ? 0x00000040 : 0;   // MVFR2: FPv5's VRINT, VSEL, VMAXNM, VCVTA…
    default: return null;
  }
}

/** A write of an ARMv8-M register of the SCS; false when it is none. */
export function writeScs(cpu, off, value) {
  const v8 = cpu.v8, sau = v8.sau;
  if (off >= 0x380 && off < 0x380 + 4 * v8.itns.length) { v8.itns[(off - 0x380) >> 2] = value; return true; }
  switch (off) {
    case 0xdd0: sau.ctrl = value & 3; return true;
    case 0xdd8: sau.rnr = value & (SAU_REGIONS - 1); return true;
    case 0xddc: sau.rbar[sau.rnr] = value & ~31; return true;
    case 0xde0: sau.rlar[sau.rnr] = value & ~28; return true;
    case 0xde4: v8.sfsr &= ~value; return true;
    case 0xde8: v8.sfar = value >>> 0; return true;
    default: return false;
  }
}
