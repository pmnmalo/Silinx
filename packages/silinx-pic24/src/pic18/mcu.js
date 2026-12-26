// silinx-pic24 - a PIC18 as a device (#5506, DS39564C): the core (cpu.js) with its peripherals: the ports, Timer0 to Timer3, the
// two CCP modules, the USART, the A/D converter, the MSSP (I2C master), the data EEPROM, the program memory's writes, the
// watchdog; the mid-range's own where the data sheet has them the same (../pic16: Timer2, the USART, the A/D converter, the
// MSSP). Its clock, and so its time in ps: the crystal's or the oscillator's frequency, the board's, four times it with the PLL
// (section 2.5), or Timer1's oscillator's by OSCCON's SCS (section 2.6); Fosc / 4 an instruction cycle. While it sleeps its
// cycles go on as the time's measure, with no instruction run and no internal clock counted.
//
// A change of clock (section 2.6.2) takes eight periods of the new one, and back to a crystal its start-up too (1024 periods,
// 2 ms more with the PLL), in which nothing runs nor counts but what has a clock of its own.
//
// Where the data sheet is silent: a wake-up on Timer1's oscillator, which Sleep does not stop, has no start-up; OSCCON's SCS
// set with no crystal on Timer1's pins, which would stop the device for ever, leaves its clock as it is (said).
//
// Not modelled: the start-up times after a power-on or a brown-out (the time starts at the first instruction), the supply's.

import { Timer2 } from '../pic16/timers.js';
import { Adc } from '../pic16/adc.js';
import { Mssp } from '../pic16/mssp.js';
import { Usart } from '../pic16/usart.js';
import { Pic18Cpu } from './cpu.js';
import { PIC18F452 } from './device.js';
import { Ports } from './ports.js';
import { Timer0, Timer1, Timer3 } from './timers.js';
import { createCcps } from './ccp.js';
import { Memories } from './memory.js';
import { Watchdog } from './wdt.js';

const CRYSTAL = new Set(['LP', 'XT', 'HS']), CRYSTAL_START = 1024, PLL_LOCK = 2e9, SWITCH = 8;   // (periods; ps, table 3-1)
const SCS = 0x01, T1OSCEN = 0x08, LVDEN = 0x10;

export class Pic18Mcu {
  /** device: its chip (device.js); program, config, ids, eeprom: a .hex's (hex.js); fosc: the frequency on its OSC1 pin (Hz), the
   *  board's; vdd: its supply (V), its analog peripherals' reference. */
  constructor({ device = PIC18F452, program = [], config, ids, eeprom = [], fosc = 4e6, vdd = 5, log } = {}) {
    if (!(fosc > 0 && fosc <= 40e6)) throw new Error(`the ${device.name}'s clock is up to 40 MHz, not ${fosc} Hz`);
    this.device = device;
    this.vdd = vdd;
    this.cpu = new Pic18Cpu(program, { device, config, ids, log });
    // (the names the mid-range's peripherals call its registers by)
    this.regs = { ...device.names, SSPCON: device.names.SSPCON1 };
    const { pll } = this.cpu.config;
    this.input = fosc;
    this.main = pll ? 4 * fosc : fosc;
    if (pll && (fosc < 4e6 || fosc > 10e6)) this.cpu.say('warning', `the PLL (HS with PLL in the configuration) takes a crystal of 4 to 10 MHz, not ${+(fosc / 1e6).toFixed(3)} MHz`, 'pll');
    this.base = { cycle: 0, time: 0 };   // (its clock's last change)
    this.timed = new Set();              // what is due at a time of its own: { t, fn, event }
    this.end = 0;
    this.clock(this.main);
    this.ports = new Ports(this);
    this.timer0 = new Timer0(this);
    this.timer1 = new Timer1(this);
    this.timer2 = new Timer2(this);
    this.timer3 = new Timer3(this);
    this.usart = new Usart(this, { lateTxif: true });
    this.adc = new Adc(this);
    this.ccps = createCcps(this);
    this.mssp = new Mssp(this);
    this.eeprom = new Memories(this, eeprom);
    this.watchdog = new Watchdog(this);
    this.peripherals = [this.ports, this.timer0, this.timer1, this.timer2, this.timer3, ...this.ccps, this.usart, this.adc, this.mssp, this.eeprom, this.watchdog];
    this.register('OSCCON', { written: () => this.switchClock() });
    this.register('LVDCON', { written: (v) => { if (v & LVDEN) this.cpu.say('warning', 'the low-voltage detect (LVDCON\'s LVDEN) is not emulated: LVDIF stays 0', 'lvd'); } });
    const all = (what) => (arg) => { for (const p of this.peripherals) p[what]?.(arg); };
    const reset = all('reset');
    Object.assign(this.cpu, {
      onReset: (cause) => { this.switchClock(); reset(cause); }, onSleep: all('sleep'), onWake: all('wake'), onClrwdt: () => this.watchdog.clear(),
      startUp: () => (this.fosc === this.main ? Math.ceil(this.crystalStart / this.cyclePs - 1e-6) : 0),
    });
    this.cpu.reset('power-on');
  }

  /** A peripheral's register: read() -> its value (undefined: the stored one); written(value, old) after its writable
   *  bits are stored; buffered: its write takes a buffer that its read fills (the CPU's dummyRead). */
  register(name, { read, written, buffered = false }) {
    const { cpu } = this, a = this.regs[name], bits = this.device.writable[a], interrupts = cpu.controlsInterrupts(a);
    if (read) cpu.readHooks[a] = read;
    if (buffered) cpu.buffered.add(a);
    if (written) {
      cpu.writeHooks[a] = (v, old) => {
        cpu.mem[a] = (v & bits) | (old & ~bits);
        if (interrupts) cpu.irqDirty = true;
        written(cpu.mem[a], old);
        return true;
      };
    }
  }
  get(name) { return this.cpu.mem[this.regs[name]]; }

  // ---- its clock and its time
  clock(fosc) { this.fosc = fosc; this.cyclePs = 4e12 / fosc; }

  /** The main oscillator's start-up (ps, table 3-1): a crystal's, the PLL's. */
  get crystalStart() {
    const { oscillator, pll } = this.cpu.config;
    return CRYSTAL.has(oscillator) ? CRYSTAL_START * 1e12 / this.input + (pll ? PLL_LOCK : 0) : 0;
  }

  /** The clock as OSCCON's SCS is, forced to 0 unless the configuration's OSCSEN and Timer1's oscillator allow it. */
  switchClock() {
    const { cpu, regs } = this, { hz } = this.timer1;
    if (this.get('OSCCON') & SCS && !(cpu.config.oscillatorSwitch && this.get('T1CON') & T1OSCEN)) cpu.mem[regs.OSCCON] &= ~SCS;
    const slow = (this.get('OSCCON') & SCS) !== 0;
    if (slow && !hz) cpu.say('warning', 'OSCCON\'s SCS switches the clock to Timer1\'s oscillator, which has no crystal: the device would stop; its clock stays the main one here', 'scs');
    const fosc = slow && hz ? hz : this.main;
    if (fosc === this.fosc) return;
    for (const e of cpu.log) e.time ??= this.timeAt(e.cycle);
    // (at a change the time goes on with no cycle, and what is due at a time is again)
    const time = this.eventTime + SWITCH * 1e12 / fosc + (slow ? 0 : this.crystalStart);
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

  /** Runs to time t (ps; the last instruction may end past it, not the time asleep nor halted). */
  runTo(t) {
    const { cpu } = this;
    this.until = t;
    this.end = this.cycleAt(t);
    if (cpu.cycles < this.end) this.scheduleTime(t, () => {});   // (asleep, a step goes to the next clock event: this one at most)
    while (cpu.cycles < this.end) cpu.step();
  }
}
