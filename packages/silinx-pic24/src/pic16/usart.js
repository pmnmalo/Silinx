// silinx-pic24 - a mid-range PIC's USART in its asynchronous mode (#5506, DS39582C section 10; #10068, DS40044G section 12):
// the baud rate generator
// (SPBRG, BRGH), the transmitter (TXREG, then the shift register: TXIF, TRMT) on RC6 (the PIC16F62XA's RB2), the receiver on RC7 (RB1) with its
// two-word FIFO (RCIF, FERR, OERR), the ninth bit and the address detect (ADDEN).
//
// The generator runs freely, from SPBRG's last write: a frame starts at its next shift clock (figure 10-2). The receiver
// starts at a falling edge and reads each bit once, at its middle, not the majority of three samples (section 10.1.1).
//
// On the PIC18 (lateTxif) TXIF is not cleared by TXREG's write itself: it is valid from the second cycle after (DS39564C 16.2.1's note, #11031).
//
// Where the data sheet is silent: SPEN gives the pins only, as figure 10-1 draws it (the transmitter shifts without it);
// TXEN cleared empties TXREG too; CREN cleared keeps the words received, SPEN cleared drops them; FERR and RX9D keep the
// last word's once the FIFO is empty.
//
// Not modelled: the synchronous modes (said when a program turns one on).

const CSR = { TX9: 0x40, TXEN: 0x20, SYNC: 0x10, BRGH: 0x04, TRMT: 0x02, TX9D: 0x01 };                      // TXSTA
const RCS = { SPEN: 0x80, RX9: 0x40, CREN: 0x10, ADDEN: 0x08, FERR: 0x04, OERR: 0x02, RX9D: 0x01 };         // RCSTA
const TXIF = 0x10, RCIF = 0x20;

export class Usart {
  constructor(mcu, { lateTxif = false } = {}) {
    this.mcu = mcu;
    this.lateTxif = lateTxif;
    this.pins = mcu.device.usart;
    this.clear();
    mcu.register('TXSTA', { written: (v, old) => this.writeTxsta(v, old) });
    mcu.register('RCSTA', { written: (v, old) => this.writeRcsta(v, old) });
    mcu.register('TXREG', { written: (v) => this.write(v) });
    mcu.register('RCREG', { read: () => this.read() });
    mcu.register('SPBRG', { written: () => this.restartClock() });
    mcu.ports.onInput(this.pins.rx, (level) => this.edge(level));
  }

  clear() {
    this.brgFrom = this.mcu.cpu.now;   // (the cycle the generator counts from)
    this.txreg = 0;
    this.full = false;      // TXREG holds a word that the shift register has not taken
    this.loadAt = null;     // (the cycle at which it takes it)
    this.loading = null;
    this.held = null;       // (TXIF as it was until this event, lateTxif)
    this.frame = null;      // the word being sent: { bits, i } (i -1: its start bit not yet out)
    this.shifting = null;
    this.rx = null;         // the word being received: { n (the bit), v, nine, event }
    this.fifo = [];         // [{ v, nine, ferr }], two at most
    this.sleptAt = null;
  }

  get txsta() { return this.mcu.get('TXSTA'); }
  get rcsta() { return this.mcu.get('RCSTA'); }
  /** A bit's time, in instruction cycles (table 10-1: 16 or 64 (SPBRG + 1) periods of the oscillator). */
  get bitCycles() { return (this.txsta & CSR.BRGH ? 4 : 16) * (this.mcu.get('SPBRG') + 1); }
  get sending() { return (this.txsta & (CSR.TXEN | CSR.SYNC)) === CSR.TXEN; }
  get receiving() { return (this.rcsta & (RCS.SPEN | RCS.CREN)) === (RCS.SPEN | RCS.CREN) && !(this.txsta & CSR.SYNC); }

  // a register's read-only bits
  put(name, bits, on) { const { cpu, regs } = this.mcu, a = regs[name]; cpu.mem[a] = on ? cpu.mem[a] | bits : cpu.mem[a] & ~bits; }
  flag(bit, on) { this.mcu.cpu.setFlag(this.mcu.regs.PIR1, bit, on); }
  txFlag() { if (!this.held) this.flag(TXIF, this.sending && !this.full); }
  // (TXIF held no longer: its value now)
  release() { if (this.held) { this.mcu.cancel(this.held); this.held = null; this.txFlag(); } }

  // ---- the baud rate generator
  restartClock() {
    this.brgFrom = this.mcu.cpu.now;
    if (this.shifting) this.nextShift();
  }
  /** The shift register's next bit at the generator's next shift clock. */
  nextShift() {
    const { mcu } = this, bit = this.bitCycles;
    mcu.cancel(this.shifting);
    this.shifting = mcu.schedule(this.brgFrom + (Math.floor((mcu.cpu.now - this.brgFrom) / bit) + 1) * bit, () => this.shift());
  }

  // ---- the registers
  writeTxsta(v, old) {
    this.settle(old);
    this.release();
    if (v & ~old & CSR.SYNC) this.mcu.cpu.say('warning', `the USART's synchronous modes (TXSTA's SYNC) are not emulated: ${this.pins.tx} and ${this.pins.rx} stay ports`, 'usart-sync');
    if ((v ^ old) & CSR.BRGH) this.restartClock();
    const was = (old & (CSR.TXEN | CSR.SYNC)) === CSR.TXEN;
    if (was && !this.sending) this.stopTx();
    else if (!was && this.sending && this.full) this.load();
    if (!this.receiving) this.stopRx();
    this.txFlag();
    this.line();
  }

  writeRcsta(v) {
    if (!this.receiving) this.stopRx();
    if (!(v & RCS.CREN)) this.put('RCSTA', RCS.OERR, false);
    if (!(v & RCS.SPEN)) { this.fifo = []; this.flag(RCIF, false); }
    this.line();
  }

  // TX: the frame's bit, or 1 between them; high impedance with the transmitter off; the port's with SPEN 0
  line() {
    const { ports } = this.mcu, { frame } = this;
    if (!(this.rcsta & RCS.SPEN) || this.txsta & CSR.SYNC) ports.override(this.pins.tx, undefined);
    else ports.override(this.pins.tx, !this.sending ? null : frame && frame.i >= 0 ? frame.bits[frame.i] : 1);
  }

  // ---- the transmitter (section 10.2.1)
  write(v) {
    this.settle();
    this.release();
    if (this.full) this.mcu.cpu.say('warning', 'TXREG written before the USART took its last word (TXIF 0): that word is lost', 'usart-txreg');
    this.txreg = v;
    this.full = true;
    if (!this.lateTxif) this.txFlag();
    if (this.sending && !this.frame) this.load();
    // (after the load: a word taken at once leaves TXIF 1 throughout)
    if (this.lateTxif) this.held = this.mcu.schedule(this.mcu.cpu.now + 1, () => { this.held = null; this.txFlag(); });
  }

  /** The shift register takes TXREG's word a cycle from now (TXIF set again then). */
  load() {
    this.loadAt = this.mcu.cpu.now + 1;
    this.loading = this.mcu.schedule(this.loadAt, () => { this.take(); this.nextShift(); });
  }
  // (a load due at this very cycle, its clock event not run yet: first, with TXSTA as it was)
  settle(txsta) {
    if (this.loadAt === null || this.loadAt > this.mcu.cpu.now) return;
    this.mcu.cancel(this.loading);
    this.take(txsta);
    this.nextShift();
  }
  take(txsta = this.txsta) {
    this.loadAt = this.loading = null;
    const bits = [0];
    for (let i = 0; i < 8; i++) bits.push((this.txreg >> i) & 1);
    if (txsta & CSR.TX9) bits.push(txsta & CSR.TX9D);
    bits.push(1);
    this.frame = { bits, i: -1 };
    this.full = false;
    this.put('TXSTA', CSR.TRMT, false);
    this.txFlag();
  }

  shift() {
    this.shifting = null;
    if (++this.frame.i === this.frame.bits.length) {
      this.frame = null;
      if (this.full) { this.take(); this.frame.i = 0; }   // (back to back, figure 10-3)
      else this.put('TXSTA', CSR.TRMT, true);
    }
    this.line();
    if (this.frame) this.nextShift();
  }

  stopTx() {
    this.mcu.cancel(this.loading);
    this.mcu.cancel(this.shifting);
    this.loadAt = this.loading = this.shifting = this.frame = null;
    this.full = false;
    this.put('TXSTA', CSR.TRMT, true);
  }

  // ---- the receiver (sections 10.2.2, 10.2.3)
  edge(level) {
    if (level || this.rx || !this.receiving || this.mcu.cpu.sleeping) return;
    this.rx = { n: 0, v: 0, nine: (this.rcsta & RCS.RX9) !== 0, event: null };
    this.sampleIn(this.bitCycles / 2);
  }
  sampleIn(cycles) { this.rx.event = this.mcu.schedule(this.mcu.cpu.now + cycles, () => this.sample()); }

  sample() {
    const { rx } = this, level = this.mcu.ports.level(this.pins.rx);
    if (rx.n === 0 && level) { this.rx = null; return; }   // (no start bit: a glitch)
    if (rx.n > (rx.nine ? 9 : 8)) {
      this.rx = null;
      this.received({ v: rx.v & 0xff, nine: rx.v >> 8, ferr: !level });
      return;
    }
    if (rx.n) rx.v |= level << (rx.n - 1);
    rx.n++;
    this.sampleIn(this.bitCycles);
  }

  received(word) {
    const c = this.rcsta;
    if (c & RCS.OERR || (c & RCS.RX9 && c & RCS.ADDEN && !word.nine)) return;
    if (this.fifo.length === 2) {
      this.put('RCSTA', RCS.OERR, true);
      this.mcu.cpu.say('warning', 'the USART received a third word with two unread in RCREG: it is lost, and nothing more is received until CREN is cleared (OERR)', 'usart-oerr');
      return;
    }
    this.fifo.push(word);
    this.top();
    this.flag(RCIF, true);
  }

  // RCREG read: the oldest word, FERR and RX9D the next one's then
  read() {
    const word = this.fifo.shift();
    if (word) {
      this.mcu.cpu.mem[this.mcu.regs.RCREG] = word.v;
      this.top();
      this.flag(RCIF, this.fifo.length > 0);
    }
    return undefined;
  }
  top() {
    const [word] = this.fifo;
    if (!word) return;
    this.put('RCSTA', RCS.FERR, word.ferr);
    this.put('RCSTA', RCS.RX9D, word.nine);
  }

  stopRx() { if (this.rx) this.mcu.cancel(this.rx.event); this.rx = null; }

  // ---- Sleep stops it, a frame being sent where it is; a word being received is lost
  sleep() {
    this.settle();
    this.stopRx();
    this.mcu.cancel(this.shifting);
    this.sleptAt = this.mcu.cpu.now;
  }
  wake() {
    if (this.sleptAt !== null) this.brgFrom += this.mcu.cpu.now - this.sleptAt;
    this.sleptAt = null;
    if (this.frame) this.nextShift();
  }

  reset() {
    this.stopTx();
    this.stopRx();
    this.clear();
    this.line();
  }
}
