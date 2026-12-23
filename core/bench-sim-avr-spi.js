// Silinx - an AVR node's SPI master (#5214; the node: core/bench-sim-avr.js): the chip's SPI (avr8js's AVRSPI, its
// registers SPCR, SPSR, SPDR) made pins, as its USART is: a byte the program writes to SPDR becomes SCK's and MOSI's
// waveforms (an Uno's D13, D11) at its clock divider and mode (CPOL, CPHA; MSB or LSB first), and MISO (D12) is read at each
// sampling edge from the levels it got, the byte given back to the program at the transfer's end (SPIF). SS (D10) is
// the program's own pin, as on the board. The master only (the SPI's peripheral mode, MSTR clear, is not emulated).
//
// Isomorphic ES module, no DOM.

const SPE = 0x40, MSTR = 0x10;

/** A list of levels ([{ t, value }], in time order) cut in place to the last one at or before `t` and those after it. */
export function keepFrom(levels, t) {
  const last = levels.findLastIndex(m => m.t <= t);
  if (last > 0) levels.splice(0, last);
}

export class AvrSpi {
  /** node: the AvrNode; lib: avr8js's names; config: the SPI's configuration; hz: the CPU's clock; cyclePs: a cycle's
   *  time (ps); pins: its board's { sck, mosi, miso }. */
  constructor(node, { AVRSPI }, config, hz, cyclePs, { sck, mosi, miso }) {
    Object.assign(this, { node, config, sck, mosi, miso });
    this.cyclePs = cyclePs;
    this.spi = new AVRSPI(node.cpu, config, hz);
    this.events = [];                    // SCK's and MOSI's changes to come: [{ t, pin, value }]
    this.levels = { [sck]: null, [mosi]: null };
    this.misoIn = [];                    // MISO's levels got: [{ t, value }], the first the level before them
    this.pending = 0;                    // the transfers begun, not yet finished
    this.spi.onByte = (byte) => this.start(byte);
  }

  /** Whether the SPI drives SCK and MOSI now: enabled, a master. */
  get on() { const c = this.node.cpu.data[this.config.SPCR]; return !!(c & SPE) && !!(c & MSTR); }
  drives(pin) { return (pin === this.sck || pin === this.mosi) && this.on; }
  /** SCK's or MOSI's level now (SCK at rest: its CPOL). */
  level(pin) { return this.levels[pin] ?? (pin === this.sck ? this.spi.spiMode >> 1 : 0); }

  // a byte written to SPDR: SCK's 8 cycles and MOSI's bits from now, MISO sampled on the mode's edges
  start(byte) {
    const half = (this.spi.clockDivider / 2) * this.cyclePs, t0 = this.node.time;
    const mode = this.spi.spiMode, cpol = mode >> 1, cpha = mode & 1, msb = this.spi.dataOrder === 'msbFirst';
    const samples = [];
    for (let i = 0; i < 8; i++) {
      const bit = (byte >> (msb ? 7 - i : i)) & 1, lead = t0 + (2 * i + 1) * half, trail = t0 + (2 * i + 2) * half;
      // (CPHA 0: the bit out before the leading edge, read on it; CPHA 1: out on the leading edge, read on the trailing)
      this.events.push({ t: cpha ? lead : t0 + 2 * i * half, pin: this.mosi, value: bit }, { t: lead, pin: this.sck, value: 1 - cpol }, { t: trail, pin: this.sck, value: cpol });
      samples.push(cpha ? trail : lead);
    }
    this.events.sort((a, b) => a.t - b.t);
    this.pending++;
    this.node.cpu.addClockEvent(() => { this.pending--; this.finish(samples, msb); }, this.spi.transferCycles);
  }

  // the transfer's end: MISO's bits as they were at their edges, the byte to SPDR
  finish(samples, msb) {
    let byte = 0;
    samples.forEach((t, i) => { if (this.misoAt(t) === 1) byte |= 1 << (msb ? 7 - i : i); });
    // (the levels before the last edge no longer needed: the last one kept, as the level before what comes)
    const last = this.misoIn.findLastIndex(m => m.t <= samples.at(-1));
    if (last > 0) this.misoIn.splice(0, last);
    this.spi.completeTransfer(byte);
  }
  misoAt(t) {
    let v = this.misoIn[0]?.value ?? null;
    for (const m of this.misoIn) if (m.t <= t) v = m.value;
    return v;
  }

  /** MISO's level got at t (the node's setPin); with no transfer under way, the levels before the CPU's time dropped but
   *  the last of them (a transfer to come samples from its start on, #6251: its pin an input of the program's own). */
  gotMiso(t, value) {
    this.misoIn.push({ t, value });
    if (!this.pending) keepFrom(this.misoIn, this.node.time);
  }

  /** SCK's and MOSI's changes up to t, in time order (the node's output changes while the SPI drives them). */
  take(t) {
    const out = [];
    while (this.events.length && this.events[0].t <= t) {
      const e = this.events.shift();
      this.levels[e.pin] = e.value;
      out.push(e);
    }
    return out;
  }
}
