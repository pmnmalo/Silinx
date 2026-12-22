// silinx-riscv - the A extension (#9232): LR.W, SC.W and the AMOs, for a core that has it (the ESP32-C3's has not). One
// hart: the reservation is the address LR.W read, kept until the next SC.W or a trap's return; aq and rl order nothing here.
import { Trap, LOAD_MISALIGNED, STORE_MISALIGNED } from './traps.js';
import { illegal, EV_LOAD, EV_STORE } from './exec.js';

const at = (a) => `0x${(a >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;

export function atomic(cpu, w, rd, rs1) {
  const x = cpu.x, a = x[rs1] >>> 0, rs2 = (w >>> 20) & 31, b = x[rs2], f5 = w >>> 27;
  if (f5 === 2) {   // LR.W
    if (rs2) throw illegal(cpu);
    if (a & 3) throw new Trap(LOAD_MISALIGNED, a, `misaligned LR.W at ${at(a)}`);
    const v = cpu.load(a, 4);
    cpu.reservation = a;
    if (rd) x[rd] = v;
    cpu.event = EV_LOAD;
    return cpu.timing.load;
  }
  if (!KNOWN.has(f5)) throw illegal(cpu);
  if (a & 3) throw new Trap(STORE_MISALIGNED, a, `misaligned ${f5 === 3 ? 'SC.W' : 'AMO'} at ${at(a)}`);
  if (f5 === 3) {   // SC.W: 0 when it stored, 1 when it did not
    const held = cpu.reservation === a;
    cpu.reservation = null;
    if (held) cpu.store(a, 4, b);
    if (rd) x[rd] = held ? 0 : 1;
    cpu.event = EV_STORE;
    return cpu.timing.store;
  }
  const old = cpu.amoLoad(a);
  cpu.store(a, 4, amo(f5, old, b));
  if (rd) x[rd] = old;
  cpu.event = EV_LOAD | EV_STORE;
  return cpu.timing.load + cpu.timing.store;
}

const KNOWN = new Set([0, 1, 3, 4, 8, 12, 16, 20, 24, 28]);

function amo(f5, old, b) {
  switch (f5) {
    case 0: return old + b;
    case 1: return b;
    case 4: return old ^ b;
    case 8: return old | b;
    case 12: return old & b;
    case 16: return Math.min(old, b);
    case 20: return Math.max(old, b);
    case 24: return old >>> 0 < b >>> 0 ? old : b;
    default: return old >>> 0 > b >>> 0 ? old : b;
  }
}
