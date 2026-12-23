// Silinx - an AVR node's USART (#4698; the node: core/bench-sim-avr.js): a USART of the chip's (avr8js's AVRUSART) made
// pins. A byte the program writes to its UDR becomes its TX pin's waveform (its start, data, parity and stop bits at its
// baud, from its UBRR; the pin idle high while the transmitter is on), and its RX pin's waveform is sampled at the
// USART's own settings back into a byte (a wrong baud gives garbage, as on a real board).
//
// Isomorphic ES module, no DOM.
import { uartFrameBits, lineLevelAt } from './bench-decode.js';

const UPE = 0x04, RXC = 0x80;   // (UCSRnA's USART Parity Error, its Receive Complete)

export class AvrUsart {
  /** node: the AvrNode; lib: avr8js's names; config: the USART's configuration; hz: the CPU's clock; cyclePs: a cycle's
   *  time (ps); pins: its board's { txd, rxd }. */
  constructor(node, { AVRUSART }, config, hz, cyclePs, { txd, rxd }) {
    Object.assign(this, { node, config, cyclePs, txd, rxd });
    this.usart = new AVRUSART(node.cpu, config, hz);
    this.idle = 1;          // the TX pin's level before the waveform to come
    this.end = 0;           // its last frame's end
    this.bits = [];         // the waveform to come: [{ t, value }]
    this.busy = false;      // a frame being received
    this.usart.onByteTransmit = (byte) => this.transmit(byte);
    this.usart.onConfigurationChange = () => node.pinChanged(txd);
  }

  /** Whether it drives its TX pin now: its transmitter on. */
  drives(pin) { return pin === this.txd && this.usart.txEnable; }
  /** Its TX pin's level at t, from the waveform sent (its bits up to t), idle high. */
  level(t) { return lineLevelAt(this.bits, t, this.idle); }

  // its frame now (its UCSRnC: data bits, parity, stop bits), as parseFrame reads one
  frame() { const u = this.usart; return { bits: u.bitsPerChar, parity: u.parityEnabled ? (u.parityOdd ? 'O' : 'E') : 'N', stop: u.stopBits }; }

  // a byte written to its UDR: its frame on the TX pin from now (after the one being sent), at the USART's settings
  transmit(byte) {
    const u = this.usart, bit = (u.UBRR + 1) * u.multiplier * this.cyclePs;
    let t = Math.max(this.node.time, this.end);
    for (const v of uartFrameBits(byte, this.frame())) { this.bits.push({ t, value: v }); t += bit; }
    this.end = t;
  }

  /** The TX pin's bits up to t, in time order (the node's output changes while the transmitter is on). */
  take(t) {
    const out = [];
    while (this.bits.length && this.bits[0].t <= t) {
      const b = this.bits.shift();
      this.idle = b.value;
      out.push({ pin: this.txd, t: b.t, value: b.value });
    }
    return out;
  }

  /** Its RX pin fell (the node's setPin): a start bit now, unless a frame is being received or the receiver is off. The
   *  frame sampled at the middle of each bit, the byte to the USART at its stop bit's middle; its parity checked (#6263:
   *  UPEn set with a byte of the wrong parity, cleared with one of the right, said). */
  receive() {
    if (this.busy || !this.usart.rxEnable) return;
    const { node, usart: u, config, rxd } = this, { cpu } = node;
    const bitCycles = (u.UBRR + 1) * u.multiplier, n = u.bitsPerChar + (u.parityEnabled ? 1 : 0);
    const start = node.now / this.cyclePs;
    const rxBit = () => (node.inVals.get(rxd) ?? 1);
    this.busy = true;
    let byte = 0, ones = 0, par = 0;
    const at = (k, fn) => cpu.addClockEvent(fn, Math.max(1, Math.round(start + (k + 0.5) * bitCycles - cpu.cycles)));
    at(0, () => { if (rxBit()) this.busy = false; });   // (a glitch, not a start bit)
    for (let i = 0; i < n; i++) at(i + 1, () => { if (!this.busy) return; const b = rxBit(); if (i < u.bitsPerChar) { byte |= b << i; ones += b; } else par = b; });
    at(n + 1, () => {
      if (!this.busy) return;
      this.busy = false;
      if (!rxBit()) node.log.push({ kind: 'warning', time: node.time, text: `${rxd} (RX): a framing error (no stop bit) at ${u.baudRate} baud` });
      else if (u.rxEnable) {
        const A = config.UCSRA;
        if (cpu.data[A] & RXC) node.log.push({ kind: 'warning', time: node.time, text: `${rxd} (RX): a byte lost (the one before it not read)` });
        u.writeByte(byte, true);
        const bad = u.parityEnabled && ((ones + par) & 1) !== (u.parityOdd ? 1 : 0);
        cpu.data[A] = bad ? cpu.data[A] | UPE : cpu.data[A] & ~UPE;
        if (bad) node.log.push({ kind: 'warning', time: node.time, text: `${rxd} (RX): a parity error (${u.parityOdd ? 'odd' : 'even'} parity) at ${u.baudRate} baud: 0x${byte.toString(16).toUpperCase().padStart(2, '0')} received` });
      }
    });
  }
}
