// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's busy waits in a C program (#10395; core/bench-sim-rp2040-c.js): sleep_ms, busy_wait_us or a loop that
// looks at a pin or at a flag, passed without running each of its turns, the RP2040 left as they would leave it. What it
// shares with the ESP32-C3's (the ranges, the parked chip) is packages/silinx-riscv/src/busy-wait.js; here, one turn of a
// loop of Thumb instructions run apart: rp2040js's own core on a copy of its registers, its loads and stores those of a
// wait, and, for the values that come from the timer, the ranges of their values and of their flags. What is not here (a
// product of the time, the time kept in the memory, a counter's own reads) is no wait: the core runs it.
//
//   const wait = new Rp2040Wait(node);   // its node: { mcu, cycleNs, uarts, entered, step() }
//
// Isomorphic ES module, no DOM.
import { BusyWait, LONGEST, TOP, NOT, UNSURE, only, flip, left, right, and, or, xor } from '../packages/silinx-riscv/src/busy-wait.js';

const FLASH = 0x10000000, SRAM = 0x20000000, SIO = 0xd0000000, TIMER = 0x40054000;
const TIMERAWH = 0x24, TIMERAWL = 0x28;
const FLASH_END = 0x14000000, BOOTROM_END = 0x4000;

// the peripherals' registers that say the same until their next event, their reads with no effect: the timer's alarms and
// interrupts, the UARTs' flags and interrupts, the ADC's CS, the SIO's core, pins, outputs and enables
const STEADY = new Set([
  ...[0x10, 0x14, 0x18, 0x1c, 0x20, 0x34, 0x38, 0x3c, 0x40].map(o => TIMER + o),
  ...[0x40034000, 0x40038000].flatMap(u => [0x18, 0x38, 0x3c, 0x40].map(o => u + o)),
  0x4004c000,
  ...[0x00, 0x04, 0x08, 0x10, 0x20, 0x30, 0x40].map(o => SIO + o),
]);

// the registers' and flags' masks: R0 to R14 bits 0 to 14, then N, Z, C, V
const SP = 1 << 13, LR = 1 << 14, N = 1 << 16, Z = 1 << 17, C = 1 << 18, V = 1 << 19, NZ = N | Z, NZC = NZ | C, ALL = NZC | V;
const FLAGS = [['N', N], ['Z', Z], ['C', C], ['V', V]];
const COND = [Z, C, N, V, C | Z, N | V, N | V | Z];
const r3 = (op, at) => 1 << ((op >> at) & 7);

// the data processing instructions (010000): [the flags written, those read, whether Rdn is read, whether it is written]
const LOGIC = [NZ, 0, 1, 1], SHIFTS = [NZC, C, 1, 1], CARRY = [ALL, C, 1, 1];
const DATA = [LOGIC, LOGIC, SHIFTS, SHIFTS, SHIFTS, CARRY, CARRY, SHIFTS, [NZ, 0, 1, 0], [ALL, 0, 0, 1], [ALL, 0, 1, 0], [ALL, 0, 1, 0], LOGIC, LOGIC, LOGIC, [NZ, 0, 0, 1]];

/** What a Thumb instruction (its second halfword `op2`) reads and writes of the registers and the flags, [read, written]
 *  masks; NOT thrown for one that is no wait's (a sleep, a breakpoint, a special register, an SVC). */
export function uses(op, op2) {
  const top = op >> 11, rd = r3(op, 0), rn = r3(op, 3), rm = r3(op, 6), r8 = r3(op, 8);
  if (top < 3) return [rn, rd | (top || op & 0x7c0 ? NZC : NZ)];
  if (top === 3) return [rn | (op & 0x400 ? 0 : rm), rd | ALL];
  if (top === 4) return [0, r8 | NZ];
  if (top === 5) return [r8, ALL];
  if (top < 8) return [r8, r8 | ALL];
  if (op >> 10 === 0b010000) {
    const [written, read, reads, writes] = DATA[(op >> 6) & 15];
    return [rn | read | (reads ? rd : 0), written | (writes ? rd : 0)];
  }
  if (op >> 10 === 0b010001) {
    const m = (1 << ((op >> 3) & 15)) & 0x7fff, dn = (1 << (((op >> 4) & 8) | (op & 7))) & 0x7fff;
    switch ((op >> 8) & 3) {
      case 0: return [m | dn, dn];
      case 1: return [m | dn, ALL];
      case 2: return [m, dn];
      default: return [m, op & 0x80 ? LR : 0];
    }
  }
  if (top === 9) return [0, r8];
  if (top < 12) return ((op >> 9) & 7) < 3 ? [rn | rm | rd, 0] : [rn | rm, rd];
  if (top < 18) return top & 1 ? [rn, rd] : [rn | rd, 0];
  if (top === 18) return [SP | r8, 0];
  if (top === 19 || top === 21) return [SP, r8];
  if (top === 20) return [0, r8];
  if (top < 24) {
    switch (op >> 8) {
      case 0xb0: return [SP, SP];
      case 0xb2: case 0xba: return [rn, rd];
      case 0xb4: case 0xb5: return [SP | (op & 0xff) | (op & 0x100 ? LR : 0), SP];
      case 0xbc: case 0xbd: return [SP, SP | (op & 0xff)];
      default: if (op === 0xbf00) return [0, 0]; throw NOT;
    }
  }
  if (top === 24) return [r8 | (op & 0xff), r8];
  if (top === 25) return [r8, r8 | (op & 0xff)];
  if (op >> 12 === 0b1101 && ((op >> 8) & 15) < 14) return [COND[(op >> 9) & 7], 0];
  if (top === 28) return [0, 0];
  if (top === 30 && op2 >> 12 & 1 && op2 >> 14 === 3) return [0, LR];
  if (op === 0xf3bf && [0x8f4, 0x8f5, 0x8f6].includes(op2 >> 4)) return [0, 0];
  throw NOT;
}

// the ranges' flags: true, false or null (not the same over the range)
const nz = r => ({ N: r[1] < 2 ** 31 ? false : r[0] >= 2 ** 31 ? true : null, Z: r[0] === r[1] ? r[0] === 0 : r[0] > 0 ? false : null });
const signed = r => { try { const [l, h] = flip(r); return [l - 2 ** 31, h - 2 ** 31]; } catch { return null; } };
const inverse = ([l, h]) => [TOP - 1 - h, TOP - 1 - l];
const bit = ([l, h], k) => (Math.floor(l / 2 ** k) === Math.floor(h / 2 ** k) ? Math.floor(l / 2 ** k) % 2 === 1 : null);

function sum(a, b, carry) {
  const l = a[0] + b[0] + carry, h = a[1] + b[1] + carry, r = only(l, h), sa = signed(a), sb = signed(b);
  // (its signed sum's side: below, in or above 32 bits)
  const side = i => Math.floor((sa[i] + sb[i] + carry + 2 ** 31) / TOP);
  return { r, ...nz(r), C: l >= TOP, V: sa && sb && side(0) === side(1) ? side(0) !== 0 : null };
}
const difference = (a, b, carry = 1) => sum(a, inverse(b), carry);
const logic = r => ({ r, ...nz(r) });
const word = v => [v, v];

function shifted(kind, a, s) {
  if (kind === 0) return s ? { ...logic(left(a, s)), C: bit(a, 32 - s) } : logic(a);
  s ||= 32;
  if (s === 32) { if (kind === 2) throw NOT; return { ...logic([0, 0]), C: bit(a, 31) }; }
  return { ...logic(right(a, s, kind === 2)), C: bit(a, s - 1) };
}

/** An instruction on ranges: `reg(i)` a register's, `carry()` C (0 or 1). { r (its result's range, none for a compare),
 *  its flags }; NOT thrown for one that is not here. */
export function operate(op, reg, carry) {
  const top = op >> 11, d = reg(op & 7), n = reg((op >> 3) & 7), r8 = () => reg((op >> 8) & 7), imm8 = word(op & 0xff);
  const compared = ({ r, ...flags }) => flags;
  if (top < 3) return shifted(top, n, (op >> 6) & 31);
  if (top === 3) { const b = op & 0x400 ? word((op >> 6) & 7) : reg((op >> 6) & 7); return op & 0x200 ? difference(n, b) : sum(n, b, 0); }
  if (top === 5) return compared(difference(r8(), imm8));
  if (top === 6) return sum(r8(), imm8, 0);
  if (top === 7) return difference(r8(), imm8);
  if (op >> 10 === 0b010000) {
    const kind = (op >> 6) & 15;
    switch (kind) {
      case 0: return logic(and(d, n));
      case 1: return logic(xor(d, n));
      case 2: case 3: case 4:
        if (n[0] !== n[1] || !(n[0] & 0xff) || (n[0] & 0xff) > 31) throw NOT;
        return shifted(kind - 2, d, n[0] & 0xff);
      case 5: return sum(d, n, carry());
      case 6: return difference(d, n, carry());
      case 8: return compared(logic(and(d, n)));
      case 9: return difference([0, 0], n);
      case 10: return compared(difference(d, n));
      case 11: return compared(sum(d, n, 0));
      case 12: return logic(or(d, n));
      case 14: return logic(and(d, inverse(n)));
      case 15: return logic(inverse(n));
      default: throw NOT;
    }
  }
  const i = (op >> 3) & 15, k = ((op >> 4) & 8) | (op & 7), m = () => reg(i), dn = () => reg(k);
  // (the PC and the stack pointer by the time)
  if (op >> 10 === 0b010001 && (i === 15 || k === 15 || k === 13)) throw NOT;
  switch (op >> 8) {
    case 0x44: { const a = dn(), b = m(); return { r: only(a[0] + b[0], a[1] + b[1]) }; }
    case 0x45: return compared(difference(dn(), m()));
    case 0x46: return { r: m() };
    case 0xb2: if (op & 0x80) return { r: and(n, word(op & 0x40 ? 0xff : 0xffff)) }; throw NOT;
    default: throw NOT;
  }
}

/** Whether a conditional branch is taken, `flag(name)` a flag (UNSURE thrown by it when it is not known). */
export function taken(cond, flag) {
  const is = [() => flag('Z'), () => flag('C'), () => flag('N'), () => flag('V'), () => flag('C') && !flag('Z'), () => flag('N') === flag('V'), () => flag('N') === flag('V') && !flag('Z')][cond >> 1]();
  return cond & 1 ? !is : is;
}

export class Rp2040Wait extends BusyWait {
  constructor(node) {
    super();
    this.node = node;
    this.core = node.mcu.core;
    this.clock = node.mcu.clock;
    const timer = node.mcu.findPeripheral(TIMER), read = timer.readUint32.bind(timer);
    // (the low word's reading alone: the high one is the same for more than an hour)
    timer.readUint32 = o => { if (o === TIMERAWL) this.timerRead(this.pc() - 2); return read(o); };
    this.reset();
  }

  count() { return this.core.cycles; }
  pc() { return (this.core.registers[15] & ~1) >>> 0; }
  time() { return this.clock.nanos; }
  tick() { return this.node.cycleNs; }
  ready() { return !this.core.waiting && !this.core.interruptsUpdated && !this.node.entered && this.node.mcu.pio.every(p => p.stopped); }

  // whether the clock's ns are sums with nothing lost: whole numbers of 1/1024 ns, at 125 MHz (8 ns) and not at 133
  exact() { const ns = this.clock.nanos; return Number.isInteger(this.node.cycleNs * 1024) && Number.isInteger(ns * 1024) && ns < 2 ** 42; }

  // what the sums of `ns` of cycles may lose, at the most
  lost(ns) { return this.exact() ? 0 : (ns / this.node.cycleNs + LONGEST) * (this.clock.nanos + ns) * 2 ** -52; }

  // its next event: the clock's next alarm, a byte leaving a UART's TX FIFO (its flags' alone, no alarm)
  due() {
    const now = this.clock.nanos;
    let at = Math.min(this.clock.nextAlarm?.nanos ?? Infinity, now + 2 ** 40);
    for (const s of this.node.uarts) { const end = s.ends?.find(e => e > now * 1000); if (end !== undefined) at = Math.min(at, end / 1000 - 1); }
    return (at - now - this.lost(at - now)) / this.node.cycleNs;
  }

  move(cycles, parked) {
    this.core.cycles += cycles;
    if (!parked.marks) this.clock.nanosCounter += cycles * this.node.cycleNs;
    else if (cycles < 0) this.clock.nanosCounter = parked.marks[0];
  }

  skipped() {}
  step() { return this.node.step(); }

  enter() {
    if (!super.enter()) return false;
    // (a clock whose sums lose something: added one by one, as the core's; the time at its last two turns' starts kept)
    if (!this.exact()) Object.assign(this.parked, { marks: [this.time(), this.time()], turn: 0, i: 0 });
    return true;
  }

  to(t) {
    const p = this.parked;
    if (!p.marks) return super.to(t);
    const { steps, cycles, count } = p, ns = steps.map((n, i) => (n - (i ? steps[i - 1] : 0)) * this.node.cycleNs), from = p.at;
    let { i, turn } = p, now = this.time();
    while (now < t && turn < p.end) {
      now += ns[i];
      p.at = turn + steps[i];
      if (++i === count) { i = 0; turn += cycles; p.marks = [p.marks[1], now]; }
    }
    Object.assign(p, { i, turn });
    this.core.cycles += p.at - from;
    this.clock.nanosCounter = now;
    return now >= t;
  }

  /** One turn from the PC, begun at `start` (ns) or up to `turns` turns of `cycles` later: { cycles, count, steps }. */
  turn(turns, start, cycles) {
    const { core, node } = this, { mcu, cycleNs } = node, span = turns * cycles * cycleNs, lost = this.lost(span), first = this.pc();
    const range = new Array(16).fill(null), unsure = {}, steps = [];
    let at = 0, read = 0, written = 0, got = null;
    const memory = (a) => a < BOOTROM_END || (a >= FLASH && a < FLASH_END) || inRam(a);
    const inRam = (a) => a >= SRAM && a < SRAM + mcu.sram.length;
    // rp2040js's core on the copy, its buses these
    const bus = {
      logger: mcu.logger,
      onBreak() { throw NOT; },
      readUint32(address) {
        const a = address >>> 0;
        if (memory(a)) return mcu.readUint32(a);
        const part = a === TIMER + TIMERAWL ? 0 : a === TIMER + TIMERAWH ? 1 : null;
        if (part === null) { if (!STEADY.has(a)) throw NOT; return mcu.readUint32(a) >>> 0; }
        const us = [start + at * cycleNs - lost, start + at * cycleNs + span + lost].map(ns => Math.floor(ns / 1000)), high = us.map(v => Math.floor(v / TOP));
        if (!part && high[0] !== high[1]) throw UNSURE;
        got = part ? high : us.map(v => v % TOP);
        return got[0];
      },
      readUint16(address) { if (!memory(address >>> 0)) throw NOT; return mcu.readUint16(address >>> 0); },
      readUint8(address) { if (!memory(address >>> 0)) throw NOT; return mcu.readUint8(address >>> 0); },
      writeUint32(address, value) {
        const a = address >>> 0, v = value >>> 0;
        if (inRam(a) ? mcu.readUint32(a) !== v : !noEffect(mcu.sio, a - SIO, v)) throw NOT;
      },
      writeUint16(address, value) { if (!inRam(address >>> 0) || mcu.readUint16(address >>> 0) !== (value & 0xffff)) throw NOT; },
      writeUint8(address, value) { if (!inRam(address >>> 0) || mcu.readUint8(address >>> 0) !== (value & 0xff)) throw NOT; },
    };
    const copy = Object.assign(Object.create(core), { registers: Uint32Array.from(core.registers), rp2040: bus, cycles: 0, N: core.N, Z: core.Z, C: core.C, V: core.V }), x = copy.registers;
    const reg = i => range[i] ?? [x[i], x[i]];
    const flag = name => { if (unsure[name]) throw UNSURE; return copy[name]; };
    do {
      if (steps.length === LONGEST) throw NOT;
      const pc = (x[15] & ~1) >>> 0, op = bus.readUint16(pc), wide = op >> 11 > 28, op2 = wide ? bus.readUint16(pc + 2) : 0;
      const [r, w] = uses(op, op2);
      read |= r & ~written;
      written |= w;
      let ranged = false, result = null;
      for (let i = 0; i < 15; i++) if (r & (1 << i) && range[i]) ranged = true;
      for (const [name, mask] of FLAGS) if (r & mask && unsure[name]) ranged = true;
      got = null;
      if (!ranged) {
        at += copy.executeInstruction();
        // (the time read by an LDR of its own, into its register)
        if (got && !(op >> 11 === 13 || op >> 9 === 0b0101100)) throw NOT;
        for (const [name, mask] of FLAGS) if (w & mask) unsure[name] = false;
      } else if (op >> 12 === 0b1101) {
        // (a flag that is not the same over the range)
        const goes = taken((op >> 8) & 15, flag);
        x[15] = goes ? pc + 4 + ((op << 24) >> 23) : pc + 2;
        at += goes ? 2 : 1;
      } else {
        const o = operate(op, reg, () => (flag('C') ? 1 : 0));
        for (const [name, mask] of FLAGS) if (w & mask && name in o) { unsure[name] = o[name] === null; copy[name] = !!o[name]; }
        result = o.r ?? null;
        x[15] += 2;
        at++;
      }
      for (let i = 0; i < 15; i++) if (w & (1 << i)) { const v = result ?? got; range[i] = v && v[0] !== v[1] ? v : null; if (result) x[i] = result[0]; }
      steps.push(at);
    } while (((x[15] & ~1) >>> 0) !== first);
    const both = read & written;
    for (let i = 0; i < 15; i++) if (both & (1 << i) && (range[i] || x[i] !== core.registers[i])) throw NOT;
    for (const [name, mask] of FLAGS) if (both & mask && (unsure[name] || copy[name] !== core[name])) throw NOT;
    return { cycles: at, count: steps.length, steps };
  }
}

// whether a write to the SIO (its offset `o`) changes nothing: its outputs and their enables as they are
function noEffect(sio, o, v) {
  const now = o >= 0x10 && o < 0x20 ? sio.gpioValue : o >= 0x20 && o < 0x30 ? sio.gpioOutputEnable : null;
  if (now === null) return false;
  switch (o & 0xf) {
    case 0x0: return ((v & 0x3fffffff) ^ now) === 0;
    case 0x4: return (v & 0x3fffffff & ~now) === 0;
    case 0x8: return (v & now) === 0;
    case 0xc: return (v & 0x3fffffff) === 0;
    default: return false;
  }
}
