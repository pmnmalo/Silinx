// silinx-msp430 - the MSP430X's own instructions (#6648), with no extension word (SLAU445 §4.5.2 and §4.6.1): the
// address instructions MOVA, CMPA, ADDA, SUBA (20-bit register data), RRCM, RRAM, RLAM, RRUM (1 to 4 bits), CALLA,
// PUSHM and POPM. The MSP430 CPU has none of them: they are illegal on the G2553.

import { C, SR_MASK } from './devices.js';
import { PC, SR } from './operands.js';
import { setFlags, add } from './alu.js';
import { addressCycles, callaCycles, pushmCycles, rrmCycles } from './cycles.js';

const M20 = 0xfffff;
const sext16 = (w) => (w & 0x8000 ? w - 0x10000 : w);

/** An instruction of 0x0000-0x0FFF: MOVA, CMPA, ADDA, SUBA, RRCM, RRAM, RLAM, RRUM. */
export function execAddress(cpu, op) {
  const hi = (op >> 8) & 0xf, id = (op >> 4) & 0xf, dst = op & 0xf;
  const reg = (r, v) => { cpu.r[r] = r === PC ? v & 0xffffe : r === SR ? v & SR_MASK : v & M20; };
  const into = (r) => (r === PC ? 'pc' : 'reg');
  switch (id) {
    case 0x0: reg(dst, cpu.bus.read20(cpu.r[hi])); return addressCycles('MOVA', 'ind', into(dst));
    case 0x1: {
      const a = cpu.r[hi];
      cpu.r[hi] = (a + 4) & M20;
      reg(dst, cpu.bus.read20(a));
      return addressCycles('MOVA', 'inc', into(dst));
    }
    case 0x2: reg(dst, cpu.bus.read20((hi << 16) | cpu.fetch())); return addressCycles('MOVA', 'abs', into(dst));
    case 0x3: {
      const at = cpu.r[PC], x = sext16(cpu.fetch());
      const base = hi === PC ? at : cpu.r[hi];
      reg(dst, cpu.bus.read20((base + x) & M20));
      return addressCycles('MOVA', hi === PC ? 'sym' : 'idx', into(dst));
    }
    case 0x4: case 0x5: return rrm(cpu, op);
    case 0x6: cpu.bus.write20((dst << 16) | cpu.fetch(), cpu.r[hi]); return addressCycles('MOVA', 'reg', 'mem');
    case 0x7: {
      const at = cpu.r[PC], x = sext16(cpu.fetch());
      const base = dst === PC ? at : cpu.r[dst];
      cpu.bus.write20((base + x) & M20, cpu.r[hi]);
      return addressCycles('MOVA', 'reg', 'mem');
    }
    case 0x8: case 0x9: case 0xa: case 0xb: {
      const imm = (hi << 16) | cpu.fetch();
      return arith(cpu, ['MOVA', 'CMPA', 'ADDA', 'SUBA'][id - 8], imm, dst, 'imm', reg);
    }
    case 0xc: case 0xd: case 0xe: case 0xf:
      return arith(cpu, ['MOVA', 'CMPA', 'ADDA', 'SUBA'][id - 12], cpu.r[hi] & M20, dst, 'reg', reg);
    default: return cpu.illegal(op);
  }
}

function arith(cpu, name, src, dst, kind, reg) {
  const into = dst === PC ? 'pc' : 'reg';
  if (name === 'MOVA') { reg(dst, src); return addressCycles(name, kind, into); }
  const d = cpu.r[dst] & M20;
  const r = name === 'ADDA' ? add(d, src, 0, 20) : add(d, ~src & M20, 1, 20);
  if (name !== 'CMPA') reg(dst, r.value);
  cpu.r[SR] = setFlags(cpu.r[SR], r.flags);
  return addressCycles(name, kind, into);
}

/** RRCM, RRAM, RLAM, RRUM (.A on 20 bits, .W on 16 with bits 19:16 cleared): n shifts, C the last bit out; V 0 but
 *  RLAM's (undefined in SLAU445: set here when a shift changed the sign). */
function rrm(cpu, op) {
  const n = ((op >> 10) & 3) + 1, kind = (op >> 8) & 3, size = op & 0x10 ? 16 : 20, r = op & 0xf;
  const msb = size === 20 ? 0x80000 : 0x8000, mask = size === 20 ? M20 : 0xffff;
  let v = cpu.r[r] & mask, c = cpu.r[SR] & C ? 1 : 0, ovf = false;
  for (let i = 0; i < n; i++) {
    if (kind === 2) {                              // RLAM
      const out = v & msb ? 1 : 0;
      const nv = (v << 1) & mask;
      if ((nv & msb) !== (v & msb)) ovf = true;
      v = nv; c = out;
    } else {
      const out = v & 1;
      const top = kind === 0 ? (c ? msb : 0) : kind === 1 ? v & msb : 0;   // RRCM, RRAM, RRUM
      v = (v >>> 1) | top; c = out;
    }
  }
  cpu.r[r] = r === PC ? v & 0xffffe : v;
  cpu.r[SR] = setFlags(cpu.r[SR], { n: v & msb, z: v === 0, c, v: kind === 2 ? ovf : false });
  return rrmCycles(n);
}

/** CALLA (0x1340-0x13BF): the 20-bit return address pushed (its bits 19:16 first, at the higher word), PC the target. */
export function execCalla(cpu, op) {
  const mode = (op >> 4) & 0xf, r = op & 0xf;
  let to, kind;
  switch (mode) {
    case 0x4: to = cpu.r[r]; kind = 'reg'; break;
    case 0x5: { const x = sext16(cpu.fetch()); to = cpu.bus.read20((cpu.r[r] + x) & M20); kind = 'idx'; break; }
    case 0x6: to = cpu.bus.read20(cpu.r[r]); kind = 'ind'; break;
    case 0x7: { const a = cpu.r[r]; cpu.r[r] = (a + 4) & M20; to = cpu.bus.read20(a); kind = 'inc'; break; }
    case 0x8: to = cpu.bus.read20((r << 16) | cpu.fetch()); kind = 'abs'; break;
    case 0x9: { const at = cpu.r[PC]; to = cpu.bus.read20((at + ((r << 16) | cpu.fetch())) & M20); kind = 'sym'; break; }
    case 0xb: to = (r << 16) | cpu.fetch(); kind = 'imm'; break;
    default: return cpu.illegal(op);
  }
  cpu.push20(cpu.r[PC]);
  cpu.r[PC] = to & 0xffffe;
  return callaCycles(kind, mode === 0x5 && r === 1);
}

/** PUSHM.A / .W (0x1400, 0x1500: Rdst first, then the n - 1 below it) and POPM.A / .W (0x1600, 0x1700: the lowest,
 *  Rdst - n + 1, first). A .W pops bits 19:16 cleared. */
export function execPushPopM(cpu, op) {
  const n = ((op >> 4) & 0xf) + 1, r = op & 0xf, a = !(op & 0x100);
  if (op & 0x200) {
    for (let i = 0; i < n; i++) {
      const k = (r + i) & 0xf;
      const v = a ? cpu.pop20() : cpu.pop16();
      cpu.r[k] = k === SR ? v & SR_MASK : k === PC ? v & 0xffffe : v;
    }
  } else {
    for (let i = 0; i < n; i++) {
      const v = cpu.r[(r - i) & 0xf];
      if (a) cpu.push20(v); else cpu.push16(v);
    }
  }
  return pushmCycles(n, a);
}
