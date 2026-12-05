// silinx-msp430 - the FR2433's real-time clock counter (#6648, SLAU445 chapter 15): RTCCTL (its clock, RTCSS: SMCLK,
// XT1CLK (the LaunchPad's 32768 Hz crystal) or VLOCLK; its predivider, RTCPS; RTCSR clearing the counter; RTCIE,
// RTCIFG), RTCMOD, RTCCNT and RTCIV: the 16-bit counter counts its clock's divided ticks up to RTCMOD, then starts again
// from 0 and sets RTCIFG (its interrupt with RTCIE; RTCIV's read, 2, clears it). A counter that costs nothing between
// its periods' ends (its ticks counted from the clocks', clocks.js).

const PS = [1, 10, 100, 1000, 16, 64, 256, 1024];

export function attachRtc(cpu) {
  const s = { ctl: 0, mod: 0xffff, cnt: 0, pre: 0, ticks: 0, event: null };
  const clock = () => [null, 'SMCLK', 'ACLK', 'VLO'][(s.ctl >> 12) & 3];
  const ticker = cpu.clocks.ticker(() => clock() ?? 'none');
  const div = () => PS[(s.ctl >> 8) & 7];
  const sync = () => {
    const now = ticker.ticks();
    if (clock()) {
      const total = s.pre + now - s.ticks, n = Math.floor(total / div());
      s.pre = total - n * div();
      // (counting 0..RTCMOD: each period's end sets RTCIFG)
      const period = s.mod + 1, ends = Math.floor((s.cnt + n) / period);
      if (ends) s.ctl |= 1;
      s.cnt = (s.cnt + n) % period;
    }
    s.ticks = now;
  };
  const schedule = () => {
    if (s.event) cpu.clearClockEvent(s.event);
    s.event = null;
    if (!clock()) return;
    const cycles = ticker.cyclesFor(Math.max(1, (s.mod + 1 - s.cnt) * div() - s.pre));
    if (cycles !== Infinity) s.event = cpu.addClockEvent(() => { s.event = null; sync(); schedule(); }, cycles);
  };
  const reg = (addr, read, write, reset) => cpu.bus.attach(addr, { read, write: (v, mask) => { sync(); write(v, mask); schedule(); }, reset });
  const merge = (old, v, mask) => (old & ~mask) | (v & mask);
  reg(0x0300, () => s.ctl, (v, mask) => {
    s.ctl = merge(s.ctl, v, mask) & 0x3703;
    if (v & mask & 0x40) { s.cnt = 0; s.pre = 0; }
  }, () => { s.ctl = 0; s.cnt = 0; s.pre = 0; s.mod = 0xffff; });
  reg(0x0304, () => { sync(); if ((s.ctl & 3) === 3) { s.ctl &= ~1; return 2; } return 0; }, () => {});
  reg(0x0308, () => s.mod, (v, mask) => { s.mod = merge(s.mod, v, mask); });
  reg(0x030c, () => { sync(); return s.cnt; }, () => {});
  const vector = Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === 'RTC');
  cpu.addInterrupt({ vector, pending: () => (s.ctl & 3) === 3 });
  cpu.clocks.onChange(() => { sync(); schedule(); });
  const api = { get count() { sync(); return s.cnt; }, reset() { if (s.event) cpu.clearClockEvent(s.event); s.event = null; s.ticks = ticker.ticks(); } };
  cpu.rtc = api;
  return api;
}
