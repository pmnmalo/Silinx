// silinx-cortexm - the STM32's I²C in master mode (#9039, phase 2; RM0008 26.3, RM0368 18.3): CR1 (PE, START, STOP,
// ACK, POS, SWRST), CR2 (FREQ, ITERREN, ITEVTEN, ITBUFEN), DR, SR1 (SB, ADDR, BTF, RXNE, TXE, ARLO, AF, BERR), SR2
// (MSL, BUSY, TRA), CCR (its period, F/S, DUTY), TRISE. Its SCL and SDA are open drain: it pulls a line low or releases
// it, and reads it back (a peripheral's ACK, its data, its clock stretching: SCL held low after the master released it
// delays the high phase). SCL's low and high phases from CCR at PCLK1: standard mode CCR each; fast mode 2·CCR and CCR,
// or (DUTY) 16·CCR and 9·CCR. The master's sequence as the reference manual gives it:
//   - START (from an idle bus, or a repeated one after a byte): SB, MSL and BUSY; SCL held low until DR is written;
//   - the address written to DR: its 8 bits and the ACK's clock; ADDR (TRA its R/W bit's 0) when acknowledged, else AF;
//     SCL held low until ADDR is cleared (SR1 read, then SR2);
//   - a transmitter: a byte written to DR moves to the shifter at once (TXE again), its 8 bits and the ACK's clock; a
//     NACK sets AF; the next byte follows if DR holds one, else BTF and SCL held low until DR is written;
//   - a receiver: bytes clocked in from ADDR's clearing on, each acknowledged by CR1's ACK as it is at the ninth clock
//     (with POS, as it is when the byte begins), RXNE; one ends while DR is unread: BTF, SCL held low until DR is read;
//   - STOP: after the byte under way, or at once while SCL is held; the bus idle, MSL and BUSY cleared;
//   - a 1 it sends read back as 0 while SCL is high: arbitration lost (ARLO), the lines released, MSL cleared.
// The interrupts: the event's (ITEVTEN: SB, ADDR, BTF; ITBUFEN too: TXE, RXNE) and the error's (ITERREN: ARLO, AF).
//
// Not modelled: the slave mode (its own address, OAR1's, is never answered); said once: 10-bit addresses, SMBus, PEC,
// DMA.
import { Peripheral } from './stm32-periph.js';

const SB = 1, ADDR = 2, BTF = 4, RXNE = 0x40, TXE = 0x80, ARLO = 0x200, AF = 0x400;
const MSL = 1, BUSY = 2, TRA = 4;
const PE = 1, SMBUS = 2, ENPEC = 0x20, START = 0x100, STOP = 0x200, ACK = 0x400, POS = 0x800, SWRST = 0x8000;
const ITERREN = 0x100, ITEVTEN = 0x200, ITBUFEN = 0x400, DMAEN = 0x800;
const FS = 0x8000, DUTY = 0x4000;

export class I2c extends Peripheral {
  constructor(soc, spec) {
    super(soc, spec);
    this.irqEr = spec.irq + 1;   // (its error interrupt the event's next: I2C1_EV 31, I2C1_ER 32)
    soc.onLevel((pin) => { if (this.waitHigh && this.soc.functionPins(this.name, 'SCL').includes(pin)) this.soc.cpu.due = 0; });
    this.reset();
  }

  reset() {
    this.cr1 = 0; this.cr2 = 0; this.oar1 = 0; this.oar2 = 0; this.ccr = 0; this.trise = 2; this.fltr = 0;
    this.sr1 = 0; this.sr2 = 0;
    this.dr = null;          // DR: the byte to send, or the byte received (null: empty)
    this.held = null;        // a byte received while DR was full (BTF)
    this.ops = [];           // the sequencer's steps: ['scl' | 'sda', 0 | null], ['wait', cycles], ['high'], [fn]
    this.wait = 0;           // HCLK cycles left of a 'wait'
    this.waitHigh = false;   // SCL released, waiting for it to be high (a peripheral's stretching)
    this.scl = null; this.sda = null;
    this.sr1Read = 0;        // SR1's bits seen by its last read (ADDR's clearing: SR1, then SR2)
    this.update();
  }

  get on() { return (this.cr1 & PE) !== 0; }

  /** What it drives: its lines pulled low, or released (null). */
  output(signal) {
    if (!this.on) return null;
    return signal === 'SCL' ? this.scl : signal === 'SDA' ? this.sda : null;
  }

  line(signal) { return this.soc.functionLevel(this.name, signal) === 0 ? 0 : 1; }

  /** SCL's low and high phases in HCLK cycles (CCR's, at PCLK1). */
  phases() {
    const c = this.soc.rcc.clocks, k = c.hclk / c.pclk1, n = Math.max(this.ccr & 0xfff, 1);
    if (!(this.ccr & FS)) return [n * k, n * k];
    return (this.ccr & DUTY) ? [16 * n * k, 9 * n * k] : [2 * n * k, n * k];
  }

  // the sequencer: its steps from now (its lines changed, its waits, its callbacks)
  run(...steps) {
    this.ops.push(...steps);
    this.soc.cpu.due = 0;
    this.advance(0);
  }

  // the steps that take no time, at `t` (ps), until a wait or the end
  advance(t) {
    while (this.ops.length && !this.wait && !this.waitHigh) {
      const op = this.ops.shift();
      if (op[0] === 'scl' || op[0] === 'sda') {
        if (this[op[0]] !== op[1]) { this[op[0]] = op[1]; this.soc.outputsChanged(t || null); }
      } else if (op[0] === 'wait') this.wait = op[1];
      else if (op[0] === 'high') this.waitHigh = this.line('SCL') === 0;
      else op[0]();
    }
  }

  tick(cycles, t0) {
    let done = 0;
    const ps = this.soc.psPerCycle;
    while ((this.wait || this.waitHigh || this.ops.length) && done < cycles) {
      if (this.waitHigh) {
        if (this.line('SCL') === 0) break;
        this.waitHigh = false;
      }
      if (this.wait) {
        const step = Math.min(this.wait, cycles - done);
        done += step;
        this.wait -= step;
        if (this.wait > 1e-9) break;
        this.wait = 0;
      }
      this.advance(t0 + done * ps);
    }
  }

  next() {
    if (this.waitHigh) return this.line('SCL') === 0 ? Infinity : 1;
    if (this.wait) return Math.max(1, Math.ceil(this.wait));
    return this.ops.length ? 1 : Infinity;
  }

  // the conditions and the bytes as the sequencer's steps (each from SCL low but START's)

  start() {
    const [lo, hi] = this.phases();
    // (a repeated one: SDA released in the middle of SCL's low phase, then SCL; from an idle bus, SDA falls at once)
    const from = (this.sr2 & MSL) ? [['wait', lo / 2], ['sda', null], ['wait', lo / 2], ['scl', null], ['high'], ['wait', hi]] : [];
    this.cr1 &= ~START;
    this.sr1 &= ~(BTF | TXE);
    this.sr2 = (this.sr2 | MSL | BUSY) & ~TRA;
    this.run(...from, ['sda', 0], ['wait', hi], ['scl', 0], [() => { this.sr1 |= SB; this.update(); }]);
  }

  stop() {
    const [lo, hi] = this.phases();
    this.run(['sda', 0], ['wait', lo], ['scl', null], ['high'], ['wait', hi], ['sda', null], [() => {
      this.cr1 &= ~STOP;
      this.sr2 &= ~(MSL | BUSY | TRA);
      this.sr1 &= ~(TXE | BTF);
      this.update();
      // (a START asked for meanwhile: from the idle bus)
      if (this.cr1 & START) this.start();
    }]);
  }

  // a byte's 8 bits sent, then the ACK's clock: done(acknowledged); a 1 read back as 0, arbitration lost
  send(byte, done) {
    const [lo, hi] = this.phases(), steps = [];
    for (let i = 7; i >= 0; i--) {
      const b = (byte >> i) & 1;
      steps.push(['wait', lo / 2], ['sda', b ? null : 0], ['wait', lo / 2], ['scl', null], ['high'], ['wait', hi / 2],
        [() => { if (b && this.line('SDA') === 0) this.lost(); }], ['wait', hi / 2], ['scl', 0]);
    }
    let ack = false;
    steps.push(['wait', lo / 2], ['sda', null], ['wait', lo / 2], ['scl', null], ['high'], ['wait', hi / 2],
      [() => { ack = this.line('SDA') === 0; }], ['wait', hi / 2], ['scl', 0], [() => done(ack)]);
    this.run(...steps);
  }

  // a byte's 8 bits read, then its ACK (CR1's ACK at the ninth clock; with POS, as it was when the byte began)
  receive(done) {
    const [lo, hi] = this.phases(), steps = [], early = (this.cr1 & ACK) !== 0;
    let byte = 0;
    steps.push(['sda', null]);
    for (let i = 7; i >= 0; i--) {
      steps.push(['wait', lo], ['scl', null], ['high'], ['wait', hi / 2], [() => { byte |= this.line('SDA') << i; }], ['wait', hi / 2], ['scl', 0]);
    }
    let ack;
    steps.push([() => { ack = (this.cr1 & POS) ? early : (this.cr1 & ACK) !== 0; this.ops.unshift(['wait', lo / 2], ['sda', ack ? 0 : null]); }],
      ['wait', lo / 2], ['scl', null], ['high'], ['wait', hi], ['scl', 0], ['wait', lo / 2], ['sda', null], [() => done(byte)]);
    this.run(...steps);
  }

  lost() {
    this.ops = []; this.wait = 0; this.waitHigh = false;
    this.scl = null; this.sda = null;
    this.soc.outputsChanged();
    this.sr1 |= ARLO;
    this.sr2 &= ~(MSL | TRA);
    this.soc.say(`${this.name}: arbitration lost (ARLO): a 1 it sent read back as 0, another master's`, `arlo-${this.name}`);
    this.update();
  }

  // the master's sequence

  /** The address written: sent, then ADDR (acknowledged) or AF. */
  address(byte) {
    if (byte >> 3 === 0x1e) this.soc.say(`${this.name}: a 10-bit address's header (0x${byte.toString(16)}) is sent as a 7-bit address: 10-bit addresses are not modelled`, `ten-${this.name}`);
    this.send(byte, (ack) => {
      if (!(this.sr2 & MSL)) return;
      if (!ack) { this.sr1 |= AF; this.then(); this.update(); return; }
      this.sr1 |= ADDR;
      if (!(byte & 1)) this.sr2 |= TRA; else this.sr2 &= ~TRA;
      this.update();
    });
  }

  // ADDR cleared: a transmitter's DR empty, a receiver's first byte begun
  addressed() {
    if (this.sr2 & TRA) { this.sr1 |= TXE; this.update(); this.transmit(); } else this.then();
  }

  // a transmitter's next byte, if DR holds one and the shifter is free
  transmit() {
    if (this.busy() || !(this.sr2 & TRA) || this.dr === null) return;
    const b = this.dr;
    this.dr = null;
    this.sr1 |= TXE;
    this.sr1 &= ~BTF;
    this.update();
    this.send(b, (ack) => {
      if (!(this.sr2 & MSL)) return;
      if (!ack) { this.sr1 |= AF; this.update(); }
      this.then();
    });
  }

  // after a byte (or ADDR's clearing): STOP or a repeated START asked for, else the next byte (a transmitter's from DR,
  // BTF with none; a receiver's next, BTF while DR is full)
  then() {
    if (!(this.sr2 & MSL)) return;
    if (this.cr1 & STOP) { this.stop(); return; }
    if (this.cr1 & START) { this.start(); return; }
    if (this.sr1 & AF) return;
    if (this.sr2 & TRA) {
      if (this.dr !== null) this.transmit();
      else { this.sr1 |= BTF; this.update(); }
      return;
    }
    if (this.held !== null) return;
    this.receive((byte) => {
      if (!(this.sr2 & MSL)) return;
      if (this.dr === null) { this.dr = byte; this.sr1 |= RXNE; this.update(); this.then(); } else { this.held = byte; this.sr1 |= BTF; this.update(); }
    });
  }

  busy() { return this.ops.length > 0 || this.wait > 0 || this.waitHigh; }

  // SCL held low by the master (between bytes, at SB, ADDR, BTF, AF): STOP or START at once
  holding() { return (this.sr2 & MSL) && !this.busy(); }

  update() {
    const s = this.sr1, c = this.cr2;
    this.interrupt((c & ITEVTEN) && ((s & (SB | ADDR | BTF)) || ((c & ITBUFEN) && (s & (TXE | RXNE)))));
    this.interrupt((c & ITERREN) && (s & (ARLO | AF)), this.irqEr);
  }

  read(off, peek) {
    switch (off) {
      case 0x00: return this.cr1;
      case 0x04: return this.cr2;
      case 0x08: return this.oar1;
      case 0x0c: return this.oar2;
      case 0x10: {
        const v = this.dr ?? 0;
        if (!peek && !(this.sr2 & TRA)) {
          this.dr = null;
          this.sr1 &= ~RXNE;
          if (this.held !== null) { this.dr = this.held; this.held = null; this.sr1 = (this.sr1 | RXNE) & ~BTF; if (!this.busy()) this.then(); }
          this.update();
        }
        return v;
      }
      case 0x14:
        if (!peek) this.sr1Read = this.sr1;
        return this.sr1 | (this.dr === null && (this.sr2 & TRA) && (this.sr2 & MSL) ? TXE : 0);
      case 0x18:
        if (!peek && (this.sr1Read & ADDR) && (this.sr1 & ADDR)) { this.sr1 &= ~ADDR; this.sr1Read = 0; this.update(); this.addressed(); }
        return this.sr2;
      case 0x1c: return this.ccr;
      case 0x20: return this.trise;
      case 0x24: return this.soc.family === 'f4' ? this.fltr : 0;
      default: return 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x00: {
        if (value & SWRST) { this.reset(); this.cr1 = SWRST; this.soc.outputsChanged(); break; }
        const was = this.cr1;
        this.cr1 = value & 0xbffb;
        if (!this.on) {
          if (was & PE) { this.reset(); this.soc.outputsChanged(); }
          break;
        }
        if (!(was & PE)) this.soc.outputsChanged();
        if (value & (SMBUS | ENPEC)) this.soc.say(`${this.name}: SMBus and PEC (CR1's SMBUS, ENPEC) are not modelled`, `smbus-${this.name}`);
        if ((value & START) && (!(this.sr2 & MSL) || this.holding())) {
          if (!(this.sr2 & MSL) && (this.line('SCL') === 0 || this.line('SDA') === 0)) this.soc.say(`${this.name}: START asked for while the bus is busy (SCL or SDA low): it waits`, `busy-${this.name}`);
          else this.start();
        } else if ((value & STOP) && this.holding() && !(this.sr1 & SB)) this.stop();
        break;
      }
      case 0x04:
        this.cr2 = value & 0x1f3f;
        if (value & DMAEN) this.soc.say(`${this.name}: its DMA requests (CR2's DMAEN) are not modelled`, `dma-${this.name}`);
        break;
      case 0x08:
        this.oar1 = value & 0x83ff;
        break;
      case 0x0c: this.oar2 = value & 0xff; break;
      case 0x10:
        if (!this.on) break;
        this.dr = value & 0xff;
        if (this.sr1 & SB) { this.sr1 &= ~SB; this.update(); const b = this.dr; this.dr = null; this.address(b); break; }
        this.sr1 &= ~(TXE | BTF);
        this.transmit();
        break;
      case 0x14: this.sr1 &= value | ~(ARLO | AF | 0x100 | 0x800); this.update(); break;   // (the errors cleared by writing 0)
      case 0x1c: this.ccr = value & 0xcfff; break;
      case 0x20: this.trise = value & 0x3f; break;
      case 0x24: this.fltr = value & 0x1f; break;
      default: break;
    }
    this.update();
  }
}
