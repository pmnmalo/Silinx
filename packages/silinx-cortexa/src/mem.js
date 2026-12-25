// silinx-cortexa - the loads and stores (#4690; DDI 0406C A5.2.8 to A5.5, each instruction's page of A8.8): LDR, STR and
// their byte, halfword, signed, doubleword and unprivileged forms, LDM and STM (the User registers' and the exception's
// return too), the exclusives, SWP, RFE and SRS. The base register is written once the access is done: an abort leaves it
// as it was. An encoding the architecture calls UNPREDICTABLE stops the run, before anything is changed.
import { shiftImm } from './alu.js';
import { undefinedInstruction, unpredictable } from './stops.js';
import { USR, SYS, checkMode } from './psr.js';

const T_FORM = 'an unprivileged load or store';

/** LDR, STR, LDRB, STRB (A5.3), an immediate's offset or a shifted register's; LDRT and STRT with them. */
export function single(cpu, w) {
  const r = cpu.r, rn = (w >>> 16) & 15, rt = (w >>> 12) & 15;
  const p = w & (1 << 24), byte = w & (1 << 22), wb = w & (1 << 21), load = w & (1 << 20);
  let off;
  if (w & (1 << 25)) {
    const rm = w & 15;
    if (rm === 15) throw unpredictable('the PC as the offset');
    off = shiftImm(r[rm], (w >>> 5) & 3, (w >>> 7) & 31, cpu.psr.c);
  } else off = w & 0xfff;
  const writes = !p || wb;
  if (writes && (rn === 15 || rn === rt)) throw unpredictable(rn === 15 ? 'the PC written back' : 'the register loaded or stored is the base written back');
  if (rt === 15 && (byte || (!p && wb))) throw unpredictable(`the PC in ${byte ? 'a byte\'s load or store' : T_FORM}`);
  const base = r[rn], after = (w & (1 << 23) ? base + off : base - off) >>> 0, address = p ? after : base;
  if (load) {
    const v = cpu.load(address, byte ? 1 : 4);
    if (rt === 15) cpu.checkTarget(v);
    if (writes) r[rn] = after;
    if (rt === 15) cpu.branchTo(v); else r[rt] = v;
  } else {
    cpu.store(address, byte ? 1 : 4, r[rt]);   // (the PC stored: the instruction's address and 8)
    if (writes) r[rn] = after;
  }
}

/** The halfword, signed byte and doubleword ones (A5.2.8, A5.2.9). */
export function extra(cpu, w) {
  const r = cpu.r, rn = (w >>> 16) & 15, rt = (w >>> 12) & 15, op = (w >>> 5) & 3, load = w & (1 << 20);
  const p = w & (1 << 24), wb = w & (1 << 21), dual = !load && op !== 1;
  let off;
  if (w & (1 << 22)) off = ((w >>> 4) & 0xf0) | (w & 15);
  else {
    const rm = w & 15;
    if (rm === 15 || (w >>> 8) & 15) throw unpredictable(rm === 15 ? 'the PC as the offset' : 'bits 11 to 8 not 0');
    if (dual && op === 2 && (rm === rt || rm === rt + 1)) throw unpredictable('the offset\'s register is loaded');
    off = r[rm];
  }
  const writes = !p || wb;
  if (dual && (rt & 1 || rt === 14 || (!p && wb))) throw unpredictable(rt & 1 || rt === 14 ? `a doubleword in R${rt} and the next` : 'a post-indexed doubleword with W set');
  if (rt === 15) throw unpredictable('the PC in a halfword\'s or a signed byte\'s load or store');
  if (writes && (rn === 15 || rn === rt || (dual && rn === rt + 1))) throw unpredictable(rn === 15 ? 'the PC written back' : 'the register loaded or stored is the base written back');
  const base = r[rn], after = (w & (1 << 23) ? base + off : base - off) >>> 0, a = p ? after : base;
  if (dual) {
    if (op === 2) {
      cpu.aligned(a, 4, false);
      const lo = cpu.load(a, 4), hi = cpu.load(a + 4, 4);
      if (writes) r[rn] = after;
      r[rt] = lo; r[rt + 1] = hi;
      return;
    }
    cpu.store(a, 4, r[rt]);
    cpu.store(a + 4, 4, r[rt + 1]);
  } else if (load) {
    const v = op === 1 ? cpu.load(a, 2) : op === 2 ? (cpu.load(a, 1) << 24) >> 24 : (cpu.load(a, 2) << 16) >> 16;
    if (writes) r[rn] = after;
    r[rt] = v;
    return;
  } else cpu.store(a, 2, r[rt] & 0xffff);
  if (writes) r[rn] = after;
}

/** LDM and STM (A5.5), with the S bit the User mode's registers, or an exception's return (the PC loaded, the CPSR the
 *  SPSR). */
export function multiple(cpu, w) {
  const r = cpu.r, psr = cpu.psr, rn = (w >>> 16) & 15, list = w & 0xffff;
  const up = w & (1 << 23), s = w & (1 << 22), wb = w & (1 << 21), load = w & (1 << 20);
  if (rn === 15 || !list) throw unpredictable(list ? 'the PC as the base' : 'an empty list of registers');
  const back = s && load && list >>> 15, user = s && !back;
  if (s && (psr.mode === USR || psr.mode === SYS)) throw unpredictable('the User registers\' load or store, or an exception\'s return, in the User or System mode');
  if (user && wb) throw unpredictable('the User registers with a write back');
  if (wb && (list >>> rn) & 1 && (load || list & ((1 << rn) - 1))) throw unpredictable('the base written back is in the list');
  let n = 0;
  for (let l = list; l; l &= l - 1) n += 4;
  const base = r[rn], after = (up ? base + n : base - n) >>> 0;
  let a = up ? base : after;
  if (!!(w & (1 << 24)) === !!up) a += 4;
  a >>>= 0;
  if (!load) {
    for (let k = 0; k < 16; k++) if ((list >>> k) & 1) { cpu.store(a, 4, user && k < 15 ? psr.user(k) : r[k]); a += 4; }
    if (wb) r[rn] = after;
    return;
  }
  const values = cpu.block;
  for (let k = 0, j = 0; k < 16; k++) if ((list >>> k) & 1) { values[j++] = cpu.load(a, 4); a += 4; }
  const spsr = back ? psr.spsr : 0;
  if (back) psr.checkReturn(spsr);
  else if (list >>> 15) cpu.checkTarget(values[n / 4 - 1]);
  if (wb) r[rn] = after;
  for (let k = 0, j = 0; k < 15; k++) if ((list >>> k) & 1) { if (user) psr.setUser(k, values[j++]); else r[k] = values[j++]; }
  if (back) cpu.exceptionReturn(values[n / 4 - 1], spsr);
  else if (list >>> 15) cpu.branchTo(values[n / 4 - 1]);
}

const SIZE = [4, 8, 1, 2];   // (LDREX, LDREXD, LDREXB, LDREXH)

/** The synchronization primitives (A5.2.10): the exclusives on the core's local monitor, and SWP and SWPB, which are
 *  undefined until SCTLR.SW enables them. */
export function exclusive(cpu, w) {
  const r = cpu.r, op = (w >>> 20) & 15, rn = (w >>> 16) & 15, rd = (w >>> 12) & 15, rm = w & 15;
  if (!(op & 8)) {
    if (op & 3) throw undefinedInstruction('no synchronization primitive');
    if (!cpu.swp) throw undefinedInstruction('SWP, disabled (SCTLR.SW is 0)');
    if (rn === 15 || rd === 15 || rm === 15 || rn === rd || rn === rm || (w >>> 8) & 15) throw unpredictable('SWP\'s registers');
    const size = op & 4 ? 1 : 4, was = cpu.load(r[rn], size);
    cpu.store(r[rn], size, r[rm]);
    r[rd] = was;
    return;
  }
  const size = SIZE[(op >>> 1) & 3], a = r[rn];
  if (((w >>> 8) & 15) !== 15) throw unpredictable('an exclusive\'s bits 11 to 8 not 1');
  if (op & 1) {
    if (rm !== 15) throw unpredictable('a load exclusive\'s bits 3 to 0 not 1');
    if (rn === 15 || rd === 15 || (size === 8 && (rd & 1 || rd === 14))) throw unpredictable('a load exclusive\'s registers');
    loadExclusive(cpu, a, size, rd, rd + 1);
    return;
  }
  if (rn === 15 || rd === 15 || rm === 15 || rd === rn || rd === rm || (size === 8 && (rm & 1 || rm === 14 || rd === rm + 1))) throw unpredictable('a store exclusive\'s registers');
  storeExclusive(cpu, a, size, rd, rm, rm + 1);
}

/** The exclusives' accesses, both states': rt loaded from `a` (rt2 the doubleword's second word), the monitor set. */
export function loadExclusive(cpu, a, size, rt, rt2) {
  const r = cpu.r;
  cpu.aligned(a, size, false);
  const lo = cpu.load(a, size === 8 ? 4 : size), hi = size === 8 ? cpu.load(a + 4, 4) : 0;
  r[rt] = lo;
  if (size === 8) r[rt2] = hi;
  cpu.monitor = { address: a, size };
}

/** rt (and rt2) stored at `a` when the monitor lets it; rd 0 when it was, 1 when not. */
export function storeExclusive(cpu, a, size, rd, rt, rt2) {
  const r = cpu.r, m = cpu.monitor;
  cpu.aligned(a, size, true);
  if (m && (m.address !== a || m.size !== size)) throw unpredictable('a store exclusive of another address or size than the load exclusive\'s');
  if (m) {
    cpu.store(a, size === 8 ? 4 : size, r[rt]);
    if (size === 8) cpu.store(a + 4, 4, r[rt2]);
  }
  cpu.monitor = null;
  r[rd] = m ? 0 : 1;
}

/** A load or a store of the Thumb state: rt at `address`, `size` 1, 2 or 4, signed or not; then rn, unless it is null, is
 *  `after`. */
export function transfer(cpu, load, size, signed, rt, address, rn = null, after = 0) {
  const r = cpu.r;
  if (!load) {
    cpu.store(address, size, size === 4 ? r[rt] : size === 2 ? r[rt] & 0xffff : r[rt] & 0xff);
    if (rn !== null) r[rn] = after;
    return;
  }
  let v = cpu.load(address, size);
  if (signed) v = size === 1 ? (v << 24) >> 24 : (v << 16) >> 16;
  if (rt === 15) cpu.checkTarget(v);
  if (rn !== null) r[rn] = after;
  if (rt === 15) cpu.branchTo(v); else r[rt] = v;
}

/** RFE: the PC and the CPSR loaded from the stack. */
export function rfe(cpu, w) {
  const r = cpu.r, rn = (w >>> 16) & 15, up = w & (1 << 23);
  if ((w & 0xffff) !== 0x0a00 || rn === 15) throw unpredictable('RFE\'s fields');
  if (!cpu.psr.privileged) throw unpredictable('RFE in the User mode');
  let a = up ? r[rn] : r[rn] - 8;
  if (!!(w & (1 << 24)) === !!up) a += 4;
  const pc = cpu.load(a, 4), spsr = cpu.load(a + 4, 4);
  cpu.psr.checkReturn(spsr);
  if (w & (1 << 21)) r[rn] = up ? r[rn] + 8 : r[rn] - 8;
  cpu.exceptionReturn(pc, spsr);
}

/** SRS: the LR and the SPSR of the mode stored on the stack of another. */
export function srs(cpu, w) {
  const { r, psr } = cpu, up = w & (1 << 23), mode = w & 31;
  if ((w & 0x000fffe0) !== 0x000d0500) throw unpredictable('SRS\'s fields');
  if (psr.mode === USR || psr.mode === SYS) throw unpredictable('SRS in the User or System mode');
  checkMode(mode);
  const own = mode === psr.mode, bank = psr.banks[mode === SYS ? USR : mode], sp = own ? r[13] : bank.r13;
  let a = up ? sp : sp - 8;
  if (!!(w & (1 << 24)) === !!up) a += 4;
  const spsr = psr.spsr;
  cpu.store(a, 4, r[14]);
  cpu.store(a + 4, 4, spsr);
  if (w & (1 << 21)) { const v = (up ? sp + 8 : sp - 8) >>> 0; if (own) r[13] = v; else { bank.r13 = v; psr.changes++; } }
}
