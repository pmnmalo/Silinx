// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An ATmega32U4's timer 4 (#10121), which no other AVR of the bench has and avr8js leaves out: 10 bits, up to 64 MHz from
// the PLL, three outputs with their complements. As its data sheet has it (Atmel-7766J, chapter 15; its pages here):
//   - it counts to OCR4C (3 at least), back to 0, or down again (WGM40, with a PWM4x set); 0x3FF where OCR4C is below it;
//   - its 10-bit registers are written through TC4H, read into it (p. 160); in a PWM mode a compare register takes its new
//     value at the period's end, none while TLOCK4 is set (p. 145, 151, 171);
//   - a match sets its flag and its output's change at the next timer clock (p. 145, 148): OCR4x of OCR4C + 1 clocks high,
//     66/128 for 0x42 of 0x7F, half a clock more in enhanced mode, its bit 0 (p. 150);
//   - the outputs of a pair apart by the dead time DT4 (p. 147), inverted by PWM4X, the six of PWM6 mode from OCR4A (p. 156);
//   - its fault protection on INT0: the outputs given back to their ports (p. 159).
// Between two matches it jumps: a clock four times the CPU's costs what its outputs' changes do.
// Isomorphic module, no DOM.

const NONE = 0, SET = 2, CLEAR = 3;   // (avr8js's PinOverrideMode)
const MAX = 0x3ff, EPS = 1e-6;
const CHANNELS = ['A', 'B', 'D'];
const DTPS = 0x30, PSR = 0x40, PWMX = 0x80;                                // (TCCR4B)
const FPIE = 0x80, FPEN = 0x40, FPNC = 0x20, FPES = 0x10, FPF = 0x04, WGM41 = 0x02, WGM40 = 0x01;   // (TCCR4D)
const TLOCK = 0x80, ENHC = 0x40;                                          // (TCCR4E)
const DIVIDE = [0, 1, 1.5, 2];                                            // (PLLFRQ's PLLTM1:0)
const PDIV = { 3: 40, 4: 48, 5: 56, 7: 72, 8: 80, 9: 88, 10: 96 };        // (its PDIV3:0, MHz)
const PLLE = 0x02, PLOCK = 0x01, PINDIV = 0x10, PINMUX = 0x80;
const LOCK_US = 100;                                                      // (the PLL stable: p. 144)

/** Its PLL: `mhz`, its output while it is locked, else 0; `on(fn)`: told each time it changes. */
export class AvrPll {
  constructor(cpu, { PLLCSR, PLLFRQ }, hz) {
    const { data } = cpu, told = [];
    this.mhz = 0;
    this.on = (fn) => told.push(fn);
    data[PLLFRQ] = 0x04;
    const change = () => {
      const c = data[PLLCSR], f = data[PLLFRQ];
      // (its input 8 MHz, the crystal's 16 halved by PINDIV, or its own oscillator's)
      const input = f & PINMUX ? 8e6 : hz / (c & PINDIV ? 2 : 1);
      this.mhz = c & PLOCK ? ((PDIV[f & 15] ?? 0) * input) / 8e6 : 0;
      this.timerMhz = this.mhz && DIVIDE[(f >> 4) & 3] ? this.mhz / DIVIDE[(f >> 4) & 3] : 0;
      this.asynchronous = !!(f & 0x30);
      for (const fn of told) fn();
    };
    const lock = () => { data[PLLCSR] |= PLOCK; change(); };
    cpu.writeHooks[PLLCSR] = (value, old) => {
      data[PLLCSR] = (value & (PINDIV | PLLE)) | (value & PLLE ? old & PLOCK : 0);
      if (!(value & PLLE)) cpu.clearClockEvent(lock);
      else if (!(old & PLLE)) cpu.addClockEvent(lock, (LOCK_US * hz) / 1e6);
      change();
      return true;
    };
    cpu.writeHooks[PLLFRQ] = (value) => { data[PLLFRQ] = value; change(); return true; };
    change();
  }
}

export class AvrTimer4 {
  /** `config`: its registers' addresses, its vectors and its pins (core/avr-chips.js); `pins`: { A: [OC4A's, its
   *  complement's], B, D }, each { port, bit }; `fault`: INT0's; `hz`: the CPU's clock. */
  constructor(cpu, config, node, { pll, pins, fault, hz }) {
    Object.assign(this, { cpu, config, node, pll, hz, frozen: false, lastCycle: cpu.cycles, period: 0 });
    // (`n`: its clocks so far; tcnt, up: its count; due: what a match does later, by its clock)
    Object.assign(this, { n: 0, tcnt: 0, up: true, blockedAt: -1, due: [] });
    this.raw = { A: 0, B: 0, C: 0xff, D: 0 };   // (as written)
    this.ocr = { A: 0, B: 0, C: 0xff, D: 0 };   // (as compared)
    this.half = { A: 0, B: 0, D: 0 };
    this.wave = { A: false, B: false, D: false };
    this.outs = CHANNELS.flatMap((x, i) => pins[x].map((p, k) => ({ x, k, port: p.port, bit: p.bit, enable: 1 << (2 * i + 1 - k), level: k === 1, shown: null })));
    const { TIMSK, TIFR, TCCRD } = config;
    const flag = (address, bit, reg = TIFR, en = TIMSK, enBit = bit) => ({ address, flagRegister: reg, flagMask: bit, enableRegister: en, enableMask: enBit });
    this.flags = { D: flag(config.compDInterrupt, 0x80), A: flag(config.compAInterrupt, 0x40), B: flag(config.compBInterrupt, 0x20), OVF: flag(config.ovfInterrupt, 0x04) };
    this.fault = flag(config.faultInterrupt, FPF, TCCRD, TCCRD, FPIE);
    this.count = () => { if (this.frozen) return; this.clocks(); this.schedule(); };
    // (its clock event: avr8js takes it off its list once called, so it is not cleared then)
    this.waiting = false;
    this.event = () => { this.waiting = false; this.count(); };
    cpu.data[config.OCRC] = 0xff;
    this.registers();
    this.protect(fault);
    pll.on(() => { this.count(); this.clock(); });
    this.clock();
  }

  // ---- its registers

  registers() {
    const { cpu, config: c } = this, { data, writeHooks: w, readHooks: r } = cpu;
    // (each write over the clocks before it; then its outputs connected as it says, and its next event)
    const write = (addr, fn) => { w[addr] = (value, old) => { if (!this.frozen) this.clocks(); fn(value, old); this.connect(); this.schedule(); return true; }; };
    write(c.TCCRA, (v) => { data[c.TCCRA] = v & ~0x0c; data[c.TCCRC] = (data[c.TCCRC] & 0x0f) | (v & 0xf0); this.load(false); if (v & 0x08) this.force('A'); if (v & 0x04) this.force('B'); });
    write(c.TCCRB, (v) => { data[c.TCCRB] = v & ~PSR; if (v & PSR) this.lastCycle = cpu.cycles; this.clock(); });
    write(c.TCCRC, (v) => { data[c.TCCRC] = v & ~0x02; data[c.TCCRA] = (data[c.TCCRA] & 0x0f) | (v & 0xf0); this.load(false); if (v & 0x02) this.force('D'); });
    write(c.TCCRD, (v, old) => {
      data[c.TCCRD] = (v & ~FPF) | (old & FPF);
      cpu.clearInterruptByFlag(this.fault, v);
      cpu.updateInterruptEnable(this.fault, v);
    });
    write(c.TCCRE, (v) => { data[c.TCCRE] = v; this.load(false); });
    write(c.DT, (v) => { data[c.DT] = v; });
    write(c.TCH, (v) => { data[c.TCH] = v & 7; });
    write(c.TCNT, (v) => { this.tcnt = ((data[c.TCH] & 3) << 8) | v; this.up = true; this.blockedAt = this.n + 1; });
    for (const x of ['A', 'B', 'C', 'D']) {
      const addr = c[`OCR${x}`];
      write(addr, (v) => {
        const raw = ((data[c.TCH] & (x !== 'C' && data[c.TCCRE] & ENHC ? 7 : 3)) << 8) | v;
        this.raw[x] = x === 'C' ? Math.max(raw, 3) : raw;
        this.load(false);
      });
      r[addr] = () => { data[c.TCH] = this.raw[x] >> 8; return (data[addr] = this.raw[x] & 0xff); };
    }
    r[c.TCNT] = () => { this.count(); data[c.TCH] = this.tcnt >> 8; return (data[c.TCNT] = this.tcnt & 0xff); };
    r[c.TIFR] = () => { this.count(); return data[c.TIFR]; };
    write(c.TIMSK, (v) => { data[c.TIMSK] = v; for (const f of Object.values(this.flags)) cpu.updateInterruptEnable(f, v); });
    w[c.TIFR] = (v, old, a, mask = 0xff) => { this.count(); for (const f of Object.values(this.flags)) cpu.clearInterruptByFlag(f, v & mask); return true; };
  }

  pwm(x) { const { data } = this.cpu, c = this.config; return !!(x === 'D' ? data[c.TCCRC] & 1 : data[c.TCCRA] & (x === 'A' ? 2 : 1)); }
  com(x) { const { data } = this.cpu, c = this.config; return x === 'D' ? (data[c.TCCRC] >> 2) & 3 : (data[c.TCCRA] >> (x === 'A' ? 6 : 4)) & 3; }
  get anyPwm() { return CHANNELS.some((x) => this.pwm(x)); }
  get dual() { return !!(this.cpu.data[this.config.TCCRD] & WGM40) && this.anyPwm; }
  get six() { return !!(this.cpu.data[this.config.TCCRD] & WGM41) && this.pwm('A'); }

  // the compare registers' new values taken: all at a period's end, else those a PWM mode does not hold
  load(end) {
    const { data } = this.cpu, e = data[this.config.TCCRE];
    if (e & TLOCK) return;
    for (const x of ['A', 'B', 'C', 'D']) {
      if (!end && (x === 'C' ? this.anyPwm : this.pwm(x))) continue;
      const enhanced = x !== 'C' && !!(e & ENHC);
      this.ocr[x] = enhanced ? this.raw[x] >> 1 : this.raw[x] & MAX;
      if (x !== 'C') this.half[x] = enhanced && this.raw[x] & 1 ? 0.5 : 0;
    }
  }

  // its clock's period (CPU cycles): the CPU's or the PLL's, over its prescaler
  clock() {
    const cs = this.cpu.data[this.config.TCCRB] & 15, { pll } = this;
    const hz = pll.asynchronous ? pll.timerMhz * 1e6 : this.hz;
    const period = cs && hz ? (this.hz / hz) * 2 ** (cs - 1) : 0;
    if (period !== this.period) { this.period = period; this.lastCycle = this.cpu.cycles; }
    this.schedule();
  }

  // ---- its count

  // the timer clocks since the last count, from one with something to do to the next
  clocks() {
    const { cpu, period } = this;
    if (!period) { this.lastCycle = cpu.cycles; return; }
    const at = this.n + (cpu.cycles - this.lastCycle) / period + EPS, end = Math.floor(at);
    while (this.n < end) {
      const d = this.distance();
      if (this.n + d > end) { this.skip(end - this.n); break; }
      this.skip(d - 1);
      this.flush(this.n + 1);
      this.skip(1, true);
    }
    this.flush(at);
  }

  // its clocks to the next with a match, a turn or a wrap
  distance() {
    const { tcnt, ocr } = this, top = ocr.C;
    let d;
    if (!this.dual) d = (tcnt <= top ? top : MAX) - tcnt + 1;
    else if (this.up && tcnt < top) d = top - tcnt;
    else d = this.up ? 1 : Math.max(tcnt, 1);
    const sign = this.dual && !this.up ? -1 : 1;
    for (const x of CHANNELS) { const k = (ocr[x] - tcnt) * sign; if (k > 0 && k < d) d = k; }
    return d;
  }

  // `k` clocks on: only counted, or (`act`) the one with something to do
  skip(k, act = false) {
    this.n += k;
    this.lastCycle += k * this.period;
    if (!act) { this.tcnt += this.dual && !this.up ? -k : k; return; }
    const top = this.ocr.C, dual = this.dual;
    let bottom = false;
    if (!dual) {
      bottom = this.tcnt === top || this.tcnt >= MAX;
      this.tcnt = bottom ? 0 : this.tcnt + 1;
    } else if (!this.up) {
      this.tcnt = Math.max(this.tcnt - 1, 0);
      if (this.tcnt === 0) { this.up = true; bottom = true; }
    } else if (this.tcnt + 1 >= top) { this.tcnt = this.tcnt > top ? this.tcnt - 1 : top; this.up = false; }
    else this.tcnt++;
    if (bottom) { this.cpu.setInterruptFlag(this.flags.OVF); if (this.anyPwm) this.load(true); }
    for (const x of CHANNELS) {
      const match = this.tcnt === this.ocr[x] && this.n !== this.blockedAt;
      // (a fast PWM's output set at BOTTOM, cleared by its match: the match's when both are now)
      if (bottom && !dual && this.pwm(x) && !(match && !this.half[x])) this.change(x, this.com(x) !== 3, 0);
      if (!match) continue;
      this.due.push({ at: this.n + 1, flag: this.flags[x] });
      this.matched(x, this.half[x]);
    }
  }

  // a match's change of its output: in a PWM mode by the count's direction, else as COM4x says
  matched(x, half = 0) {
    const com = this.com(x);
    if (this.pwm(x)) this.change(x, (this.dual && !this.up) !== (com === 3), half);
    else if (com) this.change(x, com === 1 ? !this.wave[x] : com === 3, half);
  }

  force(x) { if (!this.pwm(x)) this.matched(x); }

  // the waveform of `x` changed: its outputs' a clock later, a rising one its dead time later
  change(x, level, half) {
    if (level === this.wave[x]) return;
    this.wave[x] = level;
    const { data } = this.cpu, c = this.config, dead = this.pwm(x) && this.com(x) === 1;
    const step = 1 << ((data[c.TCCRB] & DTPS) >> 4);
    for (const out of this.outs) {
      if (out.x !== x) continue;
      const v = out.k ? !level : level;
      const at = this.n + half + 1 + (dead && v ? step * (out.k ? data[c.DT] & 15 : data[c.DT] >> 4) : 0);
      this.due = this.due.filter((e) => e.out !== out || e.at < at);
      this.due.push({ at, out, level: v });
    }
    if (!this.period) this.flush(Infinity);
  }

  // what is due up to the clock `at`
  flush(at) {
    if (!this.due.some((e) => e.at <= at)) return;
    const was = this.node.edge, now = this.due.filter((e) => e.at <= at).sort((a, b) => a.at - b.at);
    this.due = this.due.filter((e) => e.at > at);
    for (const e of now) {
      if (e.flag) { this.cpu.setInterruptFlag(e.flag); continue; }
      e.out.level = e.level;
      this.node.edge = Math.min(this.lastCycle + (e.at - this.n) * this.period, this.cpu.cycles);
      this.connect();
    }
    this.node.edge = was;
  }

  // ---- its outputs

  // each output on its pin, or the pin its port's, as the registers say now
  connect() {
    const { data } = this.cpu, c = this.config, six = this.six, inverted = data[c.TCCRB] & PWMX;
    for (const out of this.outs) {
      const com = this.com(out.x), pwm = this.pwm(six ? 'A' : out.x);
      const on = com && (six ? data[c.TCCRE] & out.enable : !out.k || (pwm && com === 1));
      let mode = NONE;
      if (on) {
        // (PWM6: OCW4A's on all six, inverted on the complements only when COM4x is 01)
        const from = six ? this.outs[out.k && com === 1 ? 1 : 0] : out;
        mode = from.level !== !!(inverted && pwm) ? SET : CLEAR;
      }
      if (mode === out.shown || (mode === NONE && out.shown === null)) continue;
      out.shown = mode;
      this.node.ports[out.port].timerOverridePin(out.bit, mode);
    }
  }

  // the fault protection: its edge on INT0 (FPNC4: held for four cycles) disconnects the outputs, once
  protect({ port, bit }) {
    const { cpu, config: c } = this, { data } = cpu;
    let level = false, last = 0;
    const edge = (value) => {
      const d = data[c.TCCRD];
      if (value === level) return;
      level = value;
      if (this.frozen || !(d & FPEN) || value !== !!(d & FPES)) return;
      this.clocks();
      data[c.TCCRA] &= 0x0f; data[c.TCCRC] &= 0x03; data[c.TCCRD] = d & ~FPEN;
      cpu.setInterruptFlag(this.fault);
      this.connect();
    };
    this.node.ports[port].externalClockListeners[bit] = (value) => {
      const n = ++last;
      if (data[c.TCCRD] & FPNC && !this.frozen) cpu.addClockEvent(() => { if (n === last) edge(value); }, 4);
      else edge(value);
    };
  }

  // the next clock with something to do awaited, when an interrupt or an output waits for it
  schedule() {
    const { cpu, period } = this;
    if (this.waiting) cpu.clearClockEvent(this.event);
    this.waiting = false;
    if (!period || this.frozen || !(cpu.data[this.config.TIMSK] || this.outs.some((o) => o.shown))) return;
    const next = Math.min(this.n + this.distance(), ...this.due.map((e) => e.at));
    this.waiting = true;
    cpu.addClockEvent(this.event, Math.ceil(this.lastCycle + (next - this.n) * period - cpu.cycles - EPS));
  }
}
