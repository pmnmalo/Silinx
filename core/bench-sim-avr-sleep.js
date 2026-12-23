// Silinx - an AVR's sleep modes (#9299), which avr8js leaves out (its SLEEP does nothing): core/bench-sim-avr.js's
// node steps through it. As the datasheet has them (Power Management and Sleep Modes): SLEEP with SMCR's SE set stops the
// CPU until an enabled interrupt, with SREG's I set, wakes it: four cycles and the mode's start-up time later its routine
// runs, then the instruction after SLEEP; with I clear it sleeps for ever. Idle stops the CPU only; the other modes stop
// the I/O clock too, so what runs on it is frozen (the timers, USART, SPI, TWI) and only a low level on INT0 or INT1 (the
// chip's `extInts`, core/avr-chips.js), a pin change, and what a mode keeps running wake it: the ADC and the EEPROM in
// ADC noise reduction, timer 2 in power-save and extended standby; the watchdog in every mode (#9393), whose reset is
// waited for here too. Isomorphic module, no DOM.

const SLEEP = 0x9588, SEI = 0x9478;
const SMCR = 0x53, EICRA = 0x69, ASSR = 0xb6, SREG = 0x5f, ADCSRA = 0x7a, EECR = 0x3f;
const HALT = 4;              // (the cycles the CPU is halted at a wake-up, besides the start-up time)
const CRYSTAL = 16384;       // (the Uno's and the Nano's crystal's start-up: CKSEL0 = 1, SUT = 11, 16K cycles)
// SMCR's SM2..0: deep: the I/O clock stopped; start: its start-up time; t2, adc, eeprom: running, so waking it
const MODES = {
  0: { name: 'idle', start: 0 },
  1: { name: 'ADC noise reduction', deep: true, start: 0, adc: true, eeprom: true },
  2: { name: 'power-down', deep: true, start: CRYSTAL },
  3: { name: 'power-save', deep: true, start: CRYSTAL, t2: true },
  6: { name: 'standby', deep: true, start: 6 },
  7: { name: 'extended standby', deep: true, start: 6, t2: true },
};

const RESET = { name: 'reset' };   // (the chip held in reset, as asleep: AvrSleep's reset)

export class AvrSleep {
  /** `node`: the AvrNode (its cpu, its timers); `instruction`: avr8js's avrInstruction. */
  constructor(node, instruction) {
    Object.assign(this, { node, cpu: node.cpu, instruction, mode: null, from: 0, wakeAt: null, held: [], edgeSaid: false });
    // (the clock events of the ADC and the EEPROM told from the others': those their register's write adds)
    this.owner = new WeakMap();
    for (const [reg, name] of [[ADCSRA, 'adc'], [EECR, 'eeprom']]) this.tag(reg, name);
  }

  tag(reg, name) {
    const { cpu, owner } = this, hook = cpu.writeHooks[reg], add = Object.getPrototypeOf(cpu).addClockEvent;
    const tagged = (fn, n) => { owner.set(fn, name); return add.call(cpu, fn, n); };
    cpu.writeHooks[reg] = (...a) => {
      // (put back, never deleted, #10039: V8 makes an object a property was deleted from a dictionary, each instruction
      // then about five times slower)
      cpu.addClockEvent = tagged;
      try { return hook(...a); } finally { cpu.addClockEvent = add; }
    };
  }

  /** Whether the CPU is asleep, and whether its I/O clock is stopped. */
  get asleep() { return this.mode !== null; }
  get deep() { return !!this.mode?.deep; }

  /** The next instruction, its clock events and its interrupt; asleep, the time up to the next event, or to the cycle
   *  `end` when it is before. */
  step(end) {
    const cpu = this.cpu;
    if (this.mode) { this.pass(end); return; }
    const op = cpu.progMem[cpu.pc];
    this.instruction(cpu);
    if (op === SLEEP && cpu.data[SMCR] & 1) { this.enter(); return; }
    // (the instruction after SEI runs before a pending interrupt: `sei`, `sleep` cannot miss its wake-up)
    if (op !== SEI) cpu.tick();
    if (this.node.watchdog.expired !== null) this.node.reset();
  }

  /** In reset up to the cycle `until`: no instruction, no clock event; then the watchdog's count from 0. */
  reset(until) { Object.assign(this, { mode: RESET, from: this.cpu.cycles, wakeAt: until }); }

  get pending() { return this.cpu.interruptsEnabled && this.cpu.nextInterrupt >= 0; }

  enter() {
    const { cpu } = this, m = MODES[(cpu.data[SMCR] >> 1) & 7] ?? MODES[0];
    Object.assign(this, { mode: m, from: cpu.cycles, wakeAt: null });
    if (this.pending) this.wakeAt = cpu.cycles + HALT;   // (awake at once: its clocks not stopped)
    else {
      // (the ADC, when enabled, starts a conversion in idle and in ADC noise reduction)
      if ((!m.deep || m.adc) && (cpu.data[ADCSRA] & 0xc0) === 0x80) cpu.writeData(ADCSRA, cpu.data[ADCSRA] | 0x40);
      if (m.deep) this.freeze(m);
    }
  }

  // the I/O clock stopped: its events held, its timers still
  freeze(m) {
    const { cpu, node, owner } = this, t2 = node.timers[node.chip.asyncTimer];
    // (timer 2 on its own crystal, ASSR's AS2, runs in ADC noise reduction too)
    const t2on = m.t2 || (m.adc && cpu.data[ASSR] & 0x20);
    for (const t of node.timers) t.frozen = t !== t2 || !t2on;
    const runs = (fn) => fn === node.watchdog.timeout || (fn === t2.count ? t2on : m[owner.get(fn)] || owner.get(fn) === 'eeprom');
    for (let e = cpu.nextClockEvent; e; e = e.next) if (!runs(e.callback)) this.held.push({ fn: e.callback, left: e.cycles - cpu.cycles });
    for (const h of this.held) cpu.clearClockEvent(h.fn);
  }

  // asleep up to `end` at most: to the next event, or awake
  pass(end) {
    const { cpu } = this, last = Math.ceil(end);
    if (this.wakeAt === null) {
      if (this.deep) this.edges();
      if (this.pending) this.wakeAt = cpu.cycles + HALT + this.mode.start;
    }
    const next = this.wakeAt ?? cpu.nextClockEvent?.cycles ?? Infinity;
    cpu.cycles = Math.max(cpu.cycles, Math.min(next, last));
    this.events();
    if (this.node.watchdog.expired !== null) { this.node.reset(); return; }
    if (this.wakeAt !== null && cpu.cycles >= this.wakeAt) this.wake();
  }

  // the clock events due, the CPU asleep (no interrupt taken)
  events() {
    const { cpu } = this, sreg = cpu.data[SREG];
    cpu.data[SREG] = sreg & 0x7f;
    while (cpu.nextClockEvent && cpu.nextClockEvent.cycles <= cpu.cycles) cpu.tick();
    cpu.data[SREG] = sreg;
  }

  // an edge on INT0 or INT1 with the I/O clock stopped: not seen (only their low level is), said once
  edges() {
    const { cpu, node } = this;
    for (const [n, { vector, isc, pin }] of node.chip.extInts.entries()) {
      const i = cpu.pendingInterrupts[vector];
      if (!i || !((cpu.data[EICRA] >> isc) & 3)) continue;
      cpu.clearInterrupt(i);
      if (this.edgeSaid) continue;
      this.edgeSaid = true;
      node.log.push({ kind: 'warning', time: node.time, text: `${node.avr.nameOf(pin)} (INT${n}): an edge does not wake the ${node.chip.name} from ${this.mode.name} (its datasheet: only a low level, or a pin change interrupt)` });
    }
  }

  // awake: the I/O clock's events and timers go on from where they stopped, then the interrupt (none when its low level
  // went before the start-up's end)
  wake() {
    const { cpu, node, held } = this, slept = cpu.cycles - this.from;
    for (const t of node.timers) if (t.frozen) { t.frozen = false; t.lastCycle += slept; }
    for (const h of held.splice(0)) cpu.addClockEvent(h.fn, h.left);
    if (this.mode === RESET) node.watchdog.restart();
    this.mode = null; this.wakeAt = null;
    cpu.tick();
  }
}
