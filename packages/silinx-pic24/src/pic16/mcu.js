// silinx-pic24 - the PIC16F877A as a device (#5506): the core (cpu.js) with its ports, its timers, its USART, its A/D
// converter, its CCP modules (PWM), its MSSP (I2C) and its watchdog, its clock (the crystal's or the oscillator's frequency, the board's:
// Fosc / 4 an instruction cycle) and so its time in ps. While it sleeps its cycles go on as the time's measure, with no instruction run and no internal clock counted.

import { Pic16Cpu } from './cpu.js';
import { PIC16F877A } from './device.js';
import { Ports } from './ports.js';
import { Timer0, Timer1, Timer2 } from './timers.js';
import { Adc } from './adc.js';
import { createCcps } from './ccp.js';
import { Mssp } from './mssp.js';
import { Usart } from './usart.js';
import { Watchdog } from './wdt.js';
import { watchOmitted } from './omits.js';

export class Pic16f877a {
  /** program, config: a .hex's (hex.js); fosc: the oscillator's frequency (Hz), the board's; vdd: its
   *  supply (V), the A/D converter's reference. */
  constructor({ program = [], config, fosc = 4e6, vdd = 5, log } = {}) {
    if (!(fosc > 0 && fosc <= 20e6)) throw new Error(`the PIC16F877A's oscillator is up to 20 MHz, not ${fosc} Hz`);
    this.fosc = fosc;
    this.vdd = vdd;
    this.cyclePs = 4e12 / fosc;
    this.cpu = new Pic16Cpu(program, { config, log });
    this.regs = PIC16F877A.names;
    this.ports = new Ports(this);
    this.timer0 = new Timer0(this);
    this.timer1 = new Timer1(this);
    this.timer2 = new Timer2(this);
    this.ccps = createCcps(this);
    this.usart = new Usart(this);
    this.adc = new Adc(this);
    this.mssp = new Mssp(this);
    this.watchdog = new Watchdog(this);
    this.peripherals = [this.ports, this.timer0, this.timer1, this.timer2, ...this.ccps, this.usart, this.adc, this.mssp, this.watchdog];
    watchOmitted(this);
    const all = (what) => (arg) => { for (const p of this.peripherals) p[what]?.(arg); };
    Object.assign(this.cpu, { onReset: all('reset'), onSleep: all('sleep'), onWake: all('wake'), onClrwdt: () => this.watchdog.clear() });
    this.cpu.reset('power-on');
  }

  /** A peripheral's register: read() -> its value (undefined: the stored one); written(value, old) after its writable
   *  bits are stored. */
  register(name, { read, written }) {
    const { cpu } = this, a = this.regs[name], bits = PIC16F877A.writable[a];
    if (read) cpu.readHooks[a] = read;
    if (written) {
      cpu.writeHooks[a] = (v, old) => {
        cpu.mem[a] = (v & bits) | (old & ~bits);
        written(cpu.mem[a], old);
        return true;
      };
    }
  }
  get(name) { return this.cpu.mem[this.regs[name]]; }

  /** The time (ps) now, and of what happens now (cpu.now). */
  get time() { return this.cpu.cycles * this.cyclePs; }
  get eventTime() { return this.cpu.now * this.cyclePs; }

  /** fn() at the cycle `at`: its handle, for cancel(). */
  schedule(at, fn) { return this.cpu.addClockEvent(() => fn(), at - (this.cpu.eventAt ?? this.cpu.cycles)); }
  cancel(handle) { if (handle) this.cpu.clearClockEvent(handle); }

  /** The MCLR pin pulled low and released. */
  masterClear() { this.cpu.reset('MCLR'); }

  /** The first cycle at time t (ps) or after it. */
  cycleAt(t) { return Math.ceil(t / this.cyclePs - 1e-6); }

  /** Runs to time t (ps; the last instruction may end past it, not the time asleep). */
  runTo(t) {
    const { cpu } = this, end = this.cycleAt(t);
    if (cpu.cycles < end) this.schedule(end, () => {});   // (asleep, a step goes to the next clock event: this one at most)
    while (cpu.cycles < end) cpu.step();
  }
}
