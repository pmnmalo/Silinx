// silinx-pic24 - the I²C modules, I2C1 to I2C3 (#5481, DS30010074 section 18), in master mode: I2CxCON1 (I2CEN; the
// events SEN, RSEN, PEN, RCEN, ACKEN with ACKDT), I2CxSTAT (ACKSTAT, TRSTAT, BCL, P, S, R_W, RBF, TBF), I2CxTRN, I2CxRCV,
// I2CxBRG (Fscl = Fcy / (I2CxBRG + 2)); each event's time (a start, a stop, an acknowledge a bit's; a byte nine bits),
// its end clearing its bit and raising the master interrupt (MI2C1 IRQ 17, MI2C2 50, MI2C3 71). The devices on the
// bus (i2c.attach(address, device)) answer by their 7-bit address: start(read), write(byte) -> acknowledged,
// read() -> byte, stop(); a byte to an address nobody answers is not acknowledged (ACKSTAT 1). The events' waveforms on
// the module's pins (#6074: I2C1 SCL RA14, SDA RA15; I2C2 RA2, RA3; I2C3 RE6, RE7), open drain, each line pulled low or
// released (a pull-up's 1) while the module is enabled: a start (SDA falling while SCL is high, then SCL low), a
// repeated start, a stop (SDA rising while SCL is high), a byte's 8 bits MSB first and the acknowledge's clock, a
// read's 8 clocks, the master's acknowledge; each bit set while SCL is low, SCL high its second half. When no device of
// the board answers an address, SDA's pin is read three quarters into each bit the peripheral sets (the acknowledge, a
// read's bits): a link's peripheral (the System's) answers there.
//
// Not modelled: the slave mode (I2CxADD, I2CxMSK, the slave interrupt), the 10-bit addresses, the bus collisions (BCL
// never set) and other masters, clock stretching, I2COV, SMBus levels.

// the PIC24FJ1024GB610's: a dsPIC33's its own (#5506). at: its registers' offsets; brg: I2CxBRG's writable bits; divider: Fcy / Fscl, by I2CxBRG
const I2CS = [
  { n: 1, base: 0x0494, irq: 17, scl: 'RA14', sda: 'RA15' },
  { n: 2, base: 0x04a4, irq: 50, scl: 'RA2', sda: 'RA3' },
  { n: 3, base: 0x04b4, irq: 71, scl: 'RE6', sda: 'RE7' },
];
const GB610_I2C = { units: I2CS, at: { CON2: 0x8, STAT: 0xa, ADD: 0xc, MSK: 0xe }, brg: 0xffff, divider: (brg) => brg + 2 };
const RCV = 0x0, TRN = 0x2, BRG = 0x4, CON1 = 0x6;
const I2CEN = 0x8000, SEN = 0x01, RSEN = 0x02, PEN = 0x04, RCEN = 0x08, ACKEN = 0x10, ACKDT = 0x20;
const ACKSTAT = 0x8000, TRSTAT = 0x4000, P = 0x0010, S = 0x0008, RW = 0x0004, RBF = 0x0002, TBF = 0x0001;

class I2c {
  /** ports: the device's (gpio.js), for SCL's and SDA's pins; none: no waveforms. */
  constructor(mcu, { n, base, irq, scl, sda }, ports, spec) {
    Object.assign(this, { mcu, n, base, irq, ports, spec, statAt: base + spec.at.STAT, pins: { scl, sda } });
    this.devices = new Map();   // 7-bit address -> device
    this.target = null;         // the device addressed ({ dev } or { link }: the pins'), and whether it reads
    this.event = null;
    this.waves = [];            // the waveform's events to come
    this.samples = [];          // SDA's levels read in the event
    mcu.register(base + RCV, { reset: 0, mask: 0, read: () => { this.setStat(this.stat & ~RBF); return this.mcu.get(base + RCV); } });
    mcu.register(base + TRN, { reset: 0x00ff, mask: 0x00ff, write: (v) => this.transmit(v) });
    mcu.register(base + BRG, { reset: 0, mask: spec.brg });
    mcu.register(base + CON1, { reset: 0x1000, mask: 0xbfff, write: (v, old) => this.control(v, old) });
    if (spec.at.CON2) mcu.register(base + spec.at.CON2, { reset: 0 });
    mcu.register(this.statAt, { reset: 0, mask: 0 });
    mcu.register(base + spec.at.ADD, { reset: 0, write: (v) => { if (v) mcu.cpu.say('warning', `${this.name}: the slave mode (its address in I2CxADD) is not emulated: it answers no master`, `${this.name}-slave`); } });
    mcu.register(base + spec.at.MSK, { reset: 0 });
    mcu.attach(this);
  }

  get con() { return this.mcu.get(this.base + CON1); }
  get stat() { return this.mcu.get(this.statAt); }
  setStat(v) { this.mcu.set(this.statAt, v); }
  get name() { return `I2C${this.n}`; }
  /** Fscl: Fcy / (I2CxBRG + 2) on the PIC24. */
  get fscl() { return this.mcu.fpb / this.spec.divider(this.mcu.get(this.base + BRG)); }

  /** A device answering at its 7-bit address: start(read), write(byte) -> true (acknowledged), read() -> byte, stop(). */
  attach(address, device) { if (!this.unpinned) this.devices.set(address & 0x7f, device); }

  // an event's end after `bits` bit times: its bit cleared (CON1's), the master interrupt
  after(bits, fn) {
    this.mcu.cancel(this.event);
    this.event = this.mcu.schedule(this.mcu.time + bits / this.fscl * 1e12, () => { this.event = null; this.waves = []; fn(); this.mcu.cpu.raise(this.irq); });
  }

  // (a module whose lines come to no pin of the package: a dsPIC33's I2C1, #5506)
  get unpinned() { return !!this.ports && !this.pins.scl; }

  // a line's level from t (ps) on: 0 (pulled low) or null (released); undefined: the module no longer owns its pin
  line(sig, level, t = this.mcu.time) {
    if (!this.ports || this.unpinned) return;
    const set = () => this.ports.override(this.pins[sig], `${sig.toUpperCase()}${this.n}`, level);
    if (t <= this.mcu.time) set(); else this.waves.push(this.mcu.schedule(t, set));
  }
  // SDA's level read at t into the event's samples (a released, floating line: its pull-up's 1)
  sample(t) { if (this.unpinned) this.samples.push(1); else this.waves.push(this.mcu.schedule(t, () => this.samples.push(this.ports.level(this.pins.sda) === 0 ? 0 : 1))); }
  // the waveforms of an event from now (T a bit's time): a start, a repeated start, a stop; bits: SDA's levels of a
  // byte's clocks (0, 1 released), read: the clocks whose SDA the peripheral sets
  waveform(kind, bits = [], read = []) {
    const t0 = this.mcu.time, T = 1e12 / this.fscl;
    this.samples = [];
    if (kind === 'start') { this.line('sda', 0, t0 + T / 2); this.line('scl', 0, t0 + T); return; }
    if (kind === 'restart') { this.line('sda', null, t0); this.line('scl', null, t0 + T / 4); this.line('sda', 0, t0 + T / 2); this.line('scl', 0, t0 + T); return; }
    if (kind === 'stop') { this.line('sda', 0, t0); this.line('scl', null, t0 + T / 2); this.line('sda', null, t0 + T); return; }
    bits.forEach((b, k) => {
      const t = t0 + k * T;
      this.line('sda', b ? null : 0, t + T / 8);
      this.line('scl', null, t + T / 2);
      this.line('scl', 0, t + T);
      if (read.includes(k)) this.sample(t + (3 * T) / 4);
    });
  }
  clear(bit) { this.mcu.set(this.base + CON1, this.con & ~bit); }

  control(v, old) {
    if (!(v & I2CEN)) { this.cancel(); if (old & I2CEN) { this.line('scl', undefined); this.line('sda', undefined); } return; }
    if (this.unpinned) this.mcu.cpu.say('warning', `${this.name}'s SDA and SCL are on no pin of this package (FPOR's ALTI2C${this.n}, 0 for the alternate ones): nothing answers`, `${this.name}-pins`);
    // (enabled: SCL and SDA the module's, released)
    if (!(old & I2CEN)) { this.line('scl', null); this.line('sda', null); }
    const set = v & ~old;
    if (set & SEN) { this.waveform('start'); this.after(1, () => { this.clear(SEN); this.setStat((this.stat | S) & ~P); this.target = null; this.first = true; }); }
    else if (set & RSEN) { this.waveform('restart'); this.after(1, () => { this.clear(RSEN); this.target?.dev?.stop?.(); this.target = null; this.first = true; }); }
    else if (set & PEN) { this.waveform('stop'); this.after(1, () => { this.clear(PEN); this.target?.dev?.stop?.(); this.target = null; this.setStat((this.stat | P) & ~S); }); }
    else if (set & RCEN) {
      // (8 clocks, SDA released: the peripheral's bits)
      this.waveform('byte', [1, 1, 1, 1, 1, 1, 1, 1], [0, 1, 2, 3, 4, 5, 6, 7]);
      this.after(9, () => {
        this.clear(RCEN);
        const t = this.target, b = !t?.read ? 0xff : t.dev ? t.dev.read?.() ?? 0xff : this.samples.reduce((x, v) => x * 2 + v, 0);
        this.mcu.set(this.base + RCV, b & 0xff);
        this.setStat(this.stat | RBF);
      });
    } else if (set & ACKEN) {
      this.waveform('byte', [this.con & ACKDT ? 1 : 0]);
      this.after(1, () => { this.clear(ACKEN); this.target?.dev?.ack?.(!(this.con & ACKDT)); });
    }
  }

  // I2CxTRN written: TBF and TRSTAT while its 8 bits and the acknowledge shift; the first byte after a start the address
  transmit(v) {
    if (!(this.con & I2CEN)) return;
    if (this.stat & TBF) { this.mcu.cpu.say('warning', `${this.name}: I2CxTRN written while a byte is shifting (TBF): ignored`, `${this.name}-tbf`); return; }
    this.setStat(this.stat | TBF | TRSTAT);
    // (its 8 bits MSB first, then SDA released for the acknowledge's clock, read)
    this.waveform('byte', [...Array.from({ length: 8 }, (_, i) => (v >> (7 - i)) & 1), 1], [8]);
    this.after(9, () => {
      let ack = false;
      // (no device of the board: the acknowledge on SDA's pin, a link's peripheral's)
      const pinAck = this.samples[0] === 0;
      if (this.first) {
        this.first = false;
        const dev = this.devices.get((v >> 1) & 0x7f), read = (v & 1) === 1;
        if (dev) { this.target = { dev, read }; dev.start?.(read); ack = true; } else if (pinAck) { this.target = { link: true, read }; ack = true; }
        this.setStat((this.stat & ~RW) | (read ? RW : 0));
      } else if (this.target && !this.target.read) ack = this.target.dev ? !!this.target.dev.write?.(v & 0xff) : pinAck;
      this.setStat((this.stat & ~(TBF | TRSTAT | ACKSTAT)) | (ack ? 0 : ACKSTAT));
    });
  }

  cancel() {
    this.mcu.cancel(this.event);
    for (const w of this.waves) this.mcu.cancel(w);
    this.event = null;
    this.waves = [];
  }
  reset() { this.cancel(); this.target = null; }
}

/** The device's I²C modules (the PIC24FJ1024GB610's three); ports: the device's, their pins' waveforms (#6074). */
export function createI2cs(mcu, ports = null, spec = GB610_I2C) { return spec.units.map((s) => new I2c(mcu, s, ports, spec)); }
