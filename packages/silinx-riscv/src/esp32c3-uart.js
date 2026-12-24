// silinx-riscv - the ESP32-C3's UARTs (#9232, phase 2; the Technical Reference Manual, chapter 26): the two FIFOs (128
// bytes each, more by UART_MEM_CONF), the baud rate from the core clock's divider and UART_CLKDIV with its sixteenths,
// 5 to 8 data bits, parity, 1, 1.5 or 2 stop bits, the inversions, the loopback, and the interrupts of the FIFOs, of the
// transmission's end, of the receiver's errors, its break and its time-out. A frame is sent as its bits on TX, and told
// (onTransmit: byte, time) at its end, a terminal's; one is received from its bits on RX, each sampled at its middle, or
// from a terminal (receive: a frame's time later).
//
// Approximated: a register's new value is used at once (UART_REG_UPDATE reads 0), a bit's length is the average of the
// fractional divider's. RXFIFO_FULL comes with more bytes than its threshold, as the manual words it. Not modelled, said
// once: the hardware and software flow control, RS485, IrDA, the break sent, the baud rate's detection, AT_CMD, the DMA.
import { Peripheral } from './esp32c3-periph.js';

const FIFO = 0x00, INT_RAW = 0x04, INT_ST = 0x08, INT_ENA = 0x0c, INT_CLR = 0x10, CLKDIV = 0x14, STATUS = 0x1c, CONF0 = 0x20, CONF1 = 0x24,
  FLOW_CONF = 0x34, RS485_CONF = 0x4c, MEM_CONF = 0x60, FSM_STATUS = 0x6c, CLK_CONF = 0x78, ID = 0x80;
const RXFIFO_FULL = 1, TXFIFO_EMPTY = 2, PARITY_ERR = 4, FRM_ERR = 8, RXFIFO_OVF = 16, BRK_DET = 1 << 7, RXFIFO_TOUT = 1 << 8, TX_DONE = 1 << 14;
const RESET = { [CLKDIV]: 694, [CONF0]: 0x1000001c, [CONF1]: 0xc060, [MEM_CONF]: 0xa0012, [CLK_CONF]: 0x03701000, [ID]: 0x40000500 };
const NOT_MODELLED = [[CONF0, 1 << 8, 'the break sent'], [CONF0, 1 << 15, 'the hardware flow control'], [CONF0, 1 << 16, 'IrDA'], [CONF0, 1 << 27, 'the baud rate\'s detection'],
  [CONF1, 1 << 20, 'the hardware flow control'], [FLOW_CONF, 1, 'the software flow control'], [RS485_CONF, 1, 'RS485']];

export class Uart extends Peripheral {
  /** source: its interrupt in the matrix; rx: { signal, pin } its input signal and the pin the IO MUX gives it. */
  constructor(chip, name, base, source, rx) {
    super(chip, name, base, 0x1000);
    this.interrupt = source;
    this.rxd = rx;
    this.listeners = [];
    this.reset();
  }

  reset() {
    super.reset();
    for (const [off, v] of Object.entries(RESET)) this.r.set(Number(off), v);
    this.raw = 0;
    this.tx = []; this.rx = [];
    this.sending = null;     // { byte, levels: [[level, bits]…], i, at (ps, its bit's end) }
    this.receiving = null;   // { start (ps), bit (ps), k, data, sum, at (ps, its next sample) }
    this.typed = [];         // a terminal's bytes: { byte, at (ps) }
    this.quiet = Infinity;   // the time (ps) of the receiver's time-out
    this.line = 1;           // TX before its inversion
    this.rxLine = 1;
    this.update();
  }

  onTransmit(fn) { this.listeners.push(fn); }

  /** A bit's time (ps), or 0 with no clock. */
  bit() {
    const c = this.kept(CLK_CONF), d = this.kept(CLKDIV), clocks = this.chip.system.clocks;
    const hz = [0, clocks.apb, clocks.rcFast, clocks.xtal][(c >>> 20) & 3];
    const a = (c >>> 6) & 63, b = c & 63, divider = ((c >>> 12) & 255) + 1 + (a ? b / a : 0);
    const div = (d & 0xfff) + ((d >>> 20) & 15) / 16;
    return hz && div && c & (1 << 22) ? 1e12 * divider * div / hz : 0;
  }

  /** A frame's format now: { bits, parity (null, 0 even, 1 odd), stop }. */
  format() {
    const c = this.kept(CONF0);
    return { bits: 5 + ((c >>> 2) & 3), parity: c & 2 ? c & 1 : null, stop: [1, 1, 1.5, 2][(c >>> 4) & 3] };
  }

  get txSize() { return 128 * Math.max(1, (this.kept(MEM_CONF) >>> 4) & 7); }
  get rxSize() { return 128 * Math.max(1, (this.kept(MEM_CONF) >>> 1) & 7); }

  /** The TX signal. */
  output() { return this.line ^ ((this.kept(CONF0) >>> 22) & 1); }

  // the transmitter

  /** The next byte's frame begun at the time `t`, when none is being sent. */
  begin(t) {
    if (this.sending || !this.tx.length) return;
    const bit = this.bit();
    if (!bit) { this.chip.say(`${this.name}: a byte to send with no clock (UART_CLK_CONF, UART_CLKDIV): it waits`, `clock-${this.name}`); return; }
    const byte = this.tx.shift(), f = this.format(), levels = [[0, 1]];
    let ones = 0;
    for (let i = 0; i < f.bits; i++) { const b = (byte >>> i) & 1; ones += b; levels.push([b, 1]); }
    if (f.parity !== null) levels.push([(ones + f.parity) & 1, 1]);
    levels.push([1, f.stop]);
    this.sending = { byte: byte & ((1 << f.bits) - 1), levels, i: 0, bit, at: t + bit };
    this.setLine(0);
  }

  setLine(v) {
    if (this.line === v) return;
    this.line = v;
    this.chip.outputsChanged();
  }

  /** The bit being sent ended. */
  sent() {
    const s = this.sending, t = s.at;
    if (++s.i < s.levels.length) {
      s.at = t + s.levels[s.i][1] * s.bit;
      this.setLine(s.levels[s.i][0]);
      return;
    }
    this.sending = null;
    for (const fn of this.listeners) fn(s.byte, t);
    if (this.tx.length) this.begin(t); else this.raw |= TX_DONE;
    this.update();
  }

  // the receiver

  /** The RX signal looked at again: a falling edge begins a frame. */
  inputChanged() {
    const loop = this.kept(CONF0) & (1 << 14);
    const v = loop ? this.output() : this.chip.gpio.inputSignal(this.rxd.signal, this.rxd.pin);
    const line = v ^ ((this.kept(CONF0) >>> 19) & 1), was = this.rxLine;
    this.rxLine = line;
    if (line || !was || this.receiving) return;
    const bit = this.bit();
    if (bit) this.receiving = { start: this.chip.now, bit, k: 0, data: 0, sum: 0, at: this.chip.now + bit / 2 };
  }

  sample() {
    const r = this.receiving, f = this.format(), v = this.rxLine, last = f.bits + (f.parity === null ? 0 : 1);
    if (r.k === 0 && v) { this.receiving = null; return; }   // (a glitch, no start bit)
    if (r.k > 0 && r.k <= last) { r.sum += v; if (r.k <= f.bits) r.data |= v << (r.k - 1); }
    if (r.k <= last) { r.k++; r.at = r.start + (r.k + 0.5) * r.bit; return; }
    this.receiving = null;
    if (f.parity !== null && (r.sum & 1) !== f.parity) this.raw |= PARITY_ERR;
    if (!v) this.raw |= r.sum ? FRM_ERR : FRM_ERR | BRK_DET;
    this.received(r.data);
  }

  received(byte) {
    if (this.rx.length >= this.rxSize) this.raw |= RXFIFO_OVF;
    else this.rx.push(byte);
    this.quiet = this.kept(CONF1) & (1 << 21) ? this.chip.now + ((this.kept(MEM_CONF) >>> 16) & 0x3ff) * this.bit() : Infinity;
    this.update();
  }

  /** A byte from a terminal: received a frame's time from now, after those before it. */
  receive(byte) {
    const f = this.format(), frame = (1 + f.bits + (f.parity === null ? 0 : 1) + f.stop) * this.bit();
    this.typed.push({ byte: byte & ((1 << f.bits) - 1), at: Math.max(this.chip.now, this.typed.at(-1)?.at ?? 0) + frame });
  }

  // its time and its interrupt

  next() { return Math.min(this.sending?.at ?? Infinity, this.receiving?.at ?? Infinity, this.typed[0]?.at ?? Infinity, this.quiet); }

  fire() {
    const now = this.chip.now;
    if (this.sending && this.sending.at <= now) this.sent();
    else if (this.receiving && this.receiving.at <= now) this.sample();
    else if (this.typed.length && this.typed[0].at <= now) this.received(this.typed.shift().byte);
    else if (this.quiet <= now) {
      this.quiet = Infinity;
      if (this.rx.length) { this.raw |= RXFIFO_TOUT; this.update(); }
    }
  }

  /** The FIFOs' interrupts by their thresholds, then the interrupt's line. */
  update() {
    const c = this.kept(CONF1);
    if (this.tx.length < ((c >>> 9) & 0x1ff)) this.raw |= TXFIFO_EMPTY;
    if (this.rx.length > (c & 0x1ff)) this.raw |= RXFIFO_FULL;
    this.chip.intmtx.set(this.interrupt, this.raw & this.kept(INT_ENA));
  }

  read(off) {
    switch (off) {
      case FIFO: { const v = this.rx.shift() ?? 0; this.update(); return v; }
      case INT_RAW: return this.raw;
      case INT_ST: return this.raw & this.kept(INT_ENA);
      case INT_CLR: return 0;
      case STATUS: return (this.output() << 31) | (3 << 29) | (this.tx.length << 16) | (this.rxLine << 15) | (3 << 13) | this.rx.length;
      // (the manual gives no codes of the two states: 0 idle, 1 a frame)
      case FSM_STATUS: return (this.sending ? 1 << 4 : 0) | (this.receiving ? 1 : 0);
      case ID: return super.read(ID);
      default: return super.read(off);
    }
  }

  steady(off) { return off === INT_RAW || off === INT_ST || off === STATUS || off === FSM_STATUS || off === ID; }

  write(off, value) {
    switch (off) {
      case FIFO:
        if (this.tx.length >= this.txSize) this.chip.say(`${this.name}: a byte written with its TX FIFO full: it is lost`, `full-${this.name}`);
        else this.tx.push(value & 0xff);
        this.begin(this.chip.now);
        break;
      case INT_RAW: this.raw &= ~value; break;
      case INT_CLR: this.raw &= ~value; break;
      case INT_ST: case STATUS: case FSM_STATUS: return;
      case ID:
        // (UART_UPDATE_CTRL, set after a reset, must be cleared before UART_REG_UPDATE: section 26.5.1)
        if (value & (1 << 31) && this.kept(ID) & (1 << 30)) this.chip.say(`${this.name}: UART_REG_UPDATE set with UART_UPDATE_CTRL not cleared before: the chip may not take the new settings`, `update-${this.name}`);
        super.write(ID, value & 0x7fffffff);
        return;
      default:
        super.write(off, value);
        for (const [o, bit, what] of NOT_MODELLED) if (o === off && value & bit) this.chip.say(`${this.name}: ${what} is not modelled`, `${this.name}-${what}`);
        if (off === CONF0) {
          if (value & (1 << 17)) this.rx = [];
          if (value & (1 << 18)) this.tx = [];
          this.chip.outputsChanged();
        }
        this.begin(this.chip.now);
    }
    this.update();
  }
}
