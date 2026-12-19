// Silinx - an RP2040 node's SPI and I²C masters (#9095; the node: core/bench-sim-rp2040.js): rp2040js's PL022 SPI and
// DW_apb_i2c made pins, as an AVR's SPI and TWI are (core/bench-sim-avr-spi.js, core/bench-sim-avr-twi.js). A GPIO whose
// function is an SPI's (F1: GPn's n % 4 is 0 RX, 1 CSn, 2 SCK, 3 TX) or an I²C's (F3: n even SDA, odd SCL) is the bus's
// pin: a frame the program writes becomes SCK's and MOSI's waveforms at the SPI's rate (clk_peri / (CPSDVSR (1 + SCR)))
// and mode (SPO, SPH), MSB first, MISO read at each sampling edge from the levels it got, the frame given back to the
// program at its end; each I²C step (a START, a repeated START, an address, a byte written, a byte read, a STOP) becomes
// SCL's and SDA's waveforms at the rate of its SCL counts (clk_sys / (HCNT + LCNT)), each line pulled low (0) or released
// (null: the bus's pull-up's 1), SDA read in the middle of each SCL high, the step's result given back at its end. CSn
// is not driven (MicroPython's and CircuitPython's chip select is the program's own pin, as on the board). The masters
// only, Motorola's SPI format only, one master on the I²C bus (no arbitration) and no clock stretching.
//
//   const spi = new Rp2040Spi(node, mcu.spi[0], 0);   // its pins: spi.pins (gp -> 'sck' | 'mosi' | 'miso')
//
// Isomorphic ES module, no DOM.
import { keepFrom } from './bench-sim-avr-spi.js';

export const SPI_FUNC = 1;
export const I2C_FUNC = 3;
const TX_EMPTY = 1 << 4;
const MS = 1 << 2;         // (the SPI's SSPCR1's: a peripheral, not the master)   // (the I²C's IC_RAW_INTR_STAT's)

/** The SPI a GPIO's SPI function is (the RP2040's function table: GP0-7 SPI0, 8-15 SPI1, 16-23 SPI0, 24-29 SPI1) and its
 *  role there ('miso', 'csn', 'sck', 'mosi'). */
export const spiPinOf = gp => ({ k: Math.floor(gp / 8) % 2, role: ['miso', 'csn', 'sck', 'mosi'][gp % 4] });
/** The I²C a GPIO's I²C function is (GP0-1 I2C0, 2-3 I2C1, and so on) and its role there ('sda', 'scl'). */
export const i2cPinOf = gp => ({ k: Math.floor(gp / 2) % 2, role: gp % 2 ? 'scl' : 'sda' });

// the bus's levels to come and those it got, shared by both masters: its changes [{ t, role, value }], in time order
class Bus {
  constructor(node, func, roleOf, periph, controls) {
    this.node = node;
    this.func = func;
    this.roleOf = roleOf;
    this.events = [];
    this.levels = {};
    this.pending = 0;
    this.inputs = new Map();   // (gp -> its levels got)
    this.alarm = node.mcu.clock.createAlarm(() => { const done = this.done; this.done = null; this.pending--; done?.(); });
    // (its control registers written (on or off, its mode): its pins' levels at rest from then, SCK's its CPOL)
    const write = periph.writeUint32.bind(periph);
    periph.writeUint32 = (offset, value) => {
      write(offset, value);
      if (controls.includes(offset)) for (const p of node.pins) node.pinChanged(p);
    };
  }

  // a step's end in `ps` from now: done() then (one at a time: each master waits for its step's end)
  after(ps, done) {
    this.pending++;
    this.done = done;
    this.alarm.schedule(Math.max(1, ps / 1000));
  }

  // the bus's role of a pin (by its GPIO's function now), or null
  role(gp) {
    if (gp == null || this.node.mcu.gpio[gp].functionSelect !== this.func) return null;
    const r = this.roleOf(gp);
    return r.k === this.k ? r.role : null;
  }

  // the GPIOs of the node's whose function is the bus's in `role` now
  gpsOf(role) { return this.node.pins.map(p => Number(p.slice(2))).filter(g => this.role(g) === role); }

  // changes to come ([t, role, value]…), on the pins whose function is the bus's when they are planned (a program may
  // give its pins back before the node's time reaches them)
  plan(changes) {
    const gps = { sck: this.gpsOf('sck'), mosi: this.gpsOf('mosi'), scl: this.gpsOf('scl'), sda: this.gpsOf('sda') };
    for (const [t, role, value] of changes) this.events.push({ t, role, value, gps: gps[role] });
    this.events.sort((a, b) => a.t - b.t);
  }

  /** The bus's changes up to t ([{ t, gp, value }], in time order). */
  take(t) {
    const out = [];
    while (this.events.length && this.events[0].t <= t) {
      const e = this.events.shift();
      this.levels[e.role] = e.value;
      for (const gp of e.gps) out.push({ t: e.t, gp, value: e.value });
    }
    return out;
  }

  // an input's level got at t on a GPIO that is the bus's in `role` when its function is (each its list of [{ t, value }],
  // the first the level before them): the levels before the CPU's time dropped but the last of them while no step is
  // under way (a step to come reads from its start on, #6251: the pin an input of the program's own until then)
  got(gp, t, value) {
    let list = this.inputs.get(gp);
    if (!list) this.inputs.set(gp, (list = [{ t: 0, value: null }]));
    list.push({ t, value });
    if (!this.pending) keepFrom(list, this.node.time);
  }
  // the levels got on the bus's input pin now (`role`: the GPIO of the node's whose function it is), [] none
  input(role) {
    const [gp] = this.gpsOf(role);
    return gp == null ? [] : this.inputs.get(gp) ?? [];
  }
  // a step's input's levels read: those before the last one no longer needed
  forget(list, t) {
    const last = list.findLastIndex(m => m.t <= t);
    if (last > 0) list.splice(0, last);
  }
  levelAt(list, t) {
    let v = list[0]?.value ?? null;
    for (const m of list) if (m.t <= t) v = m.value;
    return v;
  }
}

export class Rp2040Spi extends Bus {
  /** node: the Rp2040Node; spi: rp2040js's RPSPI; k: its number. */
  constructor(node, spi, k) {
    super(node, SPI_FUNC, spiPinOf, spi, [0x000, 0x004]);   // (SSPCR0, SSPCR1)
    this.spi = spi;
    this.k = k;
    spi.onTransmit = value => this.start(value);
  }

  // (its mode's bits read here, CPOL SPO and CPHA SPH, and its master's MS in SSPCR1: rp2040js's spiMode swaps modes 2
  // and 3, its masterMode reads SSPCR0)
  get cpol() { return (this.spi.control0 >> 6) & 1; }
  get cpha() { return (this.spi.control0 >> 7) & 1; }
  /** Whether the SPI drives its pin of `role` now: a master's SCK or MOSI, enabled or not (the PL022's output enables
   *  follow its MS bit alone: the Pico SDK disables it while it sets its format, its lines held). */
  drives(role) { return (role === 'sck' || role === 'mosi') && !(this.spi.control1 & MS); }
  /** SCK's or MOSI's level now (SCK at rest: its CPOL). */
  level(role) { return this.levels[role] ?? (role === 'sck' ? this.cpol : 0); }

  // a frame the program wrote: SCK's cycles and MOSI's bits from now, MISO sampled on the mode's edges
  start(value) {
    const hz = this.spi.clockFrequency || this.node.mcu.clkPeri / 2, half = 1e12 / hz / 2, t0 = this.node.time;
    const n = this.spi.dataBits, cpol = this.cpol, cpha = this.cpha, samples = [], changes = [];
    for (let i = 0; i < n; i++) {
      const bit = (value >> (n - 1 - i)) & 1, lead = t0 + (2 * i + 1) * half, trail = t0 + (2 * i + 2) * half;
      // (SPH 0: the bit out before the leading edge, read on it; SPH 1: out on the leading edge, read on the trailing)
      changes.push([cpha ? lead : t0 + 2 * i * half, 'mosi', bit], [lead, 'sck', 1 - cpol], [trail, 'sck', cpol]);
      samples.push(cpha ? trail : lead);
    }
    this.plan(changes);
    const miso = this.input('miso');
    this.after(2 * n * half, () => this.finish(samples, miso));
  }

  // the frame's end: MISO's bits as they were at their edges, to the program
  finish(samples, miso) {
    let v = 0;
    for (const t of samples) v = (v << 1) | (this.levelAt(miso, t) === 1 ? 1 : 0);
    this.forget(miso, samples.at(-1));
    this.spi.completeTransmit(v);
  }
}

export class Rp2040I2c extends Bus {
  /** node: the Rp2040Node; i2c: rp2040js's RPI2C; k: its number. */
  constructor(node, i2c, k) {
    super(node, I2C_FUNC, i2cPinOf, i2c, []);
    this.i2c = i2c;
    this.k = k;
    i2c.onStart = repeated => this.start(repeated);
    i2c.onConnect = (addr, mode) => this.send(((addr & 0x7f) << 1) | (mode ? 1 : 0), ack => i2c.completeConnect(ack));
    i2c.onWriteByte = value => this.send(value, ack => i2c.completeWrite(ack));
    i2c.onReadByte = ack => this.readByte(ack);
    i2c.onStop = () => this.step([[0.5, 'sda', 0], [1, 'scl', null], [2, 'sda', null]], 2, () => i2c.completeStop());
    // (an abort flushes its TX FIFO: TX_EMPTY then, as the hardware's level says it and the Pico SDK waits for it;
    // rp2040js's raises it only when a command leaves the FIFO, so that a NACKed address timed out)
    const abort = i2c.abort.bind(i2c);
    i2c.abort = reason => { abort(reason); i2c.setInterrupts(TX_EMPTY); };
  }

  /** Whether the I²C drives its pins now: enabled, or a transfer under way (the Pico SDK disables it to set its next
   *  target, between a write with no STOP and its read's repeated START, the bus held). */
  drives(role) { return (role === 'scl' || role === 'sda') && (!!(this.i2c.enable & 1) || this.i2c.state !== 0); }
  /** SCL's or SDA's level now: 0 pulled low, null released. */
  level(role) { return this.levels[role] ?? null; }

  // half of SCL's period (ps): its high and low counts' mean, in clk_sys's cycles
  half() { return ((this.i2c.sclHighPeriod + this.i2c.sclLowPeriod) / 2) * (1e12 / this.node.mcu.clkSys); }

  // the changes ([k, role, value]: k half periods from now), and the step's end at `end` half periods: done(t0, h, the
  // levels SDA got)
  step(changes, end, done) {
    const h = this.half(), t0 = this.node.time;
    this.plan(changes.map(([k, role, value]) => [t0 + k * h, role, value]));
    const sda = this.input('sda');
    this.after(end * h, () => done(t0, h, sda));
  }

  start(repeated) {
    // (from SCL low, a repeated START: SDA and SCL released first)
    const c = repeated ? [[0, 'sda', null], [1, 'scl', null], [2, 'sda', 0], [3, 'scl', 0]] : [[0, 'scl', null], [0, 'sda', null], [1, 'sda', 0], [2, 'scl', 0]];
    this.step(c, repeated ? 3 : 2, () => this.i2c.completeStart());
  }

  // a byte's 8 bits and its ninth (its ACK), SDA set at a quarter of each bit (SCL low), SCL high at its half: the
  // changes, the bits' sampling times (half periods)
  bits(byte, ninth) {
    const changes = [], at = [];
    for (let i = 0; i < 9; i++) {
      changes.push([2 * i + 0.5, 'sda', i < 8 ? ((byte >> (7 - i)) & 1 ? null : 0) : ninth], [2 * i + 1, 'scl', null], [2 * i + 2, 'scl', 0]);
      at.push(2 * i + 1.5);
    }
    return { changes, at };
  }

  // SDA's levels at a step's sampling times (the other end's; released: the pull-up's 1), those before no longer needed
  read(t0, h, sda, at) {
    const v = at.map(k => (this.levelAt(sda, t0 + k * h) === 0 ? 0 : 1));
    this.forget(sda, t0 + at.at(-1) * h);
    return v;
  }

  // a byte sent, the peripheral's ACK read (SDA low at the ninth bit)
  send(byte, done) {
    const { changes, at } = this.bits(byte, null);
    this.step(changes, 18, (t0, h, sda) => done(this.read(t0, h, sda, [at[8]])[0] === 0));
  }
  readByte(ack) {
    const { changes, at } = this.bits(0xff, ack ? 0 : null);
    this.step(changes, 18, (t0, h, sda) => this.i2c.completeRead(this.read(t0, h, sda, at.slice(0, 8)).reduce((b, v) => (b << 1) | v, 0)));
  }
}
