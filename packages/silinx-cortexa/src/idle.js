// silinx-cortexa - a loop that waits (#10589): one that only looks at a peripheral's register, or does nothing, over and over
// (`while (SR & TXFULL) { }`, `for (;;) { }`), passed without running each of its turns.
//
// One turn is run as any other, by the core itself, from the target of a branch backwards to the same instruction again. If it
// left everything as it found it (the registers, the status, the memory, the peripherals) and each register of a peripheral
// it read holds its value, the next turn is the same one, and so are those after it for as long as those registers hold: their
// clocks and their instructions are added, and nothing else is to be done. Nothing is decoded and no instruction is
// known here. A turn that counts is no such turn: it leaves its count.
//
// What it is never used with: an interrupt line up, a ticker (cpu.js: a peripheral that keeps time), a debugger that looks
// at each instruction (it runs them with cpu.step()).

const LONGEST = 200;            // the instructions of a turn
const SOON = 16, LATE = 8192;   // the instructions between two turns looked at, more after each one that is no wait

/** The bus a turn is looked at through: `changed` when a store changed the memory. */
const watched = (bus) => Object.assign(Object.create(bus), {
  changed: false,
  write(address, size, value) {
    const r = bus.find(address >>> 0);
    if (r?.bytes && (address >>> 0) - r.base + size <= r.size) { if (bus.read(address, size) !== (size === 4 ? value >>> 0 : value & (size === 2 ? 0xffff : 0xff))) this.changed = true; }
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
    this.head = -1;         // where the last wait passed begins
    this.next = 0;          // the count of instructions from which a turn is looked at
    this.pause = SOON;
    this.passed = 0;        // the turns not run, ever
  }

  /** cpu.run(cycles), the turns of a wait passed. */
  run(cycles) {
    const cpu = this.cpu, end = cpu.cycles + cycles;
    while (cpu.cycles < end && !cpu.stopped && !cpu.halted) {
      const pc = cpu.pc;
      cpu.step(end - cpu.cycles);
      if (cpu.pc <= pc && (cpu.instructions >= this.next || cpu.pc === this.head) && cpu.cycles < end) this.look(end);
    }
    cpu.catchUp();
  }

  // at the first instruction of a loop: a turn of it run, those after it passed if it is a wait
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
      while (cpu.pc !== head && cpu.cycles < end && cpu.instructions - count < LONGEST && !seen.changed && !cpu.sleeping && !cpu.stopped && !cpu.halted);
    } finally { cpu.bus = bus; }
    const holds = this.devices.still();
    if (cpu.pc !== head && cpu.cycles >= end) return;   // (the run's end in the middle of it: nothing known)
    const per = cpu.cycles - cycles, turn = cpu.instructions - count;
    const same = cpu.pc === head && turn === per && !seen.changed && !cpu.sleeping && !cpu.stopped && !cpu.halted && cpu.cpsr === status
      && psr.changes + cpu.cp15.changes === changes && cpu.monitor === monitor && cpu.eventRegister === eventRegister && cpu.log.length === said
      && was.every((v, i) => v === cpu.r[i]);
    if (!same || !holds) {
      this.next = cpu.instructions + this.pause;
      this.pause = Math.min(LATE, this.pause * 2);
      this.head = -1;
      return;
    }
    this.head = head;
    this.pause = SOON;
    const turns = Math.floor((Math.min(end, holds) - cpu.cycles) / per);
    if (turns <= 0) return;
    cpu.instructions += turns * turn;
    cpu.advance(turns * per);
    this.passed += turns;
  }
}
