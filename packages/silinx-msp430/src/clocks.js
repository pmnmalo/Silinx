// silinx-msp430 - the clocks (#6648): the G2553's Basic Clock Module+ (SLAU144 chapter 5: the DCO, LFXT1 with the
// LaunchPad's 32768 Hz crystal, the VLO; MCLK, SMCLK and ACLK with their dividers) and the FR2433's Clock System
// (SLAU445 chapter 3: the DCO locked by the FLL to XT1 or REFO, both 32768 Hz; DCOCLKDIV, MCLK, SMCLK, ACLK), and the
// low-power modes' clocks off (SCG1 SMCLK, OSCOFF ACLK).
//
// The CPU counts MCLK cycles (cpu.cycles); a peripheral clocked by another clock counts its ticks with a ticker: the
// cycles that passed, at the clocks' frequencies then (a change of a clock's frequency, or of the SR's bits that stop
// one, syncs every ticker first). cpu.clocks.seconds() is the time since the power-on.
//
//   const t = cpu.clocks.ticker(() => 'SMCLK')    t.ticks() the ticks so far; t.cyclesFor(n) MCLK cycles to n more
//   cpu.clocks.onChange(fn)                       fn() after a clock's frequency changed (a peripheral reschedules)
//
// Not modelled: the DCO's spread from chip to chip and its drift with temperature and supply (a setting gives one
// frequency: the calibration constants' exactly, others by the data sheet's typical steps), the FLL's settling (it
// locks at once), the oscillators' start-up (the crystal oscillates once the program clears OFIFG; with no crystal,
// cpu.crystal false, the G2553's LFXT1 never does: OFIFG set again after each clear), the FR2433's XT1 fault (its
// REFO, the same 32768 Hz, taken).

import { OSCOFF, SCG1, CPUOFF, SCG0 } from './devices.js';

const CRYSTAL = 32768, VLO = 12000, REFO = 32768;
const STOPS = CPUOFF | SCG0 | SCG1 | OSCOFF;
/** The G2553's DCO calibration constants in its information memory's segment A (SLAS735J's TLV: 0x10F8 CALDCO_16MHZ …
 *  0x10FF CALBC1_1MHZ), a chip's tested values (BCSCTL1, DCOCTL), and their frequencies. */
export const G2553_CALIBRATION = [
  { mhz: 16, bcsctl1: 0x8f, dcoctl: 0x95, at: 0x10f8 },
  { mhz: 12, bcsctl1: 0x8e, dcoctl: 0x9a, at: 0x10fa },
  { mhz: 8, bcsctl1: 0x8d, dcoctl: 0x93, at: 0x10fc },
  { mhz: 1, bcsctl1: 0x86, dcoctl: 0xb6, at: 0x10fe },
];
// (SLAS735J's typical steps, RSEL ×1.35 and DCO ×1.08, anchored at the 1 MHz calibration's RSEL 6, DCO 5 + MOD 22/32)
export const g2553Dco = (bcsctl1, dcoctl) => {
  const cal = G2553_CALIBRATION.find((c) => (c.bcsctl1 & 0x0f) === (bcsctl1 & 0x0f) && c.dcoctl === dcoctl);
  if (cal) return cal.mhz * 1e6;
  const rsel = bcsctl1 & 0x0f, dco = dcoctl >> 5, mod = dcoctl & 0x1f;
  return 1e6 * 1.35 ** (rsel - 6) * 1.08 ** (dco + mod / 32 - (5 + 22 / 32));
};

/** The G2553's Basic Clock Module+ registers (DCOCTL, BCSCTL1..3): the frequencies they give. */
function basicClock(cpu, set) {
  const RESET = { dcoctl: 0x60, bcsctl1: 0x87, bcsctl2: 0x00, bcsctl3: 0x05 };
  const r = { ...RESET };
  const reg = (addr, key, read = () => r[key], mask = 0xff) => cpu.bus.attach(addr, {
    size: 1, read, write: (v) => set(() => { r[key] = v & mask; }), reset: () => { r[key] = RESET[key]; },
  });
  reg(0x56, 'dcoctl');
  reg(0x57, 'bcsctl1');
  reg(0x58, 'bcsctl2');
  // (BCSCTL3's LFXT1OF, bit 0, clear: the crystal oscillates; XT2OF, bit 1: the device has no XT2)
  // (LFXT1 in its crystal's mode with no crystal: its fault, LFXT1OF; the VLO with LFXT1S 2)
  const fault = () => !cpu.crystal && ((r.bcsctl3 >> 4) & 3) !== 2;
  reg(0x53, 'bcsctl3', () => (r.bcsctl3 & 0xfc) | 0x02 | (fault() ? 1 : 0), 0xfc);
  const lfxt1 = () => (((r.bcsctl3 >> 4) & 3) === 2 ? VLO : fault() ? 0 : CRYSTAL);
  const dco = () => g2553Dco(r.bcsctl1, r.dcoctl);
  return {
    MCLK: () => ((r.bcsctl2 >> 6) >= 2 ? lfxt1() : dco()) / (1 << ((r.bcsctl2 >> 4) & 3)),
    SMCLK: () => (r.bcsctl2 & 0x08 ? lfxt1() : dco()) / (1 << ((r.bcsctl2 >> 1) & 3)),
    ACLK: () => lfxt1() / (1 << ((r.bcsctl1 >> 4) & 3)),
    DCO: dco,
    fault,
  };
}

/** The FR2433's Clock System registers (CSCTL0..8): the frequencies they give, the FLL locked. */
function clockSystem(cpu, set) {
  const RESET = [0x0000, 0x0033, 0x101f, 0x0000, 0x0100, 0x1000, 0x0000, 0x0000, 0x0000];
  const MASK = [0x3fff, 0x00ff, 0x73ff, 0x00b7, 0x0307, 0x1137, 0x00ff, 0x00ff, 0x0002];
  const r = [...RESET];
  RESET.forEach((v, i) => cpu.bus.attach(0x0180 + 2 * i, {
    read: () => r[i],
    write: (w, mask) => set(() => { r[i] = ((r[i] & ~mask) | (w & mask)) & MASK[i]; }),
    reset: () => { r[i] = RESET[i]; },
  }));
  const refDiv = [1, 32, 64, 128, 256, 512, 640, 768];
  // (the FLL's reference, XT1 (the LaunchPad's 32768 Hz crystal) or REFO, both 32768 Hz)
  const dcoclkdiv = () => (REFO / refDiv[r[3] & 7]) * ((r[2] & 0x3ff) + 1);
  const mclk = () => [dcoclkdiv(), REFO, CRYSTAL, VLO][r[4] & 3] / (1 << (r[5] & 7));
  return {
    MCLK: mclk,
    SMCLK: () => (r[5] & 0x100 ? 0 : mclk() / (1 << ((r[5] >> 4) & 3))),
    ACLK: () => [CRYSTAL, REFO, VLO, REFO][(r[4] >> 8) & 3],
    DCO: () => dcoclkdiv() * (1 << ((r[2] >> 12) & 7)),
  };
}

export function attachClocks(cpu) {
  const tickers = new Set(), listeners = [];
  let base = { cycles: 0, seconds: 0 }, stops = 0;
  const syncAll = () => { for (const t of tickers) t.sync(); };
  const NAMES = ['MCLK', 'SMCLK', 'ACLK'];
  // a register's write that may change a frequency: the tickers synced at the old ones, then told
  const set = (change) => {
    const before = NAMES.map((n) => src[n]());
    syncAll();
    base = { cycles: cpu.cycles, seconds: clocks.seconds() };
    change();
    if (NAMES.some((n, i) => src[n]() !== before[i])) for (const fn of listeners) fn();
  };
  const src = cpu.device.x ? clockSystem(cpu, set) : basicClock(cpu, set);
  const clocks = {
    /** A clock's frequency now (Hz): MCLK, SMCLK, ACLK, DCO, VLO, REFO; 0 while the SR's bits stop it. */
    freq(name) {
      if (name === 'VLO') return VLO;
      if (name === 'REFO') return REFO;
      if (name === 'SMCLK' && stops & SCG1) return 0;
      if (name === 'ACLK' && stops & OSCOFF) return 0;
      if (name === 'ACLK' && src.fault?.()) cpu.bus.say('lfxt1', 'ACLK has no clock: LFXT1 is in its crystal\'s mode (BCSCTL3\'s LFXT1S 0) and no crystal is connected (the VLO: LFXT1S_2)');
      return src[name]?.() ?? 0;
    },
    /** The time since the power-on (s), the MCLK cycles at their frequencies. */
    seconds: () => base.seconds + (cpu.cycles - base.cycles) / src.MCLK(),
    /** The time (s) of an MCLK cycle not before the clocks' last change (a clock event's, run at the end of the
     *  instruction under way: its own time, #7360). */
    secondsAt: (cycles) => base.seconds + (Math.max(cycles, base.cycles) - base.cycles) / src.MCLK(),
    /** A counter of a clock's ticks (name() the clock's name, read at each use). */
    ticker(name) {
      const t = {
        last: cpu.cycles, count: 0,
        sync() {
          const f = clocks.freq(name());
          if (f) t.count += ((cpu.cycles - t.last) * f) / src.MCLK();
          t.last = cpu.cycles;
          return t.count;
        },
        /** The whole ticks so far (since the ticker's start or its last reset). */
        ticks: () => Math.floor(t.sync() + 1e-6),
        /** The MCLK cycles to n more whole ticks (Infinity while its clock is stopped). */
        cyclesFor(n) {
          const f = clocks.freq(name());
          if (!f) return Infinity;
          const need = Math.floor(t.sync() + 1e-6) + n - t.count;
          return Math.max(1, Math.ceil((need * src.MCLK()) / f - 1e-6));
        },
        reset() { t.sync(); t.count = 0; },
      };
      tickers.add(t);
      return t;
    },
    onChange(fn) { listeners.push(fn); },
    /** Whether the G2553's LFXT1 has no crystal while in its crystal's mode (OFIFG stays set). */
    lfxt1Fault: () => !!src.fault?.(),
    /** The SR's bits that stop clocks, checked after each of the CPU's steps: a change syncs the tickers, then tells. */
    checkStops() {
      const now = cpu.r[2] & STOPS;
      if (now === stops) return;
      syncAll();
      stops = now;
      for (const fn of listeners) fn();
    },
    /** A reset's: the clocks' registers are reset (the bus's), the time goes on (from 0 after a power-on). */
    restart(powerOn) {
      syncAll();
      stops = cpu.r[2] & STOPS;
      base = { cycles: cpu.cycles, seconds: powerOn ? 0 : clocks.seconds() };
    },
  };
  cpu.clocks = clocks;
  // the G2553's calibration constants, in its information memory as TI's test writes them (an erase keeps them: a
  // programmer erases the main memory, not segment A)
  if (!cpu.device.x) {
    const erase = cpu.bus.erase.bind(cpu.bus);
    cpu.bus.erase = () => {
      erase();
      for (const c of G2553_CALIBRATION) { cpu.bus.mem[c.at] = c.dcoctl; cpu.bus.mem[c.at + 1] = c.bcsctl1; }
    };
    cpu.bus.erase();
  }
  return clocks;
}
