// silinx-pic24 - the PIC32MX's resets and its watchdog (#5506, DS61118E, DS61114E): RCON, whose bits say what the last resets and
// WAITs were until the program clears them; the program's own reset (RSWRST: its bit set with the system unlocked, then a
// read); the watchdog, 32 periods of the LPRC times 2 to WDTPS, on by the configuration (FWDTEN) or by WDTCON, cleared by
// WDTCLR, a reset or a wake by an interrupt: a reset at its end, or, in WAIT, a non-maskable interrupt, whose entry is the reset's.

import { LPRC_HZ } from './clock.js';

const RCON = 0x0f600, RSWRST = 0x0f610, WDTCON = 0x00000;
/** RCON's causes. */
export const CAUSES = { EXTR: 0x80, SWR: 0x40, WDTO: 0x10, SLEEP: 8, IDLE: 4, POR: 3 };
const ON = 0x8000, WDTCLR = 1, TICKS = 32, MOST = 20;

export class Resets {
  constructor(mcu) {
    const { sfrs, config, clock, cpu } = mcu, c1 = config.DEVCFG1;
    this.mcu = mcu;
    this.always = ((c1 >> 23) & 1) === 1;
    this.scale = Math.min((c1 >> 16) & 31, MOST);
    this.rcon = sfrs.define('RCON', RCON, { reset: CAUSES.POR, bits: 0x3df });
    this.swrst = sfrs.define('RSWRST', RSWRST, { bits: 1, locked: clock.locked,
      read: (v, program) => { if (program && v & 1) cpu.addClockEvent(this.software, 0); return v; } });
    this.con = sfrs.define('WDTCON', WDTCON, { reset: ((c1 >> 16) & 31) << 2, bits: ON | WDTCLR,
      read: (v) => (this.always ? v | ON : v), written: (v, old) => this.written(v, old) });
    this.software = () => mcu.reset('SWR');
    this.expired = () => this.timeout();
    // (a change of SYSCLK leaves it its seconds)
    clock.onChange({
      before: () => { this.left = this.until == null ? null : (this.until - cpu.now) / clock.hz; },
      after: () => { if (this.left != null) this.start(this.left); },
    });
    this.reset();
  }

  reset() {
    this.mcu.cpu.clearClockEvent(this.software);
    this.start();
  }
  get on() { return this.always || (this.con.value & ON) !== 0; }
  /** The watchdog's period, in seconds. */
  get period() { return TICKS * 2 ** this.scale / LPRC_HZ; }

  /** It counts from 0, or has so many seconds left; off, it does not. */
  start(seconds = this.period) {
    const { cpu, clock } = this.mcu;
    cpu.clearClockEvent(this.expired);
    this.until = null;
    if (!this.on) return;
    cpu.addClockEvent(this.expired, seconds * clock.hz);
    this.until = cpu.now + seconds * clock.hz;
  }
  written(v, old) {
    this.con.value &= ~WDTCLR;
    if (v & WDTCLR || (v ^ old) & ON) this.start();
  }
  timeout() {
    const { mcu } = this;
    mcu.cpu.say('info', `the watchdog's ${+(this.period * 1000).toFixed(3)} ms have passed: ${mcu.asleep ? 'it wakes the program' : 'a reset'}`, 'watchdog');
    if (!mcu.asleep) { mcu.reset('WDTO'); return; }
    this.rcon.value |= CAUSES.WDTO;
    this.start();
    mcu.cpu.nmi();
  }

  /** WAIT: what it was is kept in RCON; a wake clears the watchdog. */
  power(mode) {
    if (mode === 'sleep') this.rcon.value |= CAUSES.SLEEP; else if (mode === 'idle') this.rcon.value |= CAUSES.IDLE; else this.start();
  }
}
