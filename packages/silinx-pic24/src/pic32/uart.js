// silinx-pic24 - the PIC32MX's UART1 and UART2 (#5506, DS61107G, the data sheet's section 20): UxMODE (ON, SIDL, UEN's CTS and
// RTS, WAKE, LPBACK, RXINV, BRGH, PDSEL, STSEL), UxSTA, a transmit and a receive buffer of 4 characters each, PBCLK / (16 or
// 4 x (UxBRG + 1)) bauds, the break; its three requests, received, transmit and error, as URXISEL and UTXISEL choose them.
// The characters are their bits on the pins: a start's fall begins a reception, each bit read at its middle. onTransmit tells a
// character sent and receive() gives one from outside, a terminal's, with no pin.
//
// Asleep, or in Idle with SIDL, it stops: the character being sent or received is dropped, the line at rest.
//
// Not modelled: IrDA (IREN), the measure of the bauds (ABAUD), the 16 times baud clock on the RTS pin (UEN 11), RTS's simplex
// mode (RTSMD), the automatic address detection (ADM_EN); each said when a program sets it.

const UARTS = [
  { n: 1, base: 0x06000, rx: 'RF2', tx: 'RF3', cts: 'RD14', rts: 'RD15' },
  { n: 2, base: 0x06200, rx: 'RF4', tx: 'RF5', cts: 'RF12', rts: 'RF13' },
];
const ON = 0x8000, SIDL = 0x2000, IREN = 0x1000, RTSMD = 0x800, UEN = 0x300, WAKE = 0x80, LPBACK = 0x40, ABAUD = 0x20, RXINV = 0x10, BRGH = 8;
const ADM_EN = 0x1000000, UTXINV = 0x2000, URXEN = 0x1000, UTXBRK = 0x800, UTXEN = 0x400, UTXBF = 0x200, TRMT = 0x100, ADDEN = 0x20, RIDLE = 0x10, PERR = 8, FERR = 4, OERR = 2, URXDA = 1;
const DEPTH = 4;

class Uart {
  constructor(mcu, u) {
    const { sfrs, ports } = mcu, { n, base } = u;
    Object.assign(this, { mcu, n, pins: u, name: `UART${n}`, tx: [], rx: [], sending: null, receiving: null, stopped: false, last: 0, line: 1, listeners: [] });
    this.mode = sfrs.define(`U${n}MODE`, base, { bits: 0xbbff, written: (v, old) => this.modeWritten(v, old) });
    this.sta = sfrs.define(`U${n}STA`, base + 0x10, { bits: 0x1fffce2, read: (v) => this.status(v), written: (v, old) => this.staWritten(v, old) });
    sfrs.define(`U${n}TXREG`, base + 0x20, { plain: true, bits: 0x1ff, read: () => 0, written: (v) => this.write(v) });
    sfrs.define(`U${n}RXREG`, base + 0x30, { plain: true, bits: 0, read: (v, program) => this.read(program) });
    this.brg = sfrs.define(`U${n}BRG`, base + 0x40, { bits: 0xffff });
    this.nextTx = () => this.txBit();
    this.nextRx = () => this.rxBit();
    ports.onLevel((name) => { if (name === u.rx) this.edge(); else if (name === u.cts) this.shift(); });
    this.reset();
  }

  reset() {
    this.abort();
    Object.assign(this, { tx: [], rx: [], stopped: false, last: 0 });
    this.drive();
  }

  get on() { return (this.mode.value & ON) !== 0; }
  get sends() { return this.on && (this.sta.value & UTXEN) !== 0; }
  get receives() { return this.on && !this.stopped && (this.sta.value & URXEN) !== 0; }
  /** A bit's time in cycles of SYSCLK, and the bauds. */
  get bit() { return this.mcu.clock.pb * (this.mode.value & BRGH ? 4 : 16) * (this.brg.value + 1); }
  get baud() { return this.mcu.clock.hz / this.bit; }
  /** The character's form: its data bits, its parity (0 even, 1 odd, null none), its stop bits. */
  get form() { const p = (this.mode.value >> 1) & 3; return { data: p === 3 ? 9 : 8, parity: p === 1 ? 0 : p === 2 ? 1 : null, stops: 1 + (this.mode.value & 1) }; }

  raise(kind) { this.mcu.interrupts.raise(`U${this.n}${kind}`); }
  /** fn(character, name): one sent, at its frame's end. */
  onTransmit(fn) { this.listeners.push(fn); }

  // ---- the registers
  modeWritten(v, old) {
    for (const [bit, what] of [[IREN, 'IREN, its infrared coder,'], [ABAUD, 'ABAUD, its measure of the bauds,'], [RTSMD, 'RTSMD, RTS\'s simplex mode,']]) {
      if (v & bit) this.mcu.cpu.say('warning', `${this.name}: ${what} is not emulated`, `${this.name}-${bit}`);
    }
    if (!(v & ON)) {
      this.abort();
      this.tx = []; this.rx = [];
      this.sta.value &= ~(OERR | UTXEN | URXEN | UTXBRK);
    } else if (!(old & ON) && this.sends) this.raise('TX');
    this.drive();
    this.shift();
  }
  staWritten(v, old) {
    if (v & ADM_EN) this.mcu.cpu.say('warning', `${this.name}: ADM_EN, its automatic address detection, is not emulated`, `${this.name}-adm`);
    this.sta.value = (v & ~OERR) | (v & old & OERR);          // (a program only clears it: the buffer is emptied)
    if (old & OERR && !(v & OERR)) this.rx = [];
    if (this.on && v & UTXEN && !(old & UTXEN)) this.raise('TX');
    if (!(v & UTXEN) && old & UTXEN) { this.dropTx(); this.tx = []; }
    if (!(v & URXEN) && old & URXEN) this.dropRx();
    this.drive();
    this.shift();
  }
  status(v) {
    const top = this.rx[0];
    return v | (this.tx.length >= DEPTH ? UTXBF : 0) | (!this.sending && !this.tx.length ? TRMT : 0) | (this.receiving ? 0 : RIDLE)
      | (top?.perr ? PERR : 0) | (top?.ferr ? FERR : 0) | (top ? URXDA : 0);
  }
  read(program) {
    const v = this.rx.length ? this.rx[0].v : this.last;
    if (program && this.rx.length) { this.rx.shift(); this.last = v; this.drive(); }
    return v;
  }
  write(v) {
    if (!this.on) return;
    if (this.tx.length >= DEPTH) {
      this.mcu.cpu.say('warning', `${this.name}: U${this.n}TXREG is written with its buffer full (UTXBF): the character is lost`, `${this.name}-full`);
      return;
    }
    this.tx.push(v & (this.form.data === 9 ? 0x1ff : 0xff));
    this.shift();
  }

  // ---- the pins: its own while it is on, by UTXEN, URXEN and UEN
  drive() {
    const { ports } = this.mcu, { rx, tx, cts, rts } = this.pins, uen = this.on ? (this.mode.value & UEN) >> 8 : 0;
    ports.override(tx, this.sends ? this.line ^ (this.sta.value & UTXINV ? 1 : 0) : undefined);
    ports.override(rx, this.on && this.sta.value & URXEN ? null : undefined);
    ports.override(cts, uen === 2 ? null : undefined);
    // (RTS low: room for two characters more)
    ports.override(rts, uen === 1 || uen === 2 ? (!this.stopped && this.rx.length <= DEPTH - 2 ? 0 : 1) : undefined);
  }
  put(level) { this.line = level; this.drive(); if (this.mode.value & LPBACK) this.edge(); }
  /** The receiver's line: its pin, a floating one at rest, or with LPBACK the transmitter's. */
  get rxLine() {
    if (this.mode.value & LPBACK) return this.line;
    return (this.mcu.ports.level(this.pins.rx) ?? (this.mode.value & RXINV ? 0 : 1)) ^ (this.mode.value & RXINV ? 1 : 0);
  }

  // ---- the transmitter
  /** The next character into the shift register, when it is free and CTS, where it is used, low. */
  shift() {
    if (this.sending || !this.sends || this.stopped || !this.tx.length) return;
    if ((this.mode.value & UEN) === 0x200 && this.mcu.ports.level(this.pins.cts) !== 0) return;
    const v = this.tx.shift(), { data, parity, stops } = this.form, bits = [0], brk = !!(this.sta.value & UTXBRK), select = (this.sta.value >> 14) & 3;
    if (brk) bits.push(...Array(12).fill(0));
    else {
      for (let i = 0; i < data; i++) bits.push((v >> i) & 1);
      if (parity !== null) bits.push(bits.reduce((a, b) => a ^ b, parity));
    }
    bits.push(...Array(brk ? 1 : stops).fill(1));
    this.sending = { v, bits, i: 0, t0: this.mcu.cpu.now, bit: this.bit, brk };
    if (select === 0 || (select === 2 && !this.tx.length)) this.raise('TX');
    this.txBit();
  }
  txBit() {
    const s = this.sending;
    if (s.i < s.bits.length) {
      this.put(s.bits[s.i++]);
      this.mcu.cpu.addClockEvent(this.nextTx, s.t0 + s.i * s.bit - this.mcu.cpu.now);
      return;
    }
    this.sending = null;
    if (s.brk) this.sta.value &= ~UTXBRK;
    else for (const fn of this.listeners) fn(s.v, this.name);
    if (this.tx.length) this.shift();
    else if (((this.sta.value >> 14) & 3) === 1) this.raise('TX');
  }
  dropTx() { this.mcu.cpu.clearClockEvent(this.nextTx); this.sending = null; this.line = 1; }

  // ---- the receiver
  /** Its line changed: at rest, a fall is a start; with WAKE, a fall is a request and the rise after it ends WAKE. */
  edge() {
    const level = this.rxLine, old = this.seen;
    this.seen = level;
    if (level === old) return;
    if (this.on && this.mode.value & WAKE) {
      if (!level) { this.raise('RX'); this.waking = true; } else if (this.waking) { this.waking = false; this.mode.value &= ~WAKE; }
      return;
    }
    if (level || this.receiving || !this.receives) return;
    this.receiving = { v: 0, i: 0, ones: 0, t0: this.mcu.cpu.now, bit: this.bit, form: this.form, perr: false };
    this.mcu.cpu.addClockEvent(this.nextRx, this.bit / 2);
  }
  rxBit() {
    const r = this.receiving, level = this.rxLine, { data, parity } = r.form, k = r.i++;
    if (k === 0 && level) { this.receiving = null; return; }       // (a glitch)
    if (k > 0 && k <= data) { r.v |= level << (k - 1); r.ones += level; }
    if (parity !== null && k === data + 1) r.perr = ((r.ones + level) & 1) !== parity;
    if (k < data + 1 + (parity === null ? 0 : 1)) { this.mcu.cpu.addClockEvent(this.nextRx, r.t0 + (r.i + 0.5) * r.bit - this.mcu.cpu.now); return; }
    this.receiving = null;
    this.accept(r.v, r.perr, !level);
  }
  dropRx() { this.mcu.cpu.clearClockEvent(this.nextRx); this.receiving = null; }

  /** A character from outside with no pin: whether it was taken. */
  receive(v) { return this.receives && this.accept(v & 0x1ff, false, false); }
  accept(v, perr, ferr) {
    if (this.sta.value & OERR) return false;
    if (this.sta.value & ADDEN && this.form.data === 9 && !(v & 0x100)) return false;   // (not an address)
    if (this.rx.length >= DEPTH) { this.sta.value |= OERR; this.raise('E'); return false; }
    this.rx.push({ v, perr, ferr });
    const select = (this.sta.value >> 6) & 3;
    if (select < 2 || this.rx.length === select + 1) this.raise('RX');
    if (perr || ferr) this.raise('E');
    this.drive();
    return true;
  }

  abort() { this.dropTx(); this.dropRx(); this.waking = false; this.seen = this.rxLine; }
  power(mode) {
    const stopped = mode === 'sleep' || (mode === 'idle' && (this.mode.value & SIDL) !== 0);
    if (stopped === this.stopped) return;
    this.stopped = stopped;
    if (stopped) this.abort();
    this.drive();
    this.shift();
  }
}

/** The chip's UARTs. */
export const createUarts = (mcu) => UARTS.map((u) => new Uart(mcu, u));
