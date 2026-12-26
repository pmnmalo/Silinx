// silinx-cortexm - what a part with its peripherals is, whichever its maker (#10124; moved from stm32.js, #6647): its time
// in ps, from its core's clock (psPerCycle, the part's to set as its clocks change), its peripherals advanced by the core's
// cycles and asked for their next event; its pins: what it drives (onChange), what drives them from outside (setInput),
// an analog pin's voltage (setAnalog), each one's level (onLevel), a short circuit said. The STM32's (stm32.js).

export class Soc {
  /** { bus, cpu }: the part's bus and its core (mcu.js). */
  constructor({ bus, cpu }) {
    this.bus = bus;
    this.cpu = cpu;
    this.told = 0;                 // the time (ps) the peripherals were told of (cpu.lag's cycles on: ps)
    this.since = { ps: 0, cycles: 0 };   // told: since.ps and since.cycles at the clock's rate since it was set (#7099)
    this.eventTime = null;
    this.pins = new Map();         // pin -> { driven, input, pull, level, analog }
    this.changeListeners = [];     // fn(pin, driven, t)
    this.levelListeners = [];      // fn(pin, level, t)
    this.peripherals = [];
    this.cpu.onSystemReset = () => this.systemReset();
  }

  /** A system reset but the core's (cpu.js takeReset), the program's own unless the part is told another: the part's to say
   *  what it clears and what it keeps. */
  systemReset() {}

  /** A message of the run (the core's log), once per key when one is given. */
  say(message, key = null) { this.cpu.say(message, key); }

  // the time

  /** The time (ps) now, or the event's being handled. */
  get time() { return this.eventTime ?? this.ps; }

  /** The time (ps) the core reached: its peripherals' and the cycles they were not told yet (#7099). */
  get ps() { return this.since.ps + (this.since.cycles + this.cpu.lag) * this.psPerCycle; }
  set ps(t) { this.cpu.catchUp(); this.told = t; this.since = { ps: t, cycles: 0 }; }

  /** A ticker's: the peripherals advanced `cycles` of HCLK, then the time. */
  tick(cycles) {
    const t0 = this.told;
    for (const p of this.peripherals) p.tick(cycles, t0);
    this.eventTime = null;
    this.since.cycles += cycles;
    this.told = this.since.ps + this.since.cycles * this.psPerCycle;   // (the same however the cycles were told)
  }

  next() {
    let n = Infinity;
    for (const p of this.peripherals) n = Math.min(n, p.next());
    return n;
  }

  /** The program run until the time `t` (ps); its last instruction may end past it. */
  runTo(t) {
    // (its next event not asked again at each slice, nor its peripherals told the cycles left at its end, #7183: a change
    // from outside (setInput, setAnalog, a register's read or write, a reset) tells them first and asks it again; no event
    // of theirs falls in the cycles left, each one told when it is due: done at each slice, the fine quantum's cost doubled)
    const cpu = this.cpu;
    while (this.ps < t && !cpu.lockup && !cpu.halted) cpu.step(Math.max(1, Math.ceil((t - this.ps) / this.psPerCycle)));
  }

  // the pins

  pin(name) {
    let p = this.pins.get(name);
    if (!p) { p = { driven: null, input: null, pull: null, level: null, analog: null }; this.pins.set(name, p); }
    return p;
  }

  /** A pin's level: what the part drives, else from outside, else its pull, else null (floating). */
  pinLevel(name) { return this.pins.get(name)?.level ?? null; }

  /** The pins `names` are a circuit's, which says its own shorts (its nets', each driver's strength known): what it sets on
   *  them, a pull or the part's own level heard back among it, is no short said here (#10295). */
  onCircuit(names) { for (const name of names) this.pin(name).circuit = true; }

  /** The pins `names` are on a cable that pulls them up (an I²C bus's): 1 while nothing else sets their level. */
  onPullUp(names) { for (const name of names) { const p = this.pin(name); p.up = 1; this.settle(name, p); } }

  /** What drives a pin from outside from now on: 0, 1, or null (nothing). */
  setInput(name, value, { echo = false } = {}) {
    this.cpu.catchUp();   // (the peripherals that see it, at the time now)
    const p = this.pin(name);
    p.input = value == null ? null : Number(value) ? 1 : 0;
    p.echo = echo && p.input != null;   // (the part's own drive sent back: no short with what it drives now, stm32-node.js)
    this.settle(name, p);
  }

  /** An analog pin's voltage (the ADC's input), or null: its level's (#9268). */
  setAnalog(name, volts) { this.cpu.catchUp(); this.pin(name).analog = volts == null ? null : Number(volts); }

  onChange(fn) { this.changeListeners.push(fn); }
  onLevel(fn) { this.levelListeners.push(fn); }

  /** A port's pin recomputed: what the part drives on it, its pull, whether it is open drain (its 0 and another's 1 the
   *  line's 0, no short: a wired AND, an I²C bus's). */
  pinChanged(name, driven, pull, openDrain = false) {
    const p = this.pin(name);
    p.openDrain = openDrain;
    const was = p.driven;
    p.driven = driven;
    p.pull = pull;
    // (the outside's level what the part drove until now: its own drive heard back, no short with the new one)
    if (was != null && driven !== was && p.input === was) p.echo = true;
    if (was !== driven) for (const fn of this.changeListeners) fn(name, driven, this.time);
    this.settle(name, p);
  }

  settle(name, p) {
    const level = p.driven ?? p.input ?? p.pull ?? p.up ?? null;
    if (p.driven != null && p.input != null && p.driven !== p.input && !p.echo && !p.openDrain && !p.circuit) {
      this.say(`${name} driven to ${p.driven} by the part and to ${p.input} from outside: a short circuit on the board`, `contention-${name}`);
    }
    if (level === p.level) return;
    p.level = level;
    for (const fn of this.levelListeners) fn(name, level, this.time);
  }
}
