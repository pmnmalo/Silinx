// silinx-riscv - the control and status registers (#9232), Zicsr's: their addresses' rules (bits 9:8 the least mode that
// reaches one, bits 11:10 both set a read-only one: an access against them is an illegal instruction) and the machine
// mode's standard ones (the Privileged Architecture). What a chip has otherwise is its core's profile (profiles.js): the
// values of its identification, its mtvec, its own registers, the standard ones it has not (`without`).
//
// A register is { name, get(), set(v), readOnly }: get and set take and give 32-bit integers.

const MIE = 1 << 3, MPIE = 1 << 7, MPP = 3 << 11, MPRV = 1 << 17, TW = 1 << 21;

export class Csrs {
  constructor(cpu, profile) {
    this.cpu = cpu;
    this.table = new Map();
    standard(this, cpu, profile);
    for (const n of profile.without ?? []) this.table.delete(n);
    profile.csrs?.(this, cpu);
  }

  /** Register `n` defined (again: a part's own takes the place of the core's). */
  define(n, name, get, set = null) {
    this.table.set(n, { name, get, set, readOnly: !set });
  }

  /** A register that keeps what is written of `mask`. */
  store(n, name, { reset = 0, mask = -1 } = {}) {
    let v = reset | 0;
    this.define(n, name, () => v, (x) => { v = x & mask; });
    this.table.get(n).reset = () => { v = reset | 0; };
  }

  /** The registers that store() keeps, back to their reset values. */
  reset() { for (const c of this.table.values()) c.reset?.(); }

  /** Register `n` for an access from the hart's mode now, a write or not; null when it is an illegal one. */
  access(n, writes) {
    const c = this.table.get(n);
    if (!c || c.hidden || ((n >>> 8) & 3) > this.cpu.mode || (writes && (c.readOnly || n >>> 10 === 3))) return null;
    return c;
  }

  /** Why an access to `n` is illegal, in words. */
  why(n, writes) {
    const c = this.table.get(n), at = `CSR 0x${n.toString(16).toUpperCase().padStart(3, '0')}`;
    if (!c) return `no ${at}`;
    if (c.hidden || ((n >>> 8) & 3) > this.cpu.mode) return `${c.name} in user mode`;
    return writes ? `${c.name} is read-only` : c.name;
  }
}

/** The machine mode's registers. */
function standard(csrs, cpu, profile) {
  const id = profile.id ?? {};
  const fixed = (n, name, v) => csrs.define(n, name, () => v | 0);
  fixed(0xf11, 'mvendorid', id.vendor ?? 0);
  fixed(0xf12, 'marchid', id.arch ?? 0);
  fixed(0xf13, 'mimpid', id.imp ?? 0);
  fixed(0xf14, 'mhartid', id.hart ?? 0);
  csrs.define(0x300, 'mstatus',
    () => (cpu.mie ? MIE : 0) | (cpu.mpie ? MPIE : 0) | (cpu.mpp ? MPP : 0) | (cpu.mprv ? MPRV : 0) | (cpu.tw ? TW : 0),
    (v) => {
      cpu.mie = (v & MIE) !== 0;
      cpu.mpie = (v & MPIE) !== 0;
      // (machine or user: its lower bit is the one written, both read the same)
      cpu.mpp = v & (1 << 11) ? 3 : 0;
      cpu.mprv = !!profile.mprv && (v & MPRV) !== 0;
      cpu.tw = (v & TW) !== 0;
    });
  // misa: MXL 1 (32 bits), the extensions' letters; written with no effect
  const misa = 0x40000000 | [...`c${cpu.isa.a ? 'a' : ''}imu`].reduce((v, l) => v | (1 << (l.charCodeAt(0) - 97)), 0);
  csrs.define(0x301, 'misa', () => misa, () => {});
  csrs.define(0x305, 'mtvec', () => cpu.mtvec | 0, (v) => { cpu.mtvec = profile.mtvec.write(v) >>> 0; });
  csrs.store(0x340, 'mscratch');
  csrs.define(0x341, 'mepc', () => cpu.mepc | 0, (v) => { cpu.mepc = (v & ~1) >>> 0; });
  csrs.define(0x342, 'mcause', () => cpu.mcause | 0, (v) => { cpu.mcause = (v & (profile.causeMask ?? -1)) >>> 0; });
  csrs.define(0x343, 'mtval', () => cpu.mtval | 0, (v) => { cpu.mtval = v >>> 0; });
  if (cpu.interrupts.csrs) cpu.interrupts.csrs(csrs);
  counters(csrs, cpu);
}

/** mcycle and minstret (64 bits in two registers each), mcounteren, and their user views cycle and instret. */
function counters(csrs, cpu) {
  const high = (v) => Math.floor(v / 2 ** 32) | 0;
  const pair = (n, name, get, set) => {
    csrs.define(n, name, () => get() | 0, (v) => set(Math.floor(get() / 2 ** 32) * 2 ** 32 + (v >>> 0)));
    csrs.define(n + 0x80, `${name}h`, () => high(get()), (v) => set((v >>> 0) * 2 ** 32 + (get() % 2 ** 32)));
  };
  pair(0xb00, 'mcycle', () => cpu.cycles + cpu.cycleOffset, (v) => { cpu.cycleOffset = v - cpu.cycles; });
  // (the instruction that writes it is not counted in it)
  pair(0xb02, 'minstret', () => cpu.instructions + cpu.instretOffset, (v) => { cpu.instretOffset = v - cpu.instructions - 1; });
  csrs.store(0x306, 'mcounteren', { mask: 5 });
  // (user mode reads them with their bit of mcounteren set only)
  const enabled = csrs.table.get(0x306);
  const view = (n, name, of, bit) => {
    csrs.define(n, name, csrs.table.get(of).get);
    Object.defineProperty(csrs.table.get(n), 'hidden', { get: () => cpu.mode !== 3 && !(enabled.get() & bit) });
  };
  view(0xc00, 'cycle', 0xb00, 1);
  view(0xc80, 'cycleh', 0xb80, 1);
  view(0xc02, 'instret', 0xb02, 4);
  view(0xc82, 'instreth', 0xb82, 4);
}
