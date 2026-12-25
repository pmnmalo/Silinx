// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq PS's program simulated (#4689, part 5a of #4688): its bare-metal C run by Silinx's C interpreter
// (core/c-interp.js, program: true), behavioural and said so: no ARM instruction emulated, each step of the interpreter
// one clock of the Cortex-A9 (1.5 ns at 666.7 MHz), the PS as set up by Silinx's ps7_init (its clocks, its MIO). The
// program's memory-mapped registers are this model's (UG585's appendix B):
//   - its UART (UART0 or UART1, the board's): CR, MR, BRGR, BDIV kept; a byte written to its FIFO while TX is on sent at
//     the baud its BRGR and BDIV make from the UART's clock (8N1: 10 bits), each byte's start time and its end; SR says
//     TXFULL while 64 bytes wait, TXEMPTY once all are sent, RXEMPTY always (nothing received);
//   - GPIO bank 0 (MIO 0-31): DATA_0, MASK_DATA_0_LSW / MSW, DIRM_0, OEN_0; an output pin's changes (DIRM and OEN set),
//     each with its time; DATA_0_RO the pins as driven;
//   - GPIO banks 2 and 3 (#9245): the 64 lines over EMIO to the PL (bank 2 the lines 0-31, bank 3 32-63), the same
//     registers, each 0 at reset (UG585's register pages gpio DATA_2 … OEN_3). As UG585's EMIO Signals says, an output
//     (DIRM set) is its DATA whatever its OEN is, its enable, EMIOGPIOTN, is DIRM & OEN, and DATA_2_RO / DATA_3_RO read
//     the PL's inputs, not the outputs: `emio` gives them (emio.read(bank, t), 32 lines), low with none;
//   - M_AXI_GP0's window, 0x40000000 to 0x7FFFFFFF: the PL's registers, each read and write given to `pl` (pl.read(off,
//     t), pl.write(off, value, t): the PL's simulation, part 5c) or, with none, kept (a read the last value written);
//   - the DDR's addresses, when the PS's program is linked there (`ps.mem`, #4692: core/zynq-ps-memory.js): bytes kept as
//     written, 0 before (on the chip, anything); its controller's registers are none of the model's: ps7_init has set it up;
//   - with a register map's interrupt (`gic`, core/zynq-ps-gic.js, #4692), the interrupt controller's registers of the PL's IRQ_F2P[0];
//   - any other address: the run stops there, said (its address, that the PS's model has no register there).
// Isomorphic ES module, no DOM.
//
//   const r = runPs(source, { ps: nodePs(n), file: 'zybo/ps/main.c', untilNs: 1e6 });
//   r -> { ok, error, output, uart: { baud, bytes: [{ byte, t, end }] }, gpio: [{ mio, value, t }], emio: [{ line, value, oe, t }],
//          pl: [{ op, off, value, t }], steps, time }   (times in ps)
import { simulateC, Stop } from './c-interp.js';
import { ps7Init } from './zynq-ps7.js';
import { UART_BASE } from './zynq-ps.js';
import { SparseMemory, psMemory } from './zynq-ps-memory.js';

export const GP0_BASE = 0x40000000, GP0_END = 0x80000000;
const GPIO_BASE = 0xE000A000, FIFO_DEPTH = 64;
const hex = (a) => `0x${a.toString(16).toUpperCase().padStart(8, '0')}`;

/** The PS's registers as the program sees them, at the times its steps make (cyclePs: one step, in ps); the hooks of
 *  simulateC's mmio (read, write). */
export function psModel(ps, { pl = null, emio = null, gic = null } = {}) {
  const clocks = ps7Init(ps).clocks;
  const cyclePs = 1e12 / clocks.cpu, uartBase = UART_BASE[ps.uart.id];
  // (the UART's registers at their reset values: CR 0x128, BRGR 0x28B, BDIV 15)
  const u = { cr: 0x128, mr: 0, brgr: 0x28b, bdiv: 15, bytes: [] };
  const g = { out: 0, dirm: 0, oen: 0, driven: 0 };
  // (GPIO banks 2 and 3, over EMIO: DATA, DIRM, OEN; the lines and enables as last given to the PL)
  const banks = [2, 3].map((id) => ({ id, out: 0, dirm: 0, oen: 0, o: 0, tn: 0 }));
  const m = { cyclePs, uart: u, gpio: [], emio: [], pl: [], plRegs: new Map(), error: null };
  // (what the program did that cannot be done again for nothing: a pin changed, a byte written to the FIFO, an access to the PL, a write of the DDR)
  let did = 0;
  const now = (steps) => Math.round(steps * cyclePs);
  // (the DDR's: its bounds, its bytes; none with a program in the on-chip memory)
  const mem = psMemory(ps), ddr = mem.id === 'ddr' ? new SparseMemory() : null;
  m.inDdr = (a) => ddr !== null && a >= mem.start && a < mem.end;
  m.baud = () => clocks.uart / (u.brgr * (u.bdiv + 1));
  // (the bytes go out one after another, their times increasing: those not started yet at t are the last ones, at most
  // the FIFO's, and the line is busy while the last one is, #6261: not every byte sent scanned at each SR read)
  const waiting = (t) => { let n = 0; for (let i = u.bytes.length - 1; i >= 0 && u.bytes[i].t > t; i--) n++; return n; };
  const busyAt = (t) => (u.bytes.at(-1)?.end ?? 0) > t;
  const drive = (t) => {
    const en = (g.dirm & g.oen) >>> 0, v = (g.out & en) >>> 0;
    for (let i = 0; i < 32; i++) {
      const bit = 2 ** i, was = Math.floor(g.driven / bit) % 2, is = Math.floor(v / bit) % 2;
      if (Math.floor(en / bit) % 2 && was !== is) { m.gpio.push({ mio: i, value: is, t }); did++; }
    }
    g.driven = v;
  };
  const driveEmio = (b, t) => {
    const o = (b.out & b.dirm) >>> 0, tn = (b.dirm & b.oen) >>> 0, diff = (o ^ b.o) | (tn ^ b.tn);
    for (let i = 0; i < 32; i++) if ((diff >>> i) & 1) { m.emio.push({ line: (b.id - 2) * 32 + i, value: (o >>> i) & 1, oe: (tn >>> i) & 1, t }); did++; }
    b.o = o; b.tn = tn;
  };
  // banks 2 and 3's registers by their address: [the bank, its register]
  const emioRegs = new Map(banks.flatMap((b) => [['lsw', 8 * b.id], ['msw', 8 * b.id + 4], ['out', 0x40 + 4 * b.id], ['ro', 0x60 + 4 * b.id],
    ['dirm', 0x204 + 0x40 * b.id], ['oen', 0x208 + 0x40 * b.id]].map(([name, off]) => [GPIO_BASE + off, [b, name]])));
  const stop = (addr, what, steps) => {
    m.error = { message: `the program ${what} ${hex(addr)}, where the PS's model has no register (its UART${ps.uart.id}, GPIO banks 0, 2 and 3 and M_AXI_GP0's window ${hex(GP0_BASE)} to ${hex(GP0_END - 1)} are simulated)`, t: now(steps) };
    throw new Stop(m.error.message);
  };
  m.read = (addr, bytes, steps) => {
    // (eight bytes: two words, a Number holding 53 bits)
    if (m.inDdr(addr)) return bytes > 4 ? BigInt(ddr.read(addr, 4)) | (BigInt(ddr.read(addr + 4, bytes - 4)) << 32n) : BigInt(ddr.read(addr, bytes));
    const t = now(steps);
    if (addr >= GP0_BASE && addr < GP0_END) {
      const off = addr - GP0_BASE, value = pl ? BigInt(pl.read(off, t)) : (m.plRegs.get(off) ?? 0n);
      m.pl.push({ op: 'read', off, value, t });
      did++;
      return value;
    }
    if (addr >= uartBase && addr < uartBase + 0x48) {
      switch (addr - uartBase) {
        case 0x00: return BigInt(u.cr);
        case 0x04: return BigInt(u.mr);
        case 0x18: return BigInt(u.brgr);
        case 0x34: return BigInt(u.bdiv);
        case 0x2C: { const busy = busyAt(t); return BigInt((waiting(t) >= FIFO_DEPTH ? 1 << 4 : 0) | (busy ? 0 : 1 << 3) | (1 << 1)); }
        default: return 0n;
      }
    }
    const e = emioRegs.get(addr);
    // (a MASK_DATA's low half the data's, its mask written only)
    if (e) return BigInt(e[1] === 'ro' ? (emio?.read(e[0].id, t) ?? 0) >>> 0 : e[1] === 'lsw' ? e[0].out & 0xffff : e[1] === 'msw' ? e[0].out >>> 16 : e[0][e[1]]);
    const held = gic?.read(addr, t) ?? null;
    if (held !== null) { did++; return BigInt(held); }
    switch (addr) {
      case GPIO_BASE + 0x40: return BigInt(g.out);
      case GPIO_BASE + 0x60: return BigInt(g.driven);
      case GPIO_BASE + 0x204: return BigInt(g.dirm);
      case GPIO_BASE + 0x208: return BigInt(g.oen);
      default: return stop(addr, 'reads', steps);
    }
  };
  m.write = (addr, bytes, value, steps) => {
    if (m.inDdr(addr)) {
      did++;
      ddr.write(addr, Math.min(bytes, 4), Number(BigInt.asUintN(32, value)));
      if (bytes > 4) ddr.write(addr + 4, bytes - 4, Number(BigInt.asUintN(32, value >> 32n)));
      return;
    }
    const t = now(steps), v = Number(BigInt.asUintN(32, value));
    if (addr >= GP0_BASE && addr < GP0_END) {
      const off = addr - GP0_BASE;
      if (pl) pl.write(off, BigInt(v), t); else m.plRegs.set(off, BigInt(v));
      m.pl.push({ op: 'write', off, value: BigInt(v), t });
      did++;
      return;
    }
    if (addr >= uartBase && addr < uartBase + 0x48) {
      switch (addr - uartBase) {
        case 0x00: u.cr = v & 0x1ff; return;
        case 0x04: u.mr = v & 0x3ff; return;
        case 0x18: u.brgr = v & 0xffff; return;
        case 0x34: u.bdiv = v & 0xff; return;
        case 0x30: {
          did++;
          // (sent once the bytes before it are, while TX is on: CR's TXEN set, TXDIS clear; lost on a full FIFO)
          if (!(u.cr & 0x10) || (u.cr & 0x20) || waiting(t) >= FIFO_DEPTH) return;
          const start = Math.max(t, u.bytes.at(-1)?.end ?? 0), end = start + Math.round(10 * 1e12 / m.baud());
          u.bytes.push({ byte: v & 0xff, t: start, end });
          return;
        }
        default: return;
      }
    }
    // (MASK_DATA_n_LSW / MSW write the bits their mask leaves clear)
    const half = (old) => ((old & (v >>> 16)) | (v & 0xffff & ~(v >>> 16))) & 0xffff;
    const e = emioRegs.get(addr);
    if (e) {
      const [b, name] = e;
      if (name === 'lsw') b.out = ((b.out & 0xffff0000) | half(b.out & 0xffff)) >>> 0;
      else if (name === 'msw') b.out = ((half(b.out >>> 16) << 16) | (b.out & 0xffff)) >>> 0;
      else if (name !== 'ro') b[name] = v;   // (DATA_n_RO: a read only one)
      driveEmio(b, t);
      return;
    }
    if (gic?.write(addr, v)) { did++; return; }
    switch (addr) {
      case GPIO_BASE + 0x40: g.out = v; break;
      case GPIO_BASE + 0x00: g.out = ((g.out & 0xffff0000) | half(g.out & 0xffff)) >>> 0; break;
      case GPIO_BASE + 0x04: g.out = ((half(g.out >>> 16) << 16) | (g.out & 0xffff)) >>> 0; break;
      case GPIO_BASE + 0x204: g.dirm = v; break;
      case GPIO_BASE + 0x208: g.oen = v; break;
      default: return stop(addr, 'writes', steps);
    }
    drive(t);
  };
  /** Its state (its registers, how much the program did): the same twice, what the program wrote between them changed nothing. */
  m.state = () => [did, u.cr, u.mr, u.brgr, u.bdiv, g.out, g.dirm, g.oen, ...banks.flatMap((b) => [b.out, b.dirm, b.oen])];
  /** The steps before which a read of the word at `addr`, its last one at `steps`, gives that value again with nothing written: SR's
   *  until a byte's end or, 64 waiting, the start of one; a line's from outside as long as `emio` says (emio.until(bank): a
   *  time, in ps); the others for ever. */
  m.until = (addr, steps) => {
    const e = emioRegs.get(addr);
    const before = (t) => Math.floor((t - 1) / cyclePs);
    if (e) return e[1] === 'ro' && emio ? before(emio.until?.(e[0].id) ?? 1) : Infinity;
    const end = u.bytes.at(-1)?.end ?? 0, t = now(steps);
    if (addr !== uartBase + 0x2c || end <= t) return Infinity;
    return before(Math.min(end, waiting(t) >= FIFO_DEPTH ? u.bytes.at(-FIFO_DEPTH).t : end));
  };
  return m;
}

/** What a program does to its PS's model `m` in a turn of a loop (#10589): look(), the turn begins; read(addr, steps), it read the
 *  word at `addr`; still(), the steps before which all it read since look() holds its value, 0 when it changed something. */
export function modelWatch(m) {
  let holds = 0, state = null;
  return {
    look() { holds = Infinity; state = m.state(); },
    read(addr, steps) { if (holds > 0) holds = Math.min(holds, m.until(addr, steps)); },
    still() { const h = holds; holds = 0; return m.state().every((v, i) => v === state[i]) ? h : 0; },
  };
}

/** The program `source` run on PS `ps` (a board's, nodePs(n)) up to `untilNs` of its time, or until it returns or stops. */
export function runPs(source, { ps, file = 'main.c', untilNs = 1e6, pl = null, emio = null, onCall = null, maxSteps = 50_000_000 } = {}) {
  const m = psModel(ps, { pl, emio });
  const until = untilNs * 1000;
  const clock = { every: 1000, fn: (steps) => { if (steps * m.cyclePs >= until) throw new Stop('its time'); } };
  const r = simulateC(source, { file, program: true, mmio: m, clock, onCall, maxSteps });
  const error = m.error ? { line: null, col: null, message: m.error.message } : r.error ?? (r.ok ? null : r.diagnostics.find((d) => d.severity === 'error') ?? null);
  return { ok: r.ok && !m.error, error, diagnostics: r.diagnostics, output: r.output, uart: { baud: m.baud(), bytes: m.uart.bytes }, gpio: m.gpio, emio: m.emio, pl: m.pl,
    steps: r.steps, time: Math.round(r.steps * m.cyclePs) };
}
