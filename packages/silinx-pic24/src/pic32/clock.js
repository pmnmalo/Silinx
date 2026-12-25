// silinx-pic24 - the PIC32MX's clocks (#5506, DS61112H, DS61143H section 8): the system clock (SYSCLK) from the oscillator
// that the configuration words choose, then OSCCON, by the PLL or not, and the peripherals' (PBCLK), a division of it; the
// unlock of the system's registers by SYSKEY's two keys; the switch from an oscillator to another, after the new one's
// start; OSCTUN's trim of the internal one.
//
// The core counts in cycles of SYSCLK: a switch changes how long one is (hz), told to onChange, before and after.
//
// Not modelled: the clock's failure monitor, the two-speed start, the start's delay after a reset, the PBCLK divisor's 60
// cycles to change, an oscillator's error.

/** The internal oscillators' and the crystals' frequencies, in Hz. posc is the board's: the Explorer 16/32's by default. */
const FRC_HZ = 8e6;
export const LPRC_HZ = 31250;
export const CRYSTALS = { posc: 8e6, sosc: 32768 };
const PLL_MULT = [15, 16, 17, 18, 19, 20, 21, 24], PLL_IDIV = [1, 2, 3, 4, 5, 6, 10, 12];
const ODIV = [1, 2, 4, 8, 16, 32, 64, 256];   // (the PLL's output's, and FRCDIV's)
const NAMES = ['FRC', 'FRC with the PLL', 'primary oscillator', 'primary oscillator with the PLL', 'secondary oscillator', 'LPRC', 'FRC divided by 16', 'FRC divided by FRCDIV'];
const POSC = 2, POSC_PLL = 3, SOSC = 4, FRC_PLL = 1;
const usesPll = (s) => s === FRC_PLL || s === POSC_PLL;
const OSCCON = 0xf000, OSCTUN = 0xf010, SYSKEY = 0xf230, KEYS = [0xaa996655, 0x556699aa];
const OSWEN = 1, SOSCEN = 2, SLPEN = 0x10, SLOCK = 0x20, CLKLOCK = 0x80, SOSCRDY = 0x400000;
const OSCCON_BITS = 0x3f1f0793;
/** An oscillator's start, in its periods, and the PLL's lock, in seconds (the data sheet's OS40, OS52). */
const START_PERIODS = 1024, PLL_LOCK = 2e-3;
/** The most the chip runs at, and the PLL's input's range (OS50). */
const MAX_HZ = 80e6, PLL_IN = [4e6, 5e6];
const mhz = (hz) => `${+(hz / 1e6).toFixed(4)} MHz`;

export class Clock {
  constructor(mcu, crystals = CRYSTALS) {
    const { sfrs, config } = mcu;
    this.mcu = mcu;
    this.crystals = crystals;
    const c1 = config.DEVCFG1, c2 = config.DEVCFG2;
    this.fuses = {
      source: c1 & 7, sosc: (c1 >> 5) & 1, posc: ((c1 >> 8) & 3) !== 3, pbdiv: (c1 >> 12) & 3, switching: !((c1 >> 15) & 1),
      idiv: c2 & 7, mult: (c2 >> 4) & 7, odiv: (c2 >> 16) & 7,
    };
    const f = this.fuses;
    const locked = () => {
      if (!this.unlocked) mcu.cpu.say('warning', 'OSCCON, OSCTUN or RSWRST is written with the system locked: ignored (SYSKEY is given 0xAA996655, then 0x556699AA, first)', 'syskey');
      return !this.unlocked;
    };
    this.locked = locked;
    this.con = sfrs.define('OSCCON', OSCCON, {
      reset: (f.odiv << 27) | (1 << 24) | (f.pbdiv << 19) | (f.mult << 16) | (f.source << 12) | (f.source << 8) | (f.sosc << 1),
      bits: OSCCON_BITS, locked, read: (v) => this.read(v), written: (v, old) => this.written(v, old),
    });
    this.tun = sfrs.define('OSCTUN', OSCTUN, { bits: 0x3f, locked, written: () => this.apply() });
    sfrs.define('SYSKEY', SYSKEY, { plain: true, read: () => 0, written: (v) => this.key(v >>> 0) });
    this.listeners = [];
    this.arrive = () => this.switched();
    this.reset();
  }

  /** { before(), after() } around each change of the clocks. */
  onChange(listener) { this.listeners.push(listener); }

  reset() {
    this.unlocked = false;
    this.keyAt = -1;                    // the access that gave the first key: the second is the next one
    this.mcu.cpu.clearClockEvent(this.arrive);
    this.con.value = this.con.reset;
    this.pll = this.fuses;              // the PLL's figures, those OSCCON had when it started
    this.apply();
    this.check();
  }

  get source() { return (this.con.value >> 12) & 7; }
  /** The peripheral clock's cycles of SYSCLK, 1 to 8, and its frequency. */
  get pb() { return 1 << ((this.con.value >> 19) & 3); }
  get pbHz() { return this.hz / this.pb; }
  /** The secondary oscillator runs: enabled, or the system's clock, with a crystal. */
  get soscOn() { return !!this.crystals.sosc && ((this.con.value & SOSCEN) !== 0 || this.source === SOSC); }
  get sleepOnWait() { return (this.con.value & SLPEN) !== 0; }

  /** A source's frequency, 0 when it has none. */
  hzOf(source) {
    const t = (this.tun.value << 26) >> 26, frc = FRC_HZ * (1 + 0.125 * (t < 0 ? t / 32 : t / 31)), posc = (this.fuses.posc && this.crystals.posc) || 0;
    const pll = (hz) => hz * PLL_MULT[this.pll.mult] / ODIV[this.pll.odiv];
    return [frc, pll(frc / 2), posc, pll(posc / PLL_IDIV[this.fuses.idiv]), this.crystals.sosc || 0, LPRC_HZ, frc / 16, frc / ODIV[(this.con.value >> 24) & 7]][source];
  }

  read(v) { return v | (usesPll(this.source) ? SLOCK : 0) | (this.soscOn ? SOSCRDY : 0); }

  /** The clocks from the registers: a source without a frequency, the FRC's (said). */
  apply() {
    let hz = this.hzOf(this.source);
    if (!hz) {
      this.mcu.cpu.say('warning', `the configuration's oscillator, the ${NAMES[this.source]}, has no crystal or is off (POSCMOD): the chip runs from the FRC here`, 'osc-none');
      hz = FRC_HZ;
    }
    const pb = this.pb;
    if (hz === this.hz && pb === this.pbWas) return;
    for (const l of this.listeners) l.before?.();
    this.hz = hz; this.pbWas = pb;
    for (const l of this.listeners) l.after?.();
  }

  /** What is out of the data sheet's limits, said. */
  check() {
    if (this.source === POSC_PLL && this.fuses.posc && this.crystals.posc) {
      const hz = this.crystals.posc / PLL_IDIV[this.fuses.idiv];
      if (hz < PLL_IN[0] || hz > PLL_IN[1]) this.mcu.cpu.say('warning', `the PLL's input is ${mhz(hz)} (FPLLIDIV): the data sheet asks for 4 to 5 MHz`, 'pll-in');
    }
    if (this.hz > MAX_HZ * 1.0001) this.mcu.cpu.say('warning', `the system clock is ${mhz(this.hz)}: the chip's most is 80 MHz`, 'sysclk-max');
  }

  /** SYSKEY: its two keys, one right after the other, unlock; any other value locks. */
  key(v) {
    const { accesses } = this.mcu.sfrs;
    this.unlocked = v === KEYS[1] && this.keyAt === accesses - 1;
    this.keyAt = v === KEYS[0] ? accesses : -1;
  }

  written(v, old) {
    const { cpu } = this.mcu;
    if ((v ^ old) & 0x38070000 && usesPll(this.source)) cpu.say('warning', 'OSCCON\'s PLLMULT or PLLODIV is changed with the PLL in use: it takes them at the next switch to it', 'pll-change');
    if (v & OSWEN && !(old & OSWEN)) this.start((v >> 8) & 7, old);
    else if (old & OSWEN && !(v & OSWEN)) cpu.clearClockEvent(this.arrive);   // (given up)
    this.apply();
  }

  /** OSWEN set: the switch to NOSC's source begins, or not. */
  start(to, old) {
    const { cpu } = this.mcu, off = () => { this.con.value &= ~OSWEN; };
    if (!this.fuses.switching) { off(); cpu.say('warning', 'OSCCON\'s OSWEN is set with the clock switching off (FCKSM): the clock stays', 'fcksm'); return; }
    if (old & CLKLOCK) { off(); cpu.say('warning', 'OSCCON\'s OSWEN is set with the clock locked (CLKLOCK): the clock stays', 'clklock'); return; }
    if (to === this.source) { off(); return; }
    if (usesPll(to) && usesPll(this.source)) { off(); cpu.say('warning', 'a switch from the PLL to the PLL: the chip does not do it, through another source first', 'pll-pll'); return; }
    if (usesPll(to)) this.pll = { mult: (this.con.value >> 16) & 7, odiv: (this.con.value >> 27) & 7 };
    if (!this.hzOf(to)) { cpu.say('warning', `a switch to the ${NAMES[to]}, which has no crystal or is off (POSCMOD): it never ends, OSWEN stays set`, 'osc-dead'); return; }
    let seconds = 0;
    if (to === POSC || to === POSC_PLL) seconds += START_PERIODS / this.crystals.posc;
    if (to === SOSC && !this.soscOn) seconds += START_PERIODS / this.crystals.sosc;
    if (usesPll(to)) seconds += PLL_LOCK;
    cpu.clearClockEvent(this.arrive);
    cpu.addClockEvent(this.arrive, Math.max(1, seconds * this.hz));
  }
  /** The new source is stable: it is the clock. */
  switched() {
    const v = this.con.value;
    this.con.value = (v & ~(0x7000 | OSWEN)) | ((v & 0x700) << 4);
    this.apply();
    this.check();
  }
}
