// silinx-pic24 - a mid-range PIC as a device (#5506, #10068): the core (cpu.js) with the peripherals its chip has (device.js):
// its ports, its timers, its USART, its CCP modules (PWM), its watchdog; the PIC16F877A's A/D converter and MSSP (I2C); the
// data EEPROM, the PIC16F62XA's and the PIC16F88's comparators, the PIC16F88's A/D converter, the PIC12F629's, PIC12F675's, PIC16F630's
// and PIC16F676's ports and what they have of these; the PIC16F684's. Its clock (the crystal's or the
// oscillator's frequency, the board's, or its internal oscillator's, clock.js: Fosc / 4 an instruction cycle) and so its time in ps. While it sleeps its cycles go on as the time's measure, with
// no instruction run and no internal clock counted.
//
// A change of its clock takes two clocks of the old one and eight of the new (DS40044G section 14.2.8), in which nothing runs nor
// counts but what has a clock of its own.

import { Pic16Cpu } from './cpu.js';
import { createClock } from './clock.js';
import { PIC16F877A } from './device.js';
import { Ports } from './ports.js';
import { Timer0, Timer1, Timer2 } from './timers.js';
import { Adc } from './adc.js';
import { createCcps } from './ccp.js';
import { Mssp } from './mssp.js';
import { Usart } from './usart.js';
import { Watchdog } from './wdt.js';
import { Comparators } from './comparators.js';
import { DataEeprom } from './eeprom.js';
import { watchOmitted } from './omits.js';

export class Pic16Mcu {
  /** device: its chip (device.js); program, config, config2, eeprom: a .hex's (hex.js); fosc: the oscillator's frequency (Hz), the
   *  board's, but the internal one's; vdd: its supply (V), its analog peripherals' reference. */
  constructor({ device = PIC16F877A, program = [], config, config2, eeprom = [], fosc = 4e6, vdd = 5, log } = {}) {
    if (!(fosc > 0 && fosc <= 20e6)) throw new Error(`the ${device.name}'s oscillator is up to 20 MHz, not ${fosc} Hz`);
    this.device = device;
    this.vdd = vdd;
    this.cpu = new Pic16Cpu(program, { device, config, config2, log });
    this.board = fosc;
    this.oscillator = createClock(this);
    this.base = { cycle: 0, time: 0 };   // (its clock's last change)
    this.timed = new Set();              // what is due at a time of its own: { t, fn, event }
    this.end = 0;
    this.clock(this.oscillator?.frequency ?? fosc);
    this.regs = device.names;
    this.ports = new Ports(this);
    this.timer0 = new Timer0(this);
    this.timer1 = new Timer1(this);
    this.timer2 = 'T2CON' in device.names ? new Timer2(this) : null;
    this.ccps = createCcps(this);
    this.usart = device.usart ? new Usart(this) : null;
    this.adc = device.adc ? new Adc(this) : null;
    this.mssp = device.mssp ? new Mssp(this) : null;
    this.watchdog = new Watchdog(this);
    this.comparators = device.comparators ? new Comparators(this) : null;
    this.eeprom = new DataEeprom(this, eeprom);
    // (the comparators before the ports: a reset's pins compared with their mode off)
    this.peripherals = [this.comparators, this.ports, this.timer0, this.timer1, this.timer2, ...this.ccps, this.usart, this.adc, this.mssp, this.eeprom, this.watchdog].filter(Boolean);
    this.oscillator?.watch();
    if (this.comparators) this.register(this.comparators.flag[0], { written: () => { this.cpu.irqDirty = true; this.comparators.changed(); } });
    watchOmitted(this);
    const all = (what) => (arg) => { for (const p of this.peripherals) p[what]?.(arg); };
    const reset = all('reset');
    Object.assign(this.cpu, { onReset: (cause) => { this.oscillator?.reset(); reset(cause); }, onSleep: all('sleep'), onWake: all('wake'), onClrwdt: () => this.watchdog.clear() });
    this.cpu.reset('power-on');
  }

  /** A peripheral's register: read() -> its value (undefined: the stored one); written(value, old) after its writable
   *  bits are stored. */
  register(name, { read, written }) {
    const { cpu } = this, a = this.regs[name], bits = this.device.writable[a];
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

  // ---- its clock and its time
  clock(fosc) { this.fosc = fosc; this.cyclePs = 4e12 / fosc; }

  /** Its clock `fosc` from now on: the time goes on with no cycle, and what is due at a time is again. */
  changeClock(fosc) {
    const { cpu } = this;
    if (fosc === this.fosc) return;
    for (const e of cpu.log) e.time ??= this.timeAt(e.cycle);
    const time = this.eventTime + 2e12 / this.fosc + 8e12 / fosc;
    this.base = { cycle: cpu.now, time };
    this.clock(fosc);
    this.end = this.cycleAt(this.until ?? 0);
    for (const due of [...this.timed].sort((a, b) => a.t - b.t)) { cpu.clearClockEvent(due.event); this.arm(due); }
  }

  /** The time (ps) of a cycle since the clock's last change, now's, and of what happens now (cpu.now). */
  timeAt(cycle) { return this.base.time + (cycle - this.base.cycle) * this.cyclePs; }
  get time() { return this.timeAt(this.cpu.cycles); }
  get eventTime() { return this.timeAt(this.cpu.now); }
  /** The first cycle at time t (ps) or after it. */
  cycleAt(t) { return this.base.cycle + Math.max(0, Math.ceil((t - this.base.time) / this.cyclePs - 1e-6)); }

  /** fn() at the cycle `at`: its handle, for cancel(). */
  schedule(at, fn) { return this.cpu.addClockEvent(() => fn(), at - (this.cpu.eventAt ?? this.cpu.cycles)); }
  /** fn() at the time t (ps), the first cycle at it or after, whatever its clock is till then: its handle. */
  scheduleTime(t, fn) { const due = { t, fn }; this.timed.add(due); this.arm(due); return due; }
  arm(due) { due.event = this.schedule(this.cycleAt(due.t), () => { this.timed.delete(due); due.fn(); }); }
  cancel(handle) {
    if (!handle) return;
    this.timed.delete(handle);
    this.cpu.clearClockEvent(handle.event ?? handle);
  }

  /** The MCLR pin pulled low and released. */
  masterClear() { this.cpu.reset('MCLR'); }

  /** Runs to time t (ps; the last instruction may end past it, not the time asleep). */
  runTo(t) {
    const { cpu } = this;
    this.until = t;
    this.end = this.cycleAt(t);
    if (cpu.cycles < this.end) this.scheduleTime(t, () => {});   // (asleep, a step goes to the next clock event: this one at most)
    while (cpu.cycles < this.end) cpu.step();
  }
}

/** The PIC16F877A: Pic16Mcu's own default. */
export class Pic16f877a extends Pic16Mcu {}
