// silinx-pic24 - a mid-range PIC as a device (#5506, #10068): the core (cpu.js) with the peripherals its chip has (device.js):
// its ports, its timers, its USART, its CCP modules (PWM), its watchdog; the PIC16F877A's A/D converter and MSSP (I2C); the
// PIC16F62XA's comparators, data EEPROM and internal oscillator. Its clock (the crystal's or the oscillator's frequency, the
// board's: Fosc / 4 an instruction cycle) and so its time in ps. While it sleeps its cycles go on as the time's measure, with
// no instruction run and no internal clock counted.
//
// The PIC16F62XA's internal oscillator (DS40044G sections 14.2.4, 14.2.8): 4 MHz, or 48 kHz by PCON's OSCF; a change takes two
// clocks of the old one and eight of the new, in which nothing runs nor counts but what has a clock of its own.

import { Pic16Cpu } from './cpu.js';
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

const OSCF = 0x08, FAST = 4e6, SLOW = 48e3;   // (typical, table 17-5)
const INTERNAL_START = 6e6;                   // (ps: after Sleep, table 14-3)

export class Pic16Mcu {
  /** device: its chip (device.js); program, config, eeprom: a .hex's (hex.js); fosc: the oscillator's frequency (Hz), the
   *  board's, but the internal one's; vdd: its supply (V), its analog peripherals' reference. */
  constructor({ device = PIC16F877A, program = [], config, eeprom = [], fosc = 4e6, vdd = 5, log } = {}) {
    if (!(fosc > 0 && fosc <= 20e6)) throw new Error(`the ${device.name}'s oscillator is up to 20 MHz, not ${fosc} Hz`);
    this.device = device;
    this.vdd = vdd;
    this.cpu = new Pic16Cpu(program, { device, config, log });
    this.internal = device.internalOscillator && this.cpu.config.oscillator === 'INTOSC';
    this.base = { cycle: 0, time: 0 };   // (its clock's last change)
    this.timed = new Set();              // what is due at a time of its own: { t, fn, event }
    this.end = 0;
    this.clock(this.internal ? FAST : fosc);
    this.regs = device.names;
    this.ports = new Ports(this);
    this.timer0 = new Timer0(this);
    this.timer1 = new Timer1(this);
    this.timer2 = new Timer2(this);
    this.ccps = createCcps(this);
    this.usart = new Usart(this);
    this.adc = device.adc ? new Adc(this) : null;
    this.mssp = device.mssp ? new Mssp(this) : null;
    this.watchdog = new Watchdog(this);
    this.comparators = device.comparators ? new Comparators(this) : null;
    this.eeprom = device.eeprom ? new DataEeprom(this, eeprom) : null;
    // (the comparators before the ports: a reset's pins compared with their mode off)
    this.peripherals = [this.comparators, this.ports, this.timer0, this.timer1, this.timer2, ...this.ccps, this.usart, this.adc, this.mssp, this.eeprom, this.watchdog].filter(Boolean);
    if (this.internal) this.register('PCON', { written: () => this.oscillator() });
    if (this.comparators) this.register('PIR1', { written: () => { this.cpu.irqDirty = true; this.comparators.changed(); } });
    watchOmitted(this);
    const all = (what) => (arg) => { for (const p of this.peripherals) p[what]?.(arg); };
    const reset = all('reset');
    Object.assign(this.cpu, { onReset: (cause) => { if (this.internal) this.oscillator(); reset(cause); }, onSleep: all('sleep'), onWake: all('wake'), onClrwdt: () => this.watchdog.clear() });
    if (this.internal) this.cpu.startUp = () => Math.ceil(INTERNAL_START / this.cyclePs - 1e-6);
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

  // the internal oscillator as OSCF is: at a change the time goes on with no cycle, and what is due at a time is again
  oscillator() {
    const fosc = this.get('PCON') & OSCF ? FAST : SLOW, { cpu } = this;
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
