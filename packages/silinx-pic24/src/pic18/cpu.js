// silinx-pic24 - the PIC18's core (#5506), any chip's of device.js: its register file (the banks, the access bank, the
// three FSRs), its program counter and 31-level stack, the table reads and writes, the instruction cycle, the interrupts'
// two priorities, Sleep and the resets. The instructions are in exec.js. The reference is the PIC18FXX2's data sheet
// (DS39564C).
//
// Its shape is the mid-range's (../pic16/cpu.js): step() runs one instruction (or an interrupt's entry), cycles counts the
// instruction cycles (Fosc / 4), readHooks[addr] / writeHooks[addr] are a peripheral's registers, by their address
// (device.js), addClockEvent(fn, cycles) its timing, setFlag(addr, bits) its interrupt request.
//
//   readHooks[addr]() -> value            a register read; undefined: the stored value
//   writeHooks[addr](value, old) -> true when the hook took the write (else its writable bits are stored)

import {
  ERASED, ID_BASE, CONFIG_BASE, DEVID_BASE, VECTOR_HIGH, VECTOR_LOW, NOWHERE, PIC18F452, REG, INDIRECT,
  C, DC, Z, OV, N, IPEN, RI, TO, PD, POR, BOR, STKFUL, STKUNF, GIEH, GIEL,
} from './device.js';
import { DEFAULT_CONFIG, readConfig } from './config.js';
import { execute } from './exec.js';

const {
  TOSU, TOSH, TOSL, STKPTR, PCLATU, PCLATH, PCL, TBLPTRU, TBLPTRH, TBLPTRL, TABLAT, WREG, BSR, STATUS, RCON,
  INTCON, INTCON2, INTCON3, PIR1, PIR2, PIE1, PIE2, IPR1, IPR2,
} = REG;
const INTERRUPT_REGS = new Set([INTCON, INTCON2, INTCON3, PIR1, PIR2, PIE1, PIE2, IPR1, IPR2, RCON]);
/** An interrupt's latency (section 8.0: 3 or 4 cycles): from its flag to the instruction at the vector. */
const LATENCY = 3;
/** The program counter's 21 bits, always even; the table pointer's own increments, 21 bits too (section 5.2.4). */
const PC_MASK = 0x1ffffe, TABLE_STEP = 0x1fffff;
/** A crystal's start-up after Sleep, 1024 periods of it (table 3-1), in instruction cycles: 4 periods each, or 1 with the
 *  PLL, whose own 2 ms to lock are the clock's (not the core's, which has no frequency). */
const CRYSTAL = new Set(['LP', 'XT', 'HS']);
const hex = (v, n = 4) => v.toString(16).toUpperCase().padStart(n, '0');

export class Pic18Cpu {
  /** program: the program memory's words from 0, erased past it; config: the 14 configuration bytes; ids: the ID
   *  locations' eight. */
  constructor(program = [], { config = DEFAULT_CONFIG, ids = [], device = PIC18F452, log = null } = {}) {
    this.device = device;
    this.prog = new Uint16Array(device.flashBytes / 2).fill(ERASED);
    for (let i = 0; i < Math.min(program.length, this.prog.length); i++) this.prog[i] = program[i];
    this.config = readConfig(config);
    this.ids = Uint8Array.from({ length: 8 }, (_, i) => ids[i] ?? 0xff);
    this.mem = new Uint8Array(0x1000);
    this.result = 0;                      // (an operation's flags, exec.js)
    this.stack = new Uint32Array(32);     // (31 levels, from 1; none at 0)
    this.fast = new Uint8Array(3);        // the fast register stack: WREG, STATUS, BSR
    this.holding = new Uint8Array(8).fill(0xff);   // the table writes' holding registers (section 5.2)
    this.readHooks = Object.create(null);
    this.writeHooks = Object.create(null);
    this.buffered = new Set();   // (the registers whose write takes a buffer that their read fills: the timers' low bytes)
    this.onReset = null;    // (cause) after a reset
    this.onClrwdt = null;   // the watchdog cleared (CLRWDT, SLEEP)
    this.onSleep = null;
    this.onWake = null;
    /** The cycles from the wake-up from Sleep to the next instruction: its oscillator's start-up. */
    this.startUp = () => (CRYSTAL.has(this.config.oscillator) ? (this.config.pll ? 1024 : 256) : 0);
    this.cycles = 0;
    this.clockEvents = [];
    this.eventAt = null;
    this.executing = false;
    this.log = log ?? [];
    this.said = new Set();
    this.sleeping = false;
    this.halted = false;    // the program memory is being written: nothing runs until its clock event (section 5.4)
    this.reset('power-on');
  }

  say(kind, text, once = null) {
    if (once != null) { if (this.said.has(once)) return; this.said.add(once); }
    this.log.push({ kind, cycle: this.cycles, pc: this.pc, text });
  }

  get w() { return this.mem[WREG]; }
  set w(v) { this.mem[WREG] = v; }

  /** A reset: 'power-on', 'brown-out', 'MCLR', 'watchdog', 'RESET' (the instruction), 'stack-full' or 'stack-underflow'
   *  (tables 3-2 and 3-3). */
  reset(cause = 'power-on') {
    const m = this.mem, { sfrs, por, kept } = this.device, cold = cause === 'power-on' || cause === 'brown-out';
    const rcon = m[RCON], ends = m[STKPTR] & (STKFUL | STKUNF);
    if (cause === 'power-on') { m.fill(0); this.stack.fill(0); this.fast.fill(0); }
    for (const a of sfrs) { const keep = cold ? 0 : kept[a]; m[a] = (m[a] & keep) | (por[a] & ~keep); }
    // the cause: RCON's bits, 0 for what happened (IPEN 0 after any); the stack's two only a power-on clears (register 4-1).
    // Where table 3-2's two columns differ (POR and BOR after the stack's resets), they are left as they were
    const left = rcon & (RI | TO | PD | POR | BOR);
    m[RCON] = {
      'power-on': RI | TO | PD, 'brown-out': RI | TO | PD | (left & POR), MCLR: this.sleeping ? (left & ~PD) | TO : left,
      watchdog: (left & ~TO) | PD, RESET: left & ~RI,
    }[cause] ?? left;
    m[STKPTR] = cause === 'power-on' ? 0 : ends;
    this.holding.fill(0xff);
    this.pc = 0;
    this.sleeping = false;
    this.halted = false;
    this.irqLevel = 0;
    this.irqSince = null;
    this.irqDirty = true;
    this.resetting = null;
    this.onReset?.(cause);
  }
  /** A reset by the instruction now executed (or by an interrupt's entry): at its end. */
  resetNow(cause) { this.resetting = cause; }

  // ---- the register file (sections 4.9 to 4.12)
  /** What an instruction's file register operand names, its a bit 0 the access bank (bank 0's first 128 bytes and the
   *  special function registers), 1 the bank BSR selects: its address, or NOWHERE. */
  ea(op) {
    const f = op & 0xff;
    return this.resolve(op & 0x100 ? (this.mem[BSR] << 8) | f : f < 0x80 ? f : 0xf00 | f);
  }

  /** A data memory address, or through an FSR when it is one of its five registers (the FSR changed as that one says). */
  resolve(a) {
    if (a < 0xfdb || a > 0xfef) return this.device.map[a];
    const via = INDIRECT[a];
    if (!via) return this.device.map[a];
    const m = this.mem, [low, kind] = via, fsr = (m[low + 1] << 8) | m[low];
    let at = fsr, next = fsr;
    if (kind === 'POSTINC') next++;
    else if (kind === 'POSTDEC') next--;
    else if (kind === 'PREINC') at = ++next;
    else if (kind === 'PLUSW') at = fsr + ((m[WREG] ^ 0x80) - 0x80);
    if (next !== fsr) { m[low] = next & 0xff; m[low + 1] = (next >> 8) & 15; }
    return this.device.map[at & 0xfff];   // (through one of the five: nowhere)
  }

  rd(a) {
    if (a === NOWHERE) return 0;
    if (a >= PCL) {
      const top = this.stack[this.mem[STKPTR] & 0x1f];
      switch (a) {
        case TOSU: return top >> 16;
        case TOSH: return (top >> 8) & 0xff;
        case TOSL: return top & 0xff;
        case PCL:                                            // (section 4.4: PCLATH and PCLATU take the rest)
          this.mem[PCLATH] = (this.npc >> 8) & 0xff;
          this.mem[PCLATU] = this.npc >> 16;
          return this.npc & 0xff;
        default:
      }
    }
    const v = this.readHooks[a]?.();
    return v === undefined ? this.mem[a] : v & 0xff;
  }

  /** The same by an instruction that then writes it: PCL's read does not load PCLATH and PCLATU, which the jump takes as
   *  the program set them (ADDWF PCL, section 4.8.1). */
  rdToWrite(a) { return a === PCL ? this.npc & 0xff : this.rd(a); }
  /** The read of an instruction that only writes (MOVWF, CLRF, SETF: their Q2), its value not used: its effect, but for a
   *  timer's low byte, whose write takes the high byte that the program put in the buffer (sections 10.4, 11.5). */
  dummyRead(a) { if (!this.buffered.has(a)) this.rdToWrite(a); }

  /** A register written. setsFlags: by an instruction that affects one of STATUS's bits, whose own results those five
   *  take, not the value written (register 4-2). */
  wr(a, v, setsFlags = false) {
    if (a === NOWHERE) return;
    const old = this.mem[a];
    if (a >= PCL && this.writeCore(a, v, old)) return;
    if (this.writeHooks[a]?.(v, old)) return;
    let bits = this.device.writable[a];
    if (a === STATUS && setsFlags) bits &= ~(C | DC | Z | OV | N);
    this.mem[a] = (v & bits) | (old & ~bits);
    if (INTERRUPT_REGS.has(a)) this.irqDirty = true;
  }

  writeCore(a, v, old) {
    if (a === PCL) { this.jump((this.mem[PCLATU] << 16) | (this.mem[PCLATH] << 8) | v); return true; }
    if (a === STKPTR) { this.mem[a] = (v & 0x1f) | (old & v & (STKFUL | STKUNF)); return true; }   // (its flags only cleared)
    if (a < TOSL) return false;
    const sp = this.mem[STKPTR] & 0x1f, shift = 8 * (a - TOSL);
    if (sp) this.stack[sp] = ((this.stack[sp] & ~(0xff << shift)) | (v << shift)) & 0x1fffff;
    return true;
  }

  flags(mask, value) { this.mem[STATUS] = (this.mem[STATUS] & ~mask) | value; }

  // ---- the program counter and the stack (sections 4.2 to 4.4)
  /** The program memory's word at a byte address; past the memory it reads as 0, a NOP. */
  word(a) { return a < this.device.flashBytes ? this.prog[a >> 1] : 0; }
  /** The next instruction elsewhere: a second cycle. */
  jump(pc) { this.npc = pc & PC_MASK; this.cyc = 2; }
  /** The next instruction not run: a cycle more for each of its words. */
  skip() {
    const op = this.word(this.npc), two = op >> 12 === 12 || op >= 0xec00 && op < 0xf000;   // (MOVFF; CALL, LFSR, GOTO)
    this.npc = (this.npc + (two ? 4 : 2)) & PC_MASK;
    this.cyc = two ? 3 : 2;
  }
  /** A two-word instruction's second word, the program counter past it. */
  secondWord() {
    const op = this.word(this.npc);
    if (op < 0xf000) this.say('warning', `PC 0x${hex(this.pc)}: the instruction's second word, 0x${hex(op)}, does not start with 1111`, 'second-word');
    this.npc = (this.npc + 2) & PC_MASK;
    return op;
  }

  push(pc) {
    const m = this.mem, sp = m[STKPTR] & 0x1f, { stackReset } = this.config;
    if (sp < 31) { m[STKPTR]++; this.stack[sp + 1] = pc; }
    if (sp < 30) return;
    m[STKPTR] |= STKFUL;
    if (stackReset) this.resetNow('stack-full');
    if (stackReset || sp === 31) this.say('warning', `PC 0x${hex(this.pc)}: the 31-level stack is full: ${stackReset ? 'the device is reset (STVREN)' : 'the return address is lost'}`, 'stack-full');
  }
  pop() {
    const m = this.mem, sp = m[STKPTR] & 0x1f, { stackReset } = this.config;
    if (sp) { m[STKPTR]--; return this.stack[sp]; }
    m[STKPTR] |= STKUNF;
    if (stackReset) this.resetNow('stack-underflow');
    this.say('warning', `PC 0x${hex(this.pc)}: a return with nothing on the stack: ${stackReset ? 'the device is reset (STVREN)' : 'to address 0'}`, 'stack-underflow');
    return 0;
  }

  saveFast() { const m = this.mem; this.fast[0] = m[WREG]; this.fast[1] = m[STATUS]; this.fast[2] = m[BSR]; }
  restoreFast() { const m = this.mem; [m[WREG], m[STATUS], m[BSR]] = this.fast; }

  // ---- the table reads and writes (section 5.0)
  /** The table pointer (22 bits), changed as TBLRD's or TBLWT's form says: 0 *, 1 *+, 2 *-, 3 +*: the address it uses. */
  tablePointer(form) {
    const m = this.mem, at = (m[TBLPTRU] << 16) | (m[TBLPTRH] << 8) | m[TBLPTRL];
    const next = (at & ~TABLE_STEP) | ((at + [0, 1, -1, 1][form]) & TABLE_STEP);
    m[TBLPTRU] = next >> 16; m[TBLPTRH] = (next >> 8) & 0xff; m[TBLPTRL] = next & 0xff;
    this.cyc = 2;
    return form === 3 ? next : at;
  }
  tableRead(form) { this.mem[TABLAT] = this.tableByte(this.tablePointer(form)); }
  /** Whether the configuration protects an address's block from the program's writes (section 19.4.1). */
  writeProtected(a) { const b = block(a), { writeProtected, bootWriteProtected } = this.config; return b < 0 ? bootWriteProtected : writeProtected[b]; }
  tableWrite(form) { this.holding[this.tablePointer(form) & 7] = this.mem[TABLAT]; }

  /** The byte a table read finds: the program memory's (0 from a block protected from the others' reads, section
   *  19.4.1), the ID locations', the configuration's, the device ID's; 0 where there is none. */
  tableByte(a) {
    if (a < this.device.flashBytes) {
      const from = block(a), { tableReadProtected, bootTableReadProtected } = this.config;
      if ((from < 0 ? bootTableReadProtected : tableReadProtected[from]) && from !== block(this.pc)) return 0;
      return (this.prog[a >> 1] >> (8 * (a & 1))) & 0xff;
    }
    if (a >= ID_BASE && a < ID_BASE + 8) return this.ids[a - ID_BASE];
    if (a >= CONFIG_BASE && a < CONFIG_BASE + 14) return this.config.bytes[a - CONFIG_BASE];
    if (a >= DEVID_BASE) return (this.device.devid >> (8 * (a - DEVID_BASE))) & 0xff;
    return 0;
  }

  // ---- the interrupts (section 8.0, figure 8-1)
  /** The enabled flags' sources by priority, whatever GIEH and GIEL are: bit 1 the high one's, bit 0 the low one's; with
   *  IPEN 0 bit 1 those that GIE alone lets in, bit 0 the peripherals', PEIE's. */
  get requests() {
    const m = this.mem, i = m[INTCON], i2 = m[INTCON2], i3 = m[INTCON3];
    const core = (i >> 3) & i & 7, ext = (i3 >> 3) & i3 & 3;   // (TMR0IF, INT0IF, RBIF; INT2IF, INT1IF)
    const p1 = m[PIR1] & m[PIE1], p2 = m[PIR2] & m[PIE2];
    if (!(m[RCON] & IPEN)) return (core | ext ? 2 : 0) | (p1 | p2 ? 1 : 0);
    const coreHigh = (i2 & 5) | 2, extHigh = i3 >> 6;          // (TMR0IP, RBIP, INT0 always high; INT2IP, INT1IP)
    const high = (core & coreHigh) | (ext & extHigh) | (p1 & m[IPR1]) | (p2 & m[IPR2]);
    const low = (core & ~coreHigh) | (ext & ~extHigh) | (p1 & ~m[IPR1]) | (p2 & ~m[IPR2]);
    return (high ? 2 : 0) | (low ? 1 : 0);
  }

  /** Whether they wake the device from Sleep, whatever GIEH and GIEL are; but with IPEN 0 the peripherals' need PEIE
   *  (figure 8-1). */
  get wakes() {
    const r = this.requests, { [INTCON]: i, [RCON]: rcon } = this.mem;
    return (r & 2) !== 0 || ((r & 1) !== 0 && ((rcon & IPEN) !== 0 || (i & GIEL) !== 0));
  }
  controlsInterrupts(a) { return INTERRUPT_REGS.has(a); }

  /** The interrupt to serve now: 2 the high priority's (or with IPEN 0 the only one's), 1 the low one's, 0 none. */
  get pending() {
    const i = this.mem[INTCON];
    if (!(i & GIEH)) return 0;
    const r = this.requests;
    if (r & 2) return 2;
    if (!(r & 1) || !(i & GIEL)) return 0;
    return this.mem[RCON] & IPEN ? 1 : 2;
  }

  /** A peripheral's flag bits set in INTCON, INTCON3, PIR1 or PIR2 (or cleared), at its clock event's time. */
  setFlag(a, bits, on = true) {
    this.mem[a] = on ? this.mem[a] | bits : this.mem[a] & ~bits;
    this.updateInterrupt(this.now);
  }

  // since when the CPU has had this interrupt to serve (its latency counts from there), null: none
  updateInterrupt(at) {
    this.irqDirty = false;
    const level = this.pending;
    if (level !== this.irqLevel) this.irqSince = level ? at : null;
    this.irqLevel = level;
  }

  enterInterrupt() {
    const high = this.irqLevel === 2;
    this.push(this.pc);
    this.saveFast();
    this.mem[INTCON] &= ~(high ? GIEH : GIEL);
    this.pc = high ? VECTOR_HIGH : VECTOR_LOW;
    // (after a two-cycle instruction its second cycle was one of the latency's)
    this.cycles += Math.max(1, this.irqSince + LATENCY - this.cycles);
    this.irqLevel = 0;
    this.irqSince = null;
    this.irqDirty = true;   // (a high one may wait behind a low one's entry)
  }

  // ---- the watchdog and Sleep (sections 19.2, 19.3)
  clearWatchdog() {
    this.onClrwdt?.();
    this.mem[RCON] |= TO | PD;
  }

  sleep() {
    if (this.wakes) return;   // (completed as a NOP)
    this.onClrwdt?.();
    this.mem[RCON] = (this.mem[RCON] | TO) & ~PD;
    this.sleeping = true;
    this.onSleep?.();
  }

  wake() {
    this.sleeping = false;
    this.cycles += this.startUp();
    if (this.eventAt !== null) this.eventAt = this.cycles;   // (woken by the watchdog's: what follows is after it)
    if (this.irqSince !== null) this.irqSince = this.cycles;
    this.onWake?.();
  }

  /** The watchdog's time-out: a reset, or the wake-up from Sleep (table 3-2). */
  watchdog() {
    if (!this.sleeping) { this.reset('watchdog'); return; }
    this.mem[RCON] &= ~TO;
    this.wake();
  }

  // ---- time
  /** When what happens now does, in cycles: a clock event at its own time, a register's write at its instruction's
   *  first cycle's end (MOVFF's its second's). */
  get now() { return this.eventAt ?? this.cycles + (this.executing ? this.cyc : 0); }

  addClockEvent(fn, cycles) {
    const at = (this.eventAt ?? this.cycles) + Math.max(0, Math.round(cycles));
    let i = this.clockEvents.length;
    while (i && this.clockEvents[i - 1].at > at) i--;
    this.clockEvents.splice(i, 0, { at, fn });
    return fn;
  }
  clearClockEvent(fn) {
    const i = this.clockEvents.findIndex((e) => e.fn === fn);
    if (i < 0) return false;
    this.clockEvents.splice(i, 1);
    return true;
  }
  tick() {
    const q = this.clockEvents;
    while (q.length && q[0].at <= this.cycles) {
      const { at, fn } = q.shift();
      this.eventAt = at;
      try { fn(); } finally { this.eventAt = null; }
    }
  }

  /** One instruction (or an interrupt's entry, or the time asleep or halted to the next clock event): its cycles. */
  step() {
    const c0 = this.cycles;
    if (this.irqDirty) this.updateInterrupt(c0);
    if (this.sleeping) {
      if (this.wakes) this.wake();
      else this.cycles = Math.max(c0 + 1, this.clockEvents[0]?.at ?? 0);
    } else if (this.halted) {
      this.cycles = Math.max(c0 + 1, this.clockEvents[0]?.at ?? 0);
    } else if (this.irqSince !== null && c0 > this.irqSince) this.enterInterrupt();
    else {
      const op = this.word(this.pc);
      if (op === ERASED) this.say('warning', `PC 0x${hex(this.pc)}: the program runs into erased program memory`, 'erased');
      if (this.pc >= this.device.flashBytes) this.say('warning', `PC 0x${hex(this.pc)}: the program runs past the ${this.device.name}'s program memory`, 'outside');
      this.npc = (this.pc + 2) & PC_MASK;
      this.cyc = 1;
      this.executing = true;
      try { execute(this, op); } finally { this.executing = false; }
      this.pc = this.npc;
      this.cycles += this.cyc;
      if (this.irqDirty) this.updateInterrupt(this.cycles);
    }
    if (this.resetting) this.reset(this.resetting);
    this.tick();
    return this.cycles - c0;
  }

  /** Runs `cycles` instruction cycles (the last instruction may end past them): the cycles run. */
  run(cycles) {
    const c0 = this.cycles, end = c0 + cycles;
    while (this.cycles < end) this.step();
    return this.cycles - c0;
  }

  /** The state, to restore later: the memories and the registers, not the hooks nor the clock events. */
  save() {
    const { pc, cycles, sleeping, halted, irqLevel, irqSince, irqDirty } = this;
    const [mem, prog, stack, fast, holding] = [this.mem, this.prog, this.stack, this.fast, this.holding].map((x) => x.slice());
    return { mem, prog, stack, fast, holding, pc, cycles, sleeping, halted, irqLevel, irqSince, irqDirty };
  }
  restore({ mem, prog, stack, fast, holding, ...rest }) {
    this.mem.set(mem);
    this.prog.set(prog);
    this.stack.set(stack);
    this.fast.set(fast);
    this.holding.set(holding);
    Object.assign(this, rest);
  }
}

// the program memory's block an address is in: -1 the boot block (512 bytes), then 8 KiB each (section 19.4)
const block = (a) => (a < 0x200 ? -1 : a >> 13);
