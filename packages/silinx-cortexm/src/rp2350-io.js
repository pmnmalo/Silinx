// silinx-cortexm - the RP2350's user GPIOs (#7038, phase 2; the RP2350 datasheet's 9.4-9.11, the Pico SDK's
// hardware/regs/io_bank0.h and pads_bank0.h), on the RP2350A's 30 pins GP0-GP29:
//   - IO_BANK0: each pin's CTRL (FUNCSEL: SIO 5, UART 2 and its auxiliary 0xb on the CTS and RTS pins, SPI 1, I2C 3
//     (open drain: low or released), PWM 4 (#9138), the others not modelled yet; OUTOVER, OEOVER, INOVER, IRQOVER) and
//     STATUS; the GPIO interrupts of core 0 (INTR's level and edge bits, PROC0_INTE, INTF, INTS: IO_IRQ_BANK0, IRQ 21);
//     the other cores' and the dormant wake's registers kept;
//   - PADS_BANK0: each pad's ISO (isolated at reset, as the RP2350 starts: no output, no input until it is cleared),
//     OD, IE (off at reset), the pull-up and pull-down (both: the bus keeper, as no pull), DRIVE, SCHMITT, SLEWFAST
//     (kept); VOLTAGE_SELECT.
// A pin's level is the part's (rp2350.js pins): what it drives (the function's output and enable through the
// overrides and the pad), else from outside, else its pull, else null (floating); its input (to SIO and the
// functions) the level through IE, ISO and INOVER, 0 when floating.
import { Peripheral } from './rp2350-periph.js';
import { spiSignal } from './rp2350-spi.js';
import { i2cSignal } from './rp2350-i2c.js';
import { pwmSignal } from './rp2350-pwm.js';

export const GPIOS = 30;
const SIO = 5, UART = 2, UART_AUX = 0xb, SPI = 1, I2C = 3, PWM = 4, NULL = 0x1f;
const FUNCTION_NAMES = { 0: 'JTAG or HSTX', 1: 'SPI', 2: 'UART', 3: 'I2C', 4: 'PWM', 5: 'SIO', 6: 'PIO0', 7: 'PIO1', 8: 'PIO2', 9: 'a clock or trace', 10: 'USB', 11: 'UART' };

/** The UART (0 or 1) and signal (TX, RX, CTS, RTS) of GPIO n's UART function (FUNCSEL 2), or its auxiliary one's. */
export function uartSignal(n, funcsel) {
  const uart = [0, 1, 1, 0][(n >>> 2) & 3];
  if (funcsel === UART) return { uart, signal: ['TX', 'RX', 'CTS', 'RTS'][n & 3] };
  if (funcsel === UART_AUX && (n & 3) >= 2) return { uart, signal: (n & 3) === 2 ? 'TX' : 'RX' };
  return null;
}

/** GPIO n's SPI or I²C function's signal: { kind: 'SPI' or 'I2C', index, signal }, or null. */
export function functionSignal(n, funcsel) {
  if (funcsel === SPI) { const s = spiSignal(n); return { kind: 'SPI', index: s.spi, signal: s.signal }; }
  if (funcsel === I2C) { const s = i2cSignal(n); return { kind: 'I2C', index: s.i2c, signal: s.signal }; }
  return null;
}

/** IO_BANK0 (0x40028000). */
export class IoBank0 extends Peripheral {
  constructor(soc) {
    super(soc, 'IO_BANK0', 0x40028000, { irq: 21, block: 'IO_BANK0' });
    this.reset();
  }

  reset() {
    this.ctrl = new Uint32Array(GPIOS).fill(NULL);
    this.edges = new Uint32Array(4);      // INTR's edge bits, by word
    this.inte = new Uint32Array(4);
    this.intf = new Uint32Array(4);
    this.other = new Map();
    this.inputs = new Uint8Array(GPIOS);  // each pin's input as last seen (edges)
    this.update();
  }

  /** INTR's word k: the level bits (live) and the edge bits (latched). */
  intr(k) {
    let v = this.edges[k];
    for (let i = 0; i < 8; i++) {
      const n = 8 * k + i;
      if (n < GPIOS) v |= (this.soc.input(n) ? 2 : 1) << (4 * i);
    }
    return v >>> 0;
  }

  ints(k) { return ((this.intr(k) & this.inte[k]) | this.intf[k]) >>> 0; }

  /** A pin's input changed: its edge bits; the interrupt. */
  sense() {
    for (let n = 0; n < GPIOS; n++) {
      const v = this.soc.input(n);
      if (v === this.inputs[n]) continue;
      this.inputs[n] = v;
      this.edges[n >> 3] |= (v ? 8 : 4) << (4 * (n & 7));
    }
    this.update();
  }

  update() {
    let any = false;
    for (let n = 0; n < GPIOS && !any; n++) {
      let irq = (this.ints(n >> 3) >>> (4 * (n & 7))) & 15 ? 1 : 0;
      const over = (this.ctrl[n] >>> 28) & 3;
      irq = over === 0 ? irq : over === 1 ? irq ^ 1 : over === 2 ? 0 : 1;
      any = irq === 1;
    }
    this.interrupt(any);
  }

  read(off) {
    if (off < 8 * GPIOS) {
      const n = off >> 3;
      if (off & 4) return this.ctrl[n];
      const p = this.soc.padOut(n), irq = (this.ints(n >> 3) >>> (4 * (n & 7))) & 15;
      return ((p.out ? 1 << 9 : 0) | (p.oe ? 1 << 13 : 0) | (this.soc.input(n) ? 1 << 17 : 0) | (irq ? 1 << 26 : 0)) >>> 0;
    }
    if (off >= 0x230 && off < 0x240) return this.intr((off - 0x230) >> 2);
    if (off >= 0x248 && off < 0x258) return this.inte[(off - 0x248) >> 2];
    if (off >= 0x260 && off < 0x270) return this.intf[(off - 0x260) >> 2];
    if (off >= 0x278 && off < 0x288) return this.ints((off - 0x278) >> 2);
    if (off >= 0x200 && off < 0x208) {   // IRQSUMMARY_PROC0_SECURE0/1: a bit per GPIO with an interrupt
      let v = 0;
      for (let n = 32 * ((off - 0x200) >> 2), i = 0; i < 32 && n < GPIOS; i++, n++) if ((this.ints(n >> 3) >>> (4 * (n & 7))) & 15) v |= 1 << i;
      return v >>> 0;
    }
    return this.other.get(off) ?? 0;
  }

  write(off, value) {
    if (off < 8 * GPIOS) {
      if (!(off & 4)) return;
      const n = off >> 3, was = this.ctrl[n];
      this.ctrl[n] = value & 0x3003f01f;
      const f = this.ctrl[n] & 0x1f;
      if (f !== (was & 0x1f) && f !== SIO && f !== PWM && f !== NULL && !uartSignal(n, f) && !functionSignal(n, f)) {
        this.soc.say(`GP${n}'s function ${FUNCTION_NAMES[f] ?? f} is not modelled yet: the pin is not driven by it`, `function-${f}`);
      }
      this.soc.outputsChanged();
      return;
    }
    if (off >= 0x230 && off < 0x240) { this.edges[(off - 0x230) >> 2] &= ~(value & 0xcccccccc); this.update(); return; }
    if (off >= 0x248 && off < 0x258) { this.inte[(off - 0x248) >> 2] = value; this.update(); return; }
    if (off >= 0x260 && off < 0x270) { this.intf[(off - 0x260) >> 2] = value; this.update(); return; }
    this.other.set(off, value >>> 0);
  }

  /** GPIO n's function's output and its enable, before the overrides: { out, oe } (0 or 1). */
  functionOut(n) {
    const f = this.ctrl[n] & 0x1f, sio = this.soc.sio;
    if (f === SIO) return { out: (sio.out >>> n) & 1, oe: (sio.oe >>> n) & 1 };
    const u = uartSignal(n, f);
    if (u && u.signal === 'TX') {
      const v = this.soc.uarts[u.uart].output('TX');
      return { out: v ?? 1, oe: v == null ? 0 : 1 };
    }
    if (f === PWM) {
      const p = pwmSignal(n), v = this.soc.pwm.output(p.slice, p.channel);
      return { out: v ?? 0, oe: v == null ? 0 : 1 };
    }
    const s = functionSignal(n, f);
    if (s) {
      const v = (s.kind === 'SPI' ? this.soc.spis : this.soc.i2cs)[s.index].output(s.signal);
      return { out: v ?? 0, oe: v == null ? 0 : 1 };
    }
    return { out: 0, oe: 0 };
  }
}

/** PADS_BANK0 (0x40038000). */
export class PadsBank0 extends Peripheral {
  constructor(soc) {
    super(soc, 'PADS_BANK0', 0x40038000, { block: 'PADS_BANK0' });
    this.reset();
  }

  reset() { this.voltage = 0; this.pads = new Uint32Array(GPIOS).fill(0x116); this.swd = [0x5a, 0x5a]; }

  read(off) {
    if (off === 0) return this.voltage;
    const n = (off - 4) >> 2;
    if (n >= 0 && n < GPIOS) return this.pads[n];
    if (off === 0xc4 || off === 0xc8) return this.swd[(off - 0xc4) >> 2];
    return 0;
  }

  write(off, value) {
    if (off === 0) { this.voltage = value & 1; return; }
    const n = (off - 4) >> 2;
    if (n >= 0 && n < GPIOS) { this.pads[n] = value & 0x1ff; this.soc.outputsChanged(); return; }
    if (off === 0xc4 || off === 0xc8) this.swd[(off - 0xc4) >> 2] = value & 0x1ff;
  }

  /** Pad n's pull: 1 up, 0 down, null none (or both: the bus keeper). */
  pull(n) {
    const p = this.pads[n], up = (p >>> 3) & 1, down = (p >>> 2) & 1;
    return up && !down ? 1 : down && !up ? 0 : null;
  }
}
