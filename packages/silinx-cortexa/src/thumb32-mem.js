// silinx-cortexa - the loads and stores of the 32-bit Thumb instructions (#4690; DDI 0406C A6.3.5 to A6.3.10): one register,
// two, several, the exclusives, the tables' branches, RFE and SRS, the preloads. The accesses are mem.js's; here, the
// encoding and its registers' rules, looked at before anything is changed.
import { loadExclusive, multiple, rfe, srs, storeExclusive, transfer } from './mem.js';
import { undefinedInstruction, unpredictable } from './stops.js';
import { lastInIt } from './thumb16.js';
import { plain } from './thumb32.js';

/** LDM, STM, RFE and SRS. */
export function loadStoreMultiple(cpu, w, it) {
  const op = (w >>> 23) & 3, load = w & (1 << 20), wb = w & (1 << 21), rn = (w >>> 16) & 15, list = w & 0xffff;
  if (op === 0 || op === 3) {                            // decrement before, increment after
    const order = op ? 1 << 23 : 1 << 24;
    if (load) {
      if (list !== 0xc000) throw unpredictable('RFE\'s fields');
      lastInIt(it, 'an exception\'s return');
      rfe(cpu, (0xf8100a00 | order | wb | (rn << 16)) >>> 0);
    } else {
      if ((w & 0xffe0) !== 0xc000 || rn !== 13) throw unpredictable('SRS\'s fields');
      srs(cpu, (0xf84d0500 | order | wb | (w & 31)) >>> 0);
    }
    return;
  }
  if (!(list & (list - 1))) throw unpredictable('LDM or STM of one register, or none');
  if (list & 0x2000 || (load ? (list & 0xc000) === 0xc000 : list & 0x8000)) throw unpredictable('the SP or the PC in the list');
  if (wb && (list >>> rn) & 1) throw unpredictable('the base written back is in the list');
  if (load && list & 0x8000) lastInIt(it, 'a branch');
  multiple(cpu, (0xe8000000 | (op === 2 ? 1 << 24 : 1 << 23) | (w & 0x003fffff)) >>> 0);
}

const SIZES = { 4: 1, 5: 2, 7: 8 };

/** LDRD, STRD, the exclusives, TBB and TBH. */
export function dualOrExclusive(cpu, w, it) {
  const r = cpu.r, p = w & (1 << 24), u = w & (1 << 23), wb = w & (1 << 21), load = w & (1 << 20);
  const rn = (w >>> 16) & 15, rt = (w >>> 12) & 15, rt2 = (w >>> 8) & 15, imm = (w & 255) * 4;
  if (p || wb) {                                         // LDRD, STRD
    plain(rt, rt2);
    if (rn === 15 && (wb || !load)) throw unpredictable('the PC as the base');
    if (load && rt === rt2) throw unpredictable('the same register loaded twice');
    if (wb && (rn === rt || rn === rt2)) throw unpredictable('the register loaded or stored is the base written back');
    const base = rn === 15 ? r[15] & ~3 : r[rn], after = (u ? base + imm : base - imm) >>> 0, a = p ? after : base;
    if (load) {
      const lo = cpu.load(a, 4), hi = cpu.load(a + 4, 4);
      if (wb) r[rn] = after;
      r[rt] = lo; r[rt2] = hi;
    } else {
      cpu.store(a, 4, r[rt]);
      cpu.store(a + 4, 4, r[rt2]);
      if (wb) r[rn] = after;
    }
    return;
  }
  const registers = 'an exclusive\'s registers';
  if (!u) {                                              // LDREX, STREX at an offset
    plain(rt);
    if (rn === 15) throw unpredictable(registers);
    if (load) {
      if (rt2 !== 15) throw unpredictable('bits 11 to 8 not 1');
      loadExclusive(cpu, r[rn] + imm >>> 0, 4, rt, 0);
      return;
    }
    plain(rt2);
    if (rt2 === rn || rt2 === rt) throw unpredictable(registers);
    storeExclusive(cpu, r[rn] + imm >>> 0, 4, rt2, rt, 0);
    return;
  }
  const op = (w >>> 4) & 15, size = SIZES[op], rd = w & 15;
  if (load && op < 2) {                                  // TBB, TBH: a branch forward by twice what the table says
    if (rn === 13) plain(rn);
    plain(rd);
    if ((w & 0xff00) !== 0xf000) throw unpredictable('a table branch\'s fields');
    lastInIt(it, 'a branch');
    const n = op ? cpu.load(r[rn] + 2 * r[rd], 2) : cpu.load(r[rn] + r[rd], 1);
    cpu.next = (r[15] + 2 * n) >>> 0;
    return;
  }
  if (!size) throw undefinedInstruction('no exclusive load or store');
  plain(rt);
  if (size === 8) plain(rt2); else if (rt2 !== 15) throw unpredictable('bits 11 to 8 not 1');
  if (rn === 15) throw unpredictable(registers);
  if (load) {
    if (rd !== 15) throw unpredictable('bits 3 to 0 not 1');
    if (size === 8 && rt === rt2) throw unpredictable('the same register loaded twice');
    loadExclusive(cpu, r[rn], size, rt, rt2);
    return;
  }
  plain(rd);
  if (rd === rn || rd === rt || (size === 8 && rd === rt2)) throw unpredictable(registers);
  storeExclusive(cpu, r[rn], size, rd, rt, rt2);
}

/** One register's loads and stores, and the preloads: a byte's or a halfword's load to the PC, a hint. */
export function loadStore(cpu, w, it) {
  const r = cpu.r, signed = !!(w & (1 << 24)), up = w & (1 << 23), code = (w >>> 21) & 3, load = !!(w & (1 << 20));
  const rn = (w >>> 16) & 15, rt = (w >>> 12) & 15, size = 1 << code;
  if (code === 3 || (signed && code === 2)) throw undefinedInstruction('no 32-bit load or store');
  if (rn === 15 && !load) throw undefinedInstruction('a store at the PC');
  let address, after = 0, wb = false, unprivileged = false;
  if (rn === 15) address = (r[15] & ~3) + (up ? w & 0xfff : -(w & 0xfff));
  else if (up) address = r[rn] + (w & 0xfff);
  else if (w & 0x800) {
    const p = w & 0x400, imm = w & 255;
    wb = !!(w & 0x100);
    if (!p && !wb) throw undefinedInstruction('no 32-bit load or store');
    unprivileged = !!(p && w & 0x200 && !wb);
    after = (w & 0x200 ? r[rn] + imm : r[rn] - imm) >>> 0;
    address = p ? after : r[rn];
  } else {
    if (w & 0x7c0) throw undefinedInstruction('no 32-bit load or store');
    plain(w & 15);
    address = r[rn] + (r[w & 15] << ((w >>> 4) & 3) >>> 0);
  }
  if (rt === 15) {
    if (load && size < 4 && !wb && !unprivileged) return;   // PLD, PLDW, PLI, and the hints not allocated
    if (!load || size < 4 || unprivileged) throw unpredictable('the PC loaded or stored');
    lastInIt(it, 'a branch');
  }
  if (rt === 13 && (size < 4 || unprivileged)) plain(rt);
  if (wb && rn === rt) throw unpredictable('the register loaded or stored is the base written back');
  transfer(cpu, load, size, signed, rt, address >>> 0, wb ? rn : null, after);
}
