// silinx-cortexm - the RP2350's I²C controllers, Synopsys's DW_apb_i2c as a master (#9095, phase 2a; the RP2350
// datasheet's 12.2, the Pico SDK's hardware/regs/i2c.h): IC_CON (its speed; TX_EMPTY_CTRL), IC_TAR (a 7-bit address),
// IC_DATA_CMD (a byte to write, or CMD a read; STOP, RESTART), the SCL counts (SS and FS, HCNT and LCNT), IC_ENABLE
// (ENABLE, ABORT, TX_CMD_BLOCK), IC_STATUS, IC_TXFLR, IC_RXFLR, IC_RX_TL, IC_TX_TL, the interrupts (IC_RAW_INTR_STAT,
// IC_INTR_MASK, IC_INTR_STAT, their CLR_ registers), IC_TX_ABRT_SOURCE, IC_ENABLE_STATUS. Each command of the transmit
// FIFO (16 deep) becomes the bus's steps on the pins of its I²C function (open drain: each line pulled low or released to
// the bus's pull-up): a START and the target's address when the controller does not hold the bus, a repeated START and
// the address when a command says RESTART or reads where the last wrote (or the other way), its byte (written, the
// peripheral's ACK read; or read, ACKed unless the command says STOP), a STOP when it says STOP; with no command left and
// no STOP the controller holds the bus, SCL low, until the next one. A step's SCL half period is the mean of its high and
// low counts of clk_sys; SDA is read in the middle of SCL high. An address or a byte no one acknowledged aborts the
// transfer: IC_TX_ABRT_SOURCE (7B_ADDR_NOACK, TXDATA_NOACK, the flushed commands' count), TX_ABRT, the transmit FIFO
// flushed until TX_ABRT is cleared, then a STOP. TX_EMPTY is the transmit FIFO's level at IC_TX_TL or below, and with
// TX_EMPTY_CTRL the last command's byte done; RX_FULL the receive FIFO's (16 deep) above IC_RX_TL; START_DET, STOP_DET,
// ACTIVITY, TX_ABRT, RX_UNDER, RX_OVER and TX_OVER latched. IC_ENABLE cleared while the controller holds the bus keeps it
// held (the Pico SDK disables it to set the next target between a write with no STOP and its read's repeated START).
// Its DMA requests (IC_DMA_CR): TX while the transmit FIFO is not full, RX while the receive FIFO is not empty (the
// DMA's DREQs, rp2350-dma.js).
//
// Not modelled, said once: the slave mode (IC_CON's MASTER_MODE clear or SLAVE_DISABLE clear with a slave's request),
// 10-bit addresses, the general call and START BYTE (IC_TAR's SPECIAL); nor arbitration (one master) or clock
// stretching (the peripheral answers in time).
import { Peripheral } from './rp2350-periph.js';

const DEPTH = 16;
const RX_UNDER = 1, RX_OVER = 2, RX_FULL = 4, TX_OVER = 8, TX_EMPTY = 0x10, TX_ABRT = 0x40, ACTIVITY = 0x100, STOP_DET = 0x200,
  START_DET = 0x400;
const LATCHED = RX_UNDER | RX_OVER | TX_OVER | TX_ABRT | ACTIVITY | STOP_DET | START_DET;
const CMD = 0x100, STOP = 0x200, RESTART = 0x400;
const ADDR_NOACK = 1, TXDATA_NOACK = 8;

/** The I²C (0 or 1) and signal (SDA, SCL) of GPIO n's I²C function (FUNCSEL 3: GP0-1 I2C0, 2-3 I2C1…). */
export const i2cSignal = (n) => ({ i2c: (n >>> 1) & 1, signal: n & 1 ? 'SCL' : 'SDA' });

export class I2c extends Peripheral {
  /** index: 0 or 1 (I2C0 at 0x40090000, IRQ 36; I2C1 at 0x40098000, IRQ 37). */
  constructor(soc, index) {
    super(soc, `I2C${index}`, 0x40090000 + 0x8000 * index, { irq: 36 + index, block: `I2C${index}` });
    this.index = index;
    this.reset();
  }

  reset() {
    this.con = 0x65; this.tar = 0x55; this.sar = 0x55; this.enable = 0; this.rxTl = 0; this.txTl = 0; this.mask = 0x8ff;
    this.ss = [0x28, 0x2f]; this.fs = [0x06, 0x0d]; this.other = new Map();
    this.latched = 0; this.abrt = 0; this.flushed = false;
    this.txq = []; this.rxq = [];
    this.lines = { SCL: null, SDA: null };   // what it drives: 0 pulled low, null released
    this.step = null;       // the step on the bus: { edges: [{ at, … }], k, done (clk_sys cycles), h, got: [], then }
    this.held = null;       // the bus held since a START: { read: the direction of its address }
    this.busy = false;      // a command popped whose byte is not done (TX_EMPTY with TX_EMPTY_CTRL)
    this.stopping = false;  // a STOP to send (a command's, an abort's)
    this.update();
  }

  get on() { return (this.enable & 1) !== 0; }

  /** What it drives on its pins: SDA and SCL pulled low, else nothing (released). */
  output(signal) { return this.lines[signal] === 0 ? 0 : null; }

  // half of SCL's period, in clk_sys cycles: its counts' mean at the speed IC_CON says
  half() {
    const [h, l] = ((this.con >>> 1) & 3) === 1 ? this.ss : this.fs;
    return Math.max(1, (h + l) / 2);
  }

  // a step: its changes ([k half periods, line, level] or [k, 'sample']), its end at `end` half periods, then(got)
  plan(changes, end, then) {
    const h = this.half(), edges = changes.map(([k, line, value]) => ({ at: k * h, line, value }));
    edges.push({ at: end * h, end: true });
    edges.sort((a, b) => a.at - b.at);
    this.step = { edges, k: 0, done: 0, got: [], then };
    this.soc.cpu.due = 0;   // (its next event asked again)
  }

  // a byte's 8 bits and its ninth: SDA set at a quarter of each bit (SCL low), SCL released at its half, sampled at
  // three quarters
  bits(byte, ninth) {
    const c = [];
    for (let i = 0; i < 9; i++) {
      const v = i < 8 ? ((byte >>> (7 - i)) & 1 ? null : 0) : ninth;
      c.push([2 * i + 0.5, 'SDA', v], [2 * i + 1, 'SCL', null], [2 * i + 1.5, 'sample'], [2 * i + 2, 'SCL', 0]);
    }
    return c;
  }

  // what the bus does next, the last step done
  proceed() {
    if (this.step) return;
    if (this.stopping) {
      this.stopping = false;
      this.plan([[0.5, 'SDA', 0], [1, 'SCL', null], [2, 'SDA', null]], 2, () => { this.held = null; this.latched |= STOP_DET; this.proceed(); });
      return;
    }
    const cmd = this.txq[0];
    if (cmd == null || !this.on || (this.enable & 4)) return;
    const read = (cmd & CMD) !== 0;
    if (!this.held || ((cmd & RESTART) && !this.held.restarted) || this.held.read !== read) {
      const again = !!this.held, start = again ? [[0, 'SDA', null], [1, 'SCL', null], [2, 'SDA', 0], [3, 'SCL', 0]] : [[0, 'SCL', null], [0, 'SDA', null], [1, 'SDA', 0], [2, 'SCL', 0]];
      if (this.tar & 0xc00) this.soc.say(`${this.name}: IC_TAR's general call and START BYTE (SPECIAL) are not modelled: its address is sent`, `special-${this.name}`);
      if (this.con & 0x10) this.soc.say(`${this.name}: 10-bit addresses (IC_CON's IC_10BITADDR_MASTER) are not modelled: its low 7 bits are sent`, `10bit-${this.name}`);
      const addr = (((this.tar & 0x7f) << 1) | (read ? 1 : 0));
      const k = again ? 3 : 2, steps = this.bits(addr, null).map(([at, ...rest]) => [at + k, ...rest]);
      this.held = { read, restarted: true };   // (the command's RESTART done: its byte next)
      this.latched |= START_DET | ACTIVITY;
      this.plan([...start, ...steps], k + 18, (got) => {
        if (got.at(-1) === 0) { this.proceed(); return; }
        this.abort(ADDR_NOACK);
      });
      return;
    }
    this.txq.shift();
    this.held.restarted = false;
    this.busy = true;
    const stop = (cmd & STOP) !== 0;
    if (read) {
      this.plan(this.bits(0xff, stop ? null : 0), 18, (got) => {
        const byte = got.slice(0, 8).reduce((b, v) => (b << 1) | v, 0);
        if (this.rxq.length >= DEPTH) this.latched |= RX_OVER; else this.rxq.push(byte);
        this.busy = false;
        if (stop) this.stopping = true;
        this.proceed();
      });
    } else {
      this.plan(this.bits(cmd & 0xff, null), 18, (got) => {
        this.busy = false;
        if (got.at(-1) !== 0) { this.abort(TXDATA_NOACK); return; }
        if (stop) this.stopping = true;
        this.proceed();
      });
    }
  }

  // an address or a byte no one acknowledged: the transfer aborted, its commands flushed, then a STOP
  abort(source) {
    this.abrt = (source | (Math.min(this.txq.length, 0x1ff) << 23)) >>> 0;
    this.txq.length = 0;
    this.flushed = true;
    this.busy = false;
    this.latched |= TX_ABRT;
    this.stopping = true;
    this.proceed();
  }

  /** The bus advanced `cycles` of clk_sys from t0 (ps). */
  tick(cycles, t0) {
    let done = 0;
    const ps = this.soc.psPerCycle;
    while (this.step && done < cycles) {
      const s = this.step, e = s.edges[s.k], step = Math.min(e.at - s.done, cycles - done);
      done += step;
      s.done += step;
      if (e.at - s.done > 1e-9) break;
      s.k++;
      const t = t0 + done * ps;
      if (e.line === 'sample') s.got.push(this.soc.functionLevel('I2C', this.index, 'SDA') === 0 ? 0 : 1);
      else if (e.line && this.lines[e.line] !== e.value) { this.lines[e.line] = e.value; this.soc.outputsChanged(t); }
      if (e.end) {
        this.step = null;
        this.soc.eventTime = t;
        s.then(s.got);
        this.update();
      }
    }
  }

  next() {
    const s = this.step;
    return s ? Math.max(1, Math.ceil(s.edges[s.k].at - s.done)) : Infinity;
  }

  get raw() {
    const empty = this.txq.length <= this.txTl && !((this.con & 0x100) && this.busy);
    return (this.latched | (empty ? TX_EMPTY : 0) | (this.rxq.length > this.rxTl ? RX_FULL : 0)) >>> 0;
  }

  update() { this.interrupt((this.raw & this.mask) !== 0); this.soc.dma?.service(); }

  // a CLR_ register's read: its bits cleared, 1 when one was set
  clear(bits, peek) {
    const was = this.latched & bits;
    if (!peek) {
      this.latched &= ~bits;
      if (bits & TX_ABRT) { this.abrt = 0; this.flushed = false; }
      this.update();
    }
    return was ? 1 : 0;
  }

  read(off, peek) {
    switch (off) {
      case 0x00: return this.con;
      case 0x04: return this.tar;
      case 0x08: return this.sar;
      case 0x10: {
        if (!this.rxq.length) { if (!peek) { this.latched |= RX_UNDER; this.update(); } return 0; }
        if (peek) return this.rxq[0];
        const v = this.rxq.shift();
        this.update();
        return v;
      }
      case 0x14: return this.ss[0];
      case 0x18: return this.ss[1];
      case 0x1c: return this.fs[0];
      case 0x20: return this.fs[1];
      case 0x2c: return this.raw & this.mask;
      case 0x30: return this.mask;
      case 0x34: return this.raw;
      case 0x38: return this.rxTl;
      case 0x3c: return this.txTl;
      case 0x40: return this.clear(LATCHED, peek);
      case 0x44: return this.clear(RX_UNDER, peek);
      case 0x48: return this.clear(RX_OVER, peek);
      case 0x4c: return this.clear(TX_OVER, peek);
      case 0x54: return this.clear(TX_ABRT, peek);
      case 0x5c: return this.clear(ACTIVITY, peek);
      case 0x60: return this.clear(STOP_DET, peek);
      case 0x64: return this.clear(START_DET, peek);
      case 0x6c: return this.enable;
      case 0x70: {
        const active = !!(this.step || this.held || this.txq.length && this.on);
        return (active ? 0x21 : 0) | (this.txq.length < DEPTH ? 2 : 0) | (this.txq.length ? 0 : 4) | (this.rxq.length ? 8 : 0) | (this.rxq.length >= DEPTH ? 0x10 : 0);
      }
      case 0x74: return this.txq.length;
      case 0x78: return this.rxq.length;
      case 0x80: return this.abrt;
      case 0x9c: return this.enable & 1;
      case 0xf8: return 0x3230312a;
      case 0xfc: return 0x44570140;
      default: return this.other.get(off) ?? 0;
    }
  }

  write(off, value) {
    switch (off) {
      case 0x00:
        this.con = value & 0x7ff;
        if (!(this.con & 1) || !(this.con & 0x40)) this.soc.say(`${this.name}: the slave mode (IC_CON's MASTER_MODE, SLAVE_DISABLE) is not modelled: it answers no master`, `slave-${this.name}`);
        break;
      case 0x04: this.tar = value & 0xfff; break;
      case 0x08: this.sar = value & 0x3ff; break;
      case 0x10:
        if (this.flushed) break;   // (the FIFO flushed until TX_ABRT is cleared)
        if (this.txq.length >= DEPTH) { this.latched |= TX_OVER; break; }
        this.txq.push(value & 0x7ff);
        this.proceed();
        break;
      case 0x14: this.ss[0] = value & 0xffff; break;
      case 0x18: this.ss[1] = value & 0xffff; break;
      case 0x1c: this.fs[0] = value & 0xffff; break;
      case 0x20: this.fs[1] = value & 0xffff; break;
      case 0x30: this.mask = value & 0x1fff; break;
      case 0x38: this.rxTl = value & 0xff; break;
      case 0x3c: this.txTl = value & 0xff; break;
      case 0x6c:
        this.enable = value & 7;
        if (this.enable & 2) {   // (ABORT: the commands flushed, a STOP; the bit clears itself)
          this.enable &= ~2;
          if (this.held || this.step) this.abort(0x10000);
        }
        if (!this.on && !this.held && !this.step) { this.txq.length = 0; this.rxq.length = 0; }
        this.proceed();
        break;
      default: this.other.set(off, value >>> 0); break;
    }
    this.update();
  }
}
