// silinx-riscv - the ESP32-C3's watchdogs (#9232, phase 2; the Technical Reference Manual, chapters 9, 11 and 12): the two
// timer groups' (MWDT0, MWDT1), the RTC's (RWDT) and the super watchdog (SWD). Each of the first three has four stages, a
// time and an action each (none, an interrupt, a reset), its registers written only with its key set; fed, it starts
// again. The ROM leaves MWDT0 and RWDT on to guard the boot (their FLASHBOOT_MOD_EN), and the super watchdog wants to be
// fed each second: a program that turns none of them off is reset, here as in the chip.
//
// Approximated: a CPU reset, a core reset and a system reset are one, the chip's (its cause in RTC_CNTL_RESET_STATE);
// the slow RC oscillator is 136 kHz exactly; the super watchdog's time-out is one second (the manual: slightly less).
// The timer groups' general-purpose timers are not modelled, said once.
import { Peripheral } from './esp32c3-periph.js';

const KEY = 0x50d83aa1, SWD_KEY = 0x8f1d312a;
const RC_SLOW = 136e3, SECOND = 1e12;

/** A watchdog's stages: `config()` -> { on, boot, actions: [4], times: [4] (ps) }, read again by set(). */
class Stages {
  constructor(chip, config, expired) {
    this.chip = chip;
    this.config = config;
    this.expired = expired;   // (action)
    this.stage = 0;
    this.since = chip.now;
    this.c = null;
  }

  feed() { this.stage = 0; this.since = this.chip.now; }

  /** Its registers, or its clock, changed: the part of the stage that passed stays the same. */
  set() {
    const old = this.c?.times[this.stage], now = this.chip.now;
    this.c = this.config();
    if (old) this.since = now - (now - this.since) / old * this.c.times[this.stage];
  }

  /** A reset: from the first stage, its registers' defaults. */
  reset() { this.c = null; this.feed(); this.set(); }

  next() { return this.c.on || this.c.boot ? this.since + this.c.times[this.stage] : Infinity; }

  fire() {
    const c = this.c, s = this.stage;
    this.since = this.chip.now;
    this.stage = (s + 1) & 3;
    // (the boot's protection: a reset at the first stage, whatever its action)
    const action = c.boot && s === 0 ? 3 : c.actions[s];
    if (action) this.expired(action);
  }
}

/** A timer group: its watchdog. */
export class TimerGroup extends Peripheral {
  /** cause: the reset causes of its watchdog, { cpu, core }; boot: on at a reset, guarding the boot. */
  constructor(chip, name, base, { source, cause, boot }) {
    super(chip, name, base, 0x100);
    Object.assign(this, { source, cause, boot });
    this.watchdog = new Stages(chip, () => this.config(), (a) => this.expired(a));
    this.reset();
  }

  reset() {
    super.reset();
    // (WDTCONFIG0: the boot's protection is on in both groups' registers, and acts in the first's: chapter 12.2)
    for (const [off, v] of [[0x00, 0x60002000], [0x48, 0x4c000], [0x4c, 0x10000], [0x50, 26000000], [0x54, 0x7ffffff], [0x58, 0xfffff], [0x5c, 0xfffff], [0x64, KEY]]) this.r.set(off, v);
    this.raw = 0;
    this.watchdog.reset();
    this.chip.intmtx.set(this.source, 0);
  }

  config() {
    const c = this.kept(0x48), clocks = this.chip.system.clocks;
    const tick = 1e12 * Math.max(1, this.kept(0x4c) >>> 16) / (c & (1 << 21) ? clocks.xtal : clocks.apb);
    return { on: c >>> 31 === 1, boot: this.boot && (c & (1 << 14)) !== 0, actions: [29, 27, 25, 23].map((s) => (c >>> s) & 3), times: [0x50, 0x54, 0x58, 0x5c].map((o) => Math.max(1, this.kept(o)) * tick) };
  }

  expired(action) {
    if (action === 1) { this.raw |= 2; this.interrupts(); } else this.chip.restart(action === 2 ? this.cause.cpu : this.cause.core, `${this.name}'s watchdog was not fed`);
  }

  interrupts() { this.chip.intmtx.set(this.source, this.raw & this.kept(0x70) & 2); }

  clocksChanged() { this.watchdog.set(); }

  next() { return this.watchdog.next(); }
  fire() { this.watchdog.fire(); }

  read(off) { return off === 0x74 ? this.raw : off === 0x78 ? this.raw & this.kept(0x70) : off === 0x7c ? 0 : super.read(off); }

  write(off, value) {
    if (off === 0x7c || off === 0x74) { this.raw &= ~value; this.interrupts(); return; }
    if (off === 0x78) return;
    if (off >= 0x48 && off < 0x64 && this.kept(0x64) !== KEY) return;
    if (off === 0x60) { this.watchdog.feed(); return; }
    if (off < 0x24 && value) this.chip.say(`${this.name}'s general-purpose timer is not modelled: it does not count`, `timer-${this.name}`);
    const was = this.kept(off);
    super.write(off, value);
    if (off >= 0x48 && off < 0x60) this.watchdog.set();
    if (off === 0x48 && value & ~was & (1 << 31)) this.watchdog.feed();
    if (off === 0x70) this.interrupts();
  }
}

/** The RTC's registers: its watchdog, the super watchdog, the reset's cause, the software resets. */
export class RtcControl extends Peripheral {
  constructor(chip, base, source) {
    super(chip, 'RTC_CNTL', base, 0x800);
    this.source = source;
    this.cause = 1;
    this.watchdog = new Stages(chip, () => this.config(), (a) => this.expired(a));
    this.reset();
  }

  reset() {
    super.reset();
    for (const [off, v] of [[0x90, 0x13200], [0x94, 200000], [0x98, 80000], [0x9c, 0xfff], [0xa0, 0xfff], [0xac, 300 << 18]]) this.r.set(off, v);
    this.raw = 0;
    this.watchdog.reset();
    this.swdFed = this.chip.now;
    this.chip.intmtx.set(this.source, 0);
  }

  config() {
    const c = this.kept(0x90), tick = 1e12 / RC_SLOW;
    // (stage 0's time is doubled: the eFuse's WDT_DELAY_SEL, 0)
    return { on: c >>> 31 === 1, boot: (c & (1 << 12)) !== 0, actions: [28, 25, 22, 19].map((s) => (c >>> s) & 7), times: [0x94, 0x98, 0x9c, 0xa0].map((o, i) => Math.max(1, this.kept(o)) * tick * (i ? 1 : 2)) };
  }

  expired(action) {
    if (action === 1) { this.raw |= 8; this.interrupts(); } else this.chip.restart(action === 2 ? 0x0d : action === 3 ? 0x09 : 0x10, 'the RTC\'s watchdog was not fed');
  }

  interrupts() { this.chip.intmtx.set(this.source, this.raw & this.kept(0x40)); }

  /** The time (ps) of the super watchdog's reset. */
  swdAt() { return this.kept(0xac) & 0xc0000000 ? Infinity : this.swdFed + SECOND; }

  next() { return Math.min(this.watchdog.next(), this.swdAt()); }

  fire() {
    if (this.swdAt() <= this.chip.now) this.chip.restart(0x12, 'the super watchdog was not fed');
    else this.watchdog.fire();
  }

  read(off) { return off === 0x38 ? this.cause : off === 0x44 ? this.raw : off === 0x48 ? this.raw & this.kept(0x40) : off === 0x4c || off === 0xa4 ? 0 : super.read(off); }

  write(off, value) {
    if (off >= 0x90 && off < 0xa8 && this.kept(0xa8) !== KEY) return;
    if (off === 0xac && this.kept(0xb0) !== SWD_KEY) return;
    const was = this.kept(off);
    switch (off) {
      case 0x38: case 0x44: case 0x48: return;
      case 0x4c: this.raw &= ~value; break;
      case 0xa4: if (value >>> 31) this.watchdog.feed(); return;
      case 0xac:
        if (value & (1 << 29) || was & ~value & 0xc0000000) this.swdFed = this.chip.now;
        super.write(off, value & ~(3 << 28));
        return;
      case 0x00:
        super.write(off, value & ~(1 << 31) & ~(1 << 5));
        if (value & (1 << 31)) this.chip.restart(0x03, null); else if (value & (1 << 5)) this.chip.restart(0x0c, null);
        return;
      default: super.write(off, value);
    }
    if (off >= 0x90 && off < 0xa4) this.watchdog.set();
    if (off === 0x90 && value & ~was & (1 << 31)) this.watchdog.feed();
    this.interrupts();
  }
}
