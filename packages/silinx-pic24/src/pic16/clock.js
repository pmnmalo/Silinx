// silinx-pic24 - which clock a mid-range PIC runs on (#10068): the board's, or its own internal oscillator's.
//
// The PIC16F62XA's (DS40044G sections 14.2.4 and 14.2.8), when its configuration word chooses it: 4 MHz, or 48 kHz by PCON's
// OSCF. The PIC16F88's (DS30487D section 4), when its configuration word or OSCCON's SCS (10) chooses it: OSCCON's IRCF,
// 31.25 kHz after a reset, or 125 kHz to 8 MHz, IOFS set 4 ms after those start (sections 4.6.4 and 4.7.1); OSTS 1 on the
// clock of the configuration word. Back to a crystal's, after 1024 of its periods, on the internal one meanwhile (table 4-4).
// The PIC16F818's and PIC16F819's (DS39598F section 4.5): the same frequencies and IOFS, no SCS nor OSTS: the configuration word alone chooses.
//
// The PIC12F629's and PIC12F675's (DS41190G section 9.2.5), when their configuration word chooses it: 4 MHz, whatever OSCCAL is (omits.js).
//
// The PIC16F684's (DS41202F section 3), when its configuration word or OSCCON's SCS chooses it: OSCCON's IRCF, 4 MHz after a reset, or 31 kHz,
// 125 kHz to 8 MHz; HTS 1 us after it leaves 31 kHz or starts (table 3-1), LTS at 31 kHz, OSTS on the board's clock alone (register 3-1).
//
// Where the data sheet is silent: IOFS is 0 at 31.25 kHz and on the board's clock; OSTS is 1 after a reset (table 2-1 has 0,
// register 4-2 only for the two-speed start-up); the start-up after Sleep is 10 us (section 15.2 has 5 to 10),
// the PIC16F684's its 6 us (table 15-2: OS10) at 31 kHz too.
//
// Not modelled: Timer1's oscillator as the device's clock (SCS 01, said), the two-speed start-up and the fail-safe clock
// monitor (the second configuration word's IESO and FCMEN: the device starts on its own clock, which never fails).

const OSCF = 0x08, FAST = 4e6, SLOW = 48e3;                                   // (typical, table 17-5)
const FREQUENCIES = [null, 125e3, 250e3, 500e3, 1e6, 2e6, 4e6, 8e6];         // (by IRCF, register 4-2; 0: the kind's slow one)
const IOFS = 0x04, OSTS = 0x08, LTS = 0x02, CRYSTAL = new Set(['LP', 'XT', 'HS']);
const F62XA_START = 6e6, F88_START = 10e6;                                    // (ps, after Sleep: DS40044G table 14-3)

class Oscf {
  constructor(mcu) {
    this.mcu = mcu;
    this.on = mcu.cpu.config.oscillator === 'INTOSC';
    if (this.on) mcu.cpu.startUp = () => Math.ceil(F62XA_START / mcu.cyclePs - 1e-6);
  }
  get frequency() { return this.on ? FAST : this.mcu.board; }
  watch() { if (this.on) this.mcu.register('PCON', { written: () => this.follow() }); }
  follow() { if (this.on) this.mcu.changeClock(this.mcu.get('PCON') & OSCF ? FAST : SLOW); }
  reset() { this.follow(); }
}

// the two kinds of OSCCON: IRCF after a reset, its 0's frequency, when the others are stable and the start-up after Sleep (ps), the bit
// that says the slow one is, whether OSTS is 1 on the configuration word's internal clock, and whether SCS chooses the internal one
const IRCF = {
  first: 0, slow: 31250, stable: 4e9, start: F88_START, slowStable: 0, always: true,
  chosen(c, mcu) {
    const scs = c & 3;
    if (scs & 1) mcu.cpu.say('warning', `OSCCON's SCS ${scs === 1 ? '01 (Timer1\'s oscillator as the device\'s clock) is not emulated' : '11 is reserved'}: the clock stays the configuration word's`, `osccon-scs${scs}`);
    return scs === 2;
  },
};
const HFINTOSC = { first: 6, slow: 31e3, stable: 1e6, start: 6e6, slowStable: LTS, always: false, chosen: (c) => (c & 1) === 1 };

class Osccon {
  constructor(mcu) {
    this.mcu = mcu;
    this.kind = mcu.device.internalOscillator === 'HFINTOSC' ? HFINTOSC : IRCF;
    this.own = mcu.cpu.config.oscillator === 'INTOSC';   // (the configuration word's)
    this.selects = (mcu.device.writable[mcu.device.names.OSCCON] & 3) !== 0;   // (it has SCS, and OSTS)
    this.crystal = CRYSTAL.has(mcu.cpu.config.oscillator);
    this.stable = null;     // (IOFS's event)
    this.back = null;       // (the crystal's start)
    this.running = this.own ? this.kind.first : null;   // (IRCF's, on the internal oscillator; null: on the board's clock)
    const crystalStart = mcu.cpu.startUp;
    mcu.cpu.startUp = () => (this.running === null && (this.crystal || !this.kind.always) ? crystalStart() : Math.ceil(this.kind.start / mcu.cyclePs - 1e-6));
  }
  get frequency() { return this.own ? this.at(this.kind.first) : this.mcu.board; }
  at(ircf) { return FREQUENCIES[ircf] ?? this.kind.slow; }
  watch() { this.mcu.register('OSCCON', { written: () => this.follow() }); }

  status(bits, on) { const { cpu, regs } = this.mcu, a = regs.OSCCON; cpu.mem[a] = on ? cpu.mem[a] | bits : cpu.mem[a] & ~bits; }

  follow() {
    const { mcu } = this, c = mcu.get('OSCCON'), chosen = this.kind.chosen(c, mcu);
    const next = this.own || chosen ? (c >> 4) & 7 : null;
    if (next !== null) { mcu.cancel(this.back); this.back = null; }
    if (next === null && this.running !== null && this.crystal) {
      this.back ??= mcu.scheduleTime(mcu.eventTime + 1024e12 / mcu.board, () => { this.back = null; this.run(null); });
      return;
    }
    this.run(next);
  }

  // on the internal oscillator at IRCF's frequency, or (null) on the board's clock
  run(next) {
    const { mcu } = this, was = this.running;
    this.running = next;
    if (this.selects) this.status(OSTS, (this.own && this.kind.always) || next === null);
    if (!next) { mcu.cancel(this.stable); this.stable = null; this.status(IOFS, false); }
    mcu.changeClock(next === null ? mcu.board : this.at(next));
    if (this.kind.slowStable) this.status(this.kind.slowStable, next === 0);
    if (next && !was) this.stable = mcu.scheduleTime(mcu.eventTime + this.kind.stable, () => { this.stable = null; this.status(IOFS, true); });
  }

  // (OSCCON as after a reset: the configuration word's clock, at once)
  reset() {
    for (const what of ['back', 'stable']) { this.mcu.cancel(this[what]); this[what] = null; }
    this.running = null;
    this.run(this.own ? this.kind.first : null);
  }
}

const F675_START = 3e6;   // (ps, after Sleep, at 5 V: DS41190G table 12-2)
class Fixed {
  constructor(mcu) {
    this.frequency = mcu.cpu.config.oscillator === 'INTOSC' ? FAST : mcu.board;
    if (mcu.cpu.config.oscillator === 'INTOSC') mcu.cpu.startUp = () => Math.ceil(F675_START / mcu.cyclePs - 1e-6);
  }
  watch() {}
  reset() {}
}

const KINDS = { PCON: Oscf, OSCCON: Osccon, HFINTOSC: Osccon, OSCCAL: Fixed };
/** What chooses the clock of `mcu` (a Pic16Mcu, its core made): { frequency (its first), watch() its register, reset() };
 *  null, the board's always. */
export function createClock(mcu) {
  const Kind = KINDS[mcu.device.internalOscillator];
  return Kind ? new Kind(mcu) : null;
}
