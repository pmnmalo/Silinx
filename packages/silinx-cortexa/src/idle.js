// silinx-cortexa - the loops passed without running each of their turns (#10589): one that waits, that only looks at a
// peripheral's register, or does nothing, over and over (`while (SR & TXFULL) { }`, `for (;;) { }`), and one that only counts, a
// delay (`for (volatile int i = 0; i < n; i++) { }`, steady.js).
//
// One turn is run as any other, by the core itself, from the target of a branch backwards to the same instruction again. If it
// left everything as it found it (the registers, the status, the memory, the peripherals) and each register of a peripheral
// it read holds its value, the next turn is the same one, and so are those after it for as long as those registers hold: their
// clocks and their instructions are added, and nothing else is to be done. Nothing is decoded and no instruction is
// known here. If it changed registers and words of the memory alone, what it added to each is given to steady.js, which
// says how many turns add the same: those are added at once, but the last, which the core runs, its flags those of a turn run.
//
// What it is never used with: an interrupt line up, a ticker (cpu.js: a peripheral that keeps time), a debugger that looks
// at each instruction (it runs them with cpu.step()).

import { plainWord, steadyTurns } from './steady.js';

const LONGEST = 200;            // the instructions of a turn
const SOON = 16, LATE = 8192;   // the instructions between two turns looked at, more after each one that cannot be passed

/** The bus a turn is looked at through: `words`, what the words of the memory it stored to held before it (Map: address -> word). */
const watched = (bus) => Object.assign(Object.create(bus), {
  words: new Map(),
  write(address, size, value) {
    const word = (address & ~3) >>> 0;
    if (!this.words.has(word) && plainWord(bus, word)) this.words.set(word, bus.read(word, 4));
    bus.write(address, size, value);
  },
});

export class Idle {
  /**
   * cpu: the core; devices: what its peripherals say of a turn: look(), the turn begins; still(), the clock (cpu.cycles) before
   * which every register read since look() gives its value again, or 0 when the turn changed one, or read or wrote one
   * that does something each time.
   */
  constructor(cpu, devices) {
    this.cpu = cpu;
    this.devices = devices;
    this.was = new Uint32Array(15);
    this.head = -1;         // where the last loop passed begins
    this.next = 0;          // the count of instructions from which a turn is looked at
    this.pause = SOON;
    this.passed = 0;        // the turns not run, ever
    this.known = null;      // the last loop that counts: its turns from one at which it was worked out (steady.js)
  }

  /** cpu.run(cycles), the turns of a wait or of a count passed. */
  run(cycles) {
    const cpu = this.cpu, end = cpu.cycles + cycles;
    while (cpu.cycles < end && !cpu.stopped && !cpu.halted) {
      const pc = cpu.pc;
      cpu.step(end - cpu.cycles);
      if (cpu.pc <= pc && (cpu.instructions >= this.next || cpu.pc === this.head) && cpu.cycles < end && !this.goesOn(end)) this.look(end);
    }
    cpu.catchUp();
  }

  // at the first instruction of the loop that counts looked at last, on one of the turns known then (each register and word of
  // it where that turn has it): those that fit in the run passed, but the last. Whether it is there.
  goesOn(end) {
    const cpu = this.cpu, k = this.known;
    if (!k || cpu.pc !== this.head || cpu.irq || cpu.fiq || cpu.sleeping || cpu.tickers.length) return false;
    const i = (cpu.instructions - k.at) / k.turn;
    if (!(i >= 0 && i < k.turns) || i % 1) return false;
    const turns = Math.min(k.turns - i, Math.floor((end - cpu.cycles) / k.turn)) - 1;
    for (let j = 0; j < 15; j++) if (cpu.r[j] !== (k.r[j] + Math.imul(i, k.steps[j])) >>> 0) return false;
    for (const [a, v, step] of k.words) if (cpu.bus.read(a, 4) !== (v + Math.imul(i, step)) >>> 0) return false;
    if (turns <= 0) return true;
    for (let j = 0; j < 15; j++) cpu.r[j] += Math.imul(turns, k.steps[j]);
    for (const [a, v, step] of k.words) if (step) cpu.bus.write(a, 4, (v + Math.imul(i + turns, step)) >>> 0);
    this.pass(turns, k.turn);
    return true;
  }

  // (each instruction one clock)
  pass(turns, turn) {
    this.cpu.instructions += turns * turn;
    this.cpu.advance(turns * turn);
    this.passed += turns;
  }

  // at the first instruction of a loop: a turn of it run, those after it passed if it waits or counts
  look(end) {
    const cpu = this.cpu, { psr, bus } = cpu, head = cpu.pc;
    if (cpu.sleeping || cpu.irq || cpu.fiq || cpu.tickers.length) return;
    const { was } = this, status = cpu.cpsr, cycles = cpu.cycles, count = cpu.instructions, changes = psr.changes + cpu.cp15.changes;
    const { monitor, eventRegister } = cpu, said = cpu.log.length;
    was.set(cpu.r.subarray(0, 15));
    this.devices.look();
    const seen = cpu.bus = watched(bus);
    try {
      do cpu.step(end - cpu.cycles);
      while (cpu.pc !== head && cpu.cycles < end && cpu.instructions - count < LONGEST && !cpu.sleeping && !cpu.stopped && !cpu.halted);
    } finally { cpu.bus = bus; }
    const holds = this.devices.still();
    if (cpu.pc !== head && cpu.cycles >= end) return;   // (the run's end in the middle of it: nothing known)
    const turn = cpu.instructions - count;
    const whole = cpu.pc === head && turn === cpu.cycles - cycles && !cpu.sleeping && !cpu.stopped && !cpu.halted
      && psr.changes + cpu.cp15.changes === changes && cpu.monitor === monitor && cpu.eventRegister === eventRegister && cpu.log.length === said;
    const { words } = seen, same = whole && cpu.cpsr === status && was.every((v, i) => v === cpu.r[i]) && [...words].every(([a, v]) => bus.read(a, 4) === v);
    this.known = null;
    // (every flag but N, Z, C and V as it was: a comparison's)
    if (whole && !same && holds === Infinity && (cpu.cpsr ^ status) << 4 === 0) {
      const steps = Array.from(was, (v, i) => (cpu.r[i] - v) | 0);
      const k = steadyTurns(cpu, { r: steps, words: new Map([...words].map(([a, v]) => [a, (bus.read(a, 4) - v) | 0])) }, turn);
      if (k) this.known = { ...k, turn, steps, at: cpu.instructions, r: cpu.r.slice(0, 15) };
    }
    if (!holds || (!same && !this.known)) {
      this.next = cpu.instructions + this.pause;
      this.pause = Math.min(LATE, this.pause * 2);
      this.head = -1;
      return;
    }
    this.head = head;
    this.pause = SOON;
    if (this.known) { this.goesOn(end); return; }
    const turns = Math.floor((Math.min(end, holds) - cpu.cycles) / turn);
    if (turns > 0) this.pass(turns, turn);
  }
}
