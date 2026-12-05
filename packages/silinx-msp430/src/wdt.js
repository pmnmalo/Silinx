// silinx-msp430 - the watchdog timer (#6648): the G2553's WDT+ (SLAU144 chapter 10) and the FR2433's WDT_A (SLAU445
// chapter 12). WDTCTL's password (0x5A written, 0x69 read; another a PUC), its counter running from a reset in watchdog
// mode (SMCLK ÷ 32768: a program that neither holds nor clears it is reset about every 32 ms at 1 MHz), WDTCNTCL clearing
// it, WDTHOLD stopping it, WDTTMSEL's interval mode setting WDTIFG (the "watchdog interval timer" interrupt with WDTIE)
// instead of a PUC; its clock (WDTSSEL) and interval (WDTIS).
//
// The G2553's WDTCTL: HOLD 0x80, NMIES 0x40, NMI 0x20, TMSEL 0x10, CNTCL 0x08, SSEL 0x04 (SMCLK, ACLK), IS 0x03 (÷32768,
// ÷8192, ÷512, ÷64). The FR2433's: HOLD 0x80, SSEL 0x60 (SMCLK, ACLK, VLO, VLO), TMSEL 0x10, CNTCL 0x08, IS 0x07 (÷2^31,
// ÷2^27, ÷2^23, ÷2^19, ÷2^15, ÷2^13, ÷2^9, ÷2^6). Not modelled: the G2553's RST/NMI pin function (WDTNMI, WDTNMIES).

const hex = (v) => `0x${v.toString(16).toUpperCase().padStart(4, '0')}`;

export function attachWdt(cpu) {
  const d = cpu.device, x = d.x;
  const RESET = x ? 0x04 : 0x00;
  const w = { low: RESET, event: null };
  const clock = () => (x ? ['SMCLK', 'ACLK', 'VLO', 'VLO'][(w.low >> 5) & 3] : w.low & 0x04 ? 'ACLK' : 'SMCLK');
  const ticker = cpu.clocks.ticker(clock);
  const interval = () => (x ? 2 ** [31, 27, 23, 19, 15, 13, 9, 6][w.low & 7] : [32768, 8192, 512, 64][w.low & 3]);
  const held = () => !!(w.low & 0x80);
  let count = 0;   // (the counter's ticks at the last sync)
  const sync = () => {
    const t = ticker.ticks();
    if (!held()) count += t - w.ticks;
    w.ticks = t;
  };
  const schedule = () => {
    if (w.event) cpu.clearClockEvent(w.event);
    w.event = null;
    if (held()) return;
    const cycles = ticker.cyclesFor(interval() - count);
    if (cycles !== Infinity) w.event = cpu.addClockEvent(expire, cycles);
  };
  const expire = () => {
    w.event = null;
    sync();
    if (count < interval()) { schedule(); return; }
    cpu.sfr.set('WDTIFG');
    if (w.low & 0x10) {
      count -= interval();
      schedule();
    } else cpu.requestReset('the watchdog timer expired (WDTCTL: neither held, WDTHOLD, nor cleared, WDTCNTCL, in time)');
  };
  w.ticks = ticker.ticks();
  cpu.bus.attach(d.wdtctl, {
    read: () => 0x6900 | w.low,
    write: (v, mask) => {
      if (mask !== 0xffff || v >> 8 !== 0x5a) { cpu.requestReset(`WDTCTL written with a wrong password (${hex(v & mask)})`); return; }
      sync();
      w.low = v & 0xf7;   // (WDTCNTCL clears the counter and reads 0)
      if (v & 0x08) count = 0;
      w.ticks = ticker.ticks();
      schedule();
    },
    reset: () => {
      w.low = RESET;
      count = 0;
      w.ticks = ticker.ticks();
      schedule();
    },
  });
  cpu.clocks.onChange(() => { sync(); schedule(); });
  cpu.addInterrupt({ vector: Object.keys(d.interrupts).map(Number).find((v) => d.interrupts[v] === 'watchdog interval timer'),
    pending: () => cpu.sfr.get('WDTIFG') && cpu.sfr.get('WDTIE') && !!(w.low & 0x10), accept: () => cpu.sfr.set('WDTIFG', false) });
  cpu.wdt = w;
  return w;
}
