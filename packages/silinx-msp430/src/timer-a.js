// silinx-msp430 - Timer_A (#6648, SLAU144 chapter 12, SLAU445 chapter 13): the G2553's Timer0_A3 and Timer1_A3, the
// FR2433's Timer0_A3, Timer1_A3, Timer2_A2 and Timer3_A2. TAxCTL (its clock, ACLK or SMCLK, TASSEL; its dividers, ID and
// the FR2433's TAxEX0 IDEX; its mode, MC: stop, up to TAxCCR0, continuous, up/down; TACLR; TAIE, TAIFG), TAxR, each
// capture/compare unit's TAxCCTLn and TAxCCRn: compare (CCIFG when TAxR reaches TAxCCRn, the output unit's eight
// modes, OUTMOD, on its pins: PWM) or capture (TAxR copied on the input's edges, CM, from a pin's CCIxA / CCIxB or from
// GND / VCC, CCIS; COV on an overrun); the interrupts: TAxCCR0's of its own, the others' and TAIFG's through TAxIV.
//
// The timer counts its clock's ticks (clocks.js) only when the program reads it or at its next event (a compare, its
// period's end), so a timer costs nothing between them. Not modelled: TACLK and INCLK (TASSEL 0 and 3: the timer stays
// still, said once), SCS's synchronisation (a capture takes TAxR at once), the compare latch's update rules beyond
// "TAxCCRn written takes effect at once".

const TIMERS = {
  // name, base, units, its interrupts' vectors (TAxCCR0; the others), TAxIV's address and its TAIFG value
  G2553: [
    { i: 0, base: 0x0160, units: 3, iv: 0x012e, taifg: 0x0a },
    { i: 1, base: 0x0180, units: 3, iv: 0x011e, taifg: 0x0a },
  ],
  FR2433: [
    { i: 0, base: 0x0380, units: 3, iv: 0x03ae, taifg: 0x0e, ex0: 0x03a0 },
    { i: 1, base: 0x03c0, units: 3, iv: 0x03ee, taifg: 0x0e, ex0: 0x03e0 },
    { i: 2, base: 0x0400, units: 2, iv: 0x042e, taifg: 0x0e, ex0: 0x0420 },
    { i: 3, base: 0x0440, units: 2, iv: 0x046e, taifg: 0x0e, ex0: 0x0460 },
  ],
};
const TAIFG = 0x0001, TAIE = 0x0002, TACLR = 0x0004;
const CCIFG = 0x0001, COV = 0x0002, OUT = 0x0004, CCI = 0x0008, CCIE = 0x0010, CAP = 0x0100;

function timerA(cpu, t) {
  const d = cpu.device, name = `Timer${t.i}_A${t.units}`, units = [...Array(t.units).keys()];
  const vectors = Object.keys(d.interrupts).map(Number).filter((v) => d.interrupts[v].startsWith(name)).sort((a, b) => b - a);
  const s = { ctl: 0, r: 0, phase: 0, ex0: 0, cctl: units.map(() => 0), ccr: units.map(() => 0), out: units.map(() => 0), pre: 0, ticks: 0, event: null };
  const clock = () => [null, 'ACLK', 'SMCLK', null][(s.ctl >> 8) & 3];
  const ticker = cpu.clocks.ticker(() => clock() ?? 'none');
  const div = () => (1 << ((s.ctl >> 6) & 3)) * ((s.ex0 & 7) + 1);
  const mode = () => (s.ctl >> 4) & 3;
  // the counting's period in counts (its phases: up and continuous 0..top, up/down 0..top..1) and the count at a phase
  const top = () => (mode() === 2 ? 0xffff : s.ccr[0]);
  const period = () => (mode() === 3 ? 2 * top() : top() + 1);
  const countAt = (p) => (mode() === 3 && p > top() ? period() - p : p);
  const phaseOf = (r, up = true) => (mode() === 3 && !up && r > 0 ? period() - r : r);
  const pinName = (n) => `TA${t.i}.${n}`;
  const setOut = (n, v) => {
    if (s.out[n] === v) return;
    s.out[n] = v;
    cpu.ports?.drive(pinName(n), v);
  };
  // the output unit n at an EQUn (first) or EQU0 (second) event, its OUTMOD's action (SLAU144 table 12-2)
  const act = (n, second) => {
    const m = (s.cctl[n] >> 5) & 7;
    if (!m || s.cctl[n] & CAP) return;
    const a = second ? [null, null, 0, 0, null, null, 1, 1][m] : [null, 1, 'toggle', 1, 'toggle', 0, 'toggle', 0][m];
    if (a !== null && a !== undefined) setOut(n, a === 'toggle' ? s.out[n] ^ 1 : a);
  };
  // arriving at phase p: TAIFG at the period's start, each compare unit's EQU at its count
  const arrive = (p) => {
    const r = countAt(p);
    if (p === 0) s.ctl |= TAIFG;
    for (const n of units) if (!(s.cctl[n] & CAP) && s.ccr[n] === r && r <= top()) { s.cctl[n] |= CCIFG; act(n, false); }
    if (r === s.ccr[0]) for (const n of units) if (n) act(n, true);
  };
  // the counts to the next phase where something happens
  const nextEvent = () => {
    const P = period(), p = s.phase;
    let best = P - p;   // (the period's end: phase 0 again)
    for (const n of units) {
      const v = s.ccr[n];
      if (s.cctl[n] & CAP || v > top()) continue;
      for (const q of mode() === 3 ? [v, P - v] : [v]) { const dd = (q - p + P) % P; if (dd > 0 && dd < best) best = dd; }
    }
    return best;
  };
  const running = () => mode() !== 0 && clock() && !(mode() !== 2 && top() === 0);
  const advance = (n) => {
    while (n > 0) {
      // (up mode with TAxR above a new TAxCCR0: it rolls to zero, SLAU144 section 12.2.3)
      if (mode() === 1 && s.phase > top()) { s.phase = 0; n--; arrive(0); continue; }
      const dd = nextEvent(), step = Math.min(dd, n);
      s.phase = (s.phase + step) % period();
      n -= step;
      if (step === dd) arrive(s.phase);
    }
    s.r = countAt(s.phase);
  };
  const sync = () => {
    const now = ticker.ticks();
    if (running()) {
      const total = s.pre + now - s.ticks, n = Math.floor(total / div());
      s.pre = total - n * div();
      advance(n);
    }
    s.ticks = now;
  };
  const schedule = () => {
    if (s.event) cpu.clearClockEvent(s.event);
    s.event = null;
    if (!running()) return;
    const cycles = ticker.cyclesFor(Math.max(1, (mode() === 1 && s.phase > top() ? 1 : nextEvent()) * div() - s.pre));
    if (cycles !== Infinity) s.event = cpu.addClockEvent(() => { s.event = null; sync(); schedule(); }, cycles);
  };
  // a register's change: the timer brought up to now first, then the change, then its next event
  const change = (fn) => { sync(); const up = mode() !== 3 || s.phase <= top(); fn(); s.phase = phaseOf(s.r, up); schedule(); };
  const capture = (n) => {
    sync();
    s.ccr[n] = s.r;
    s.cctl[n] |= s.cctl[n] & CCIFG ? CCIFG | COV : CCIFG;
  };
  // a capture input's edge (CM: 1 rising, 2 falling, 3 both)
  const edge = (n, level) => {
    const c = s.cctl[n];
    s.cctl[n] = level ? c | CCI : c & ~CCI;
    const cm = c >> 14;
    if (c & CAP && (cm === 3 || cm === (level ? 1 : 2))) capture(n);
  };
  const word = (addr, read, write, reset) => cpu.bus.attach(addr, { read, write: (v, mask) => change(() => write(v, mask)), reset });
  const merge = (old, v, mask) => (old & ~mask) | (v & mask);
  let warned = false;
  word(t.base, () => s.ctl & ~TACLR, (v, mask) => {
    s.ctl = merge(s.ctl, v, mask) & 0x03f7;
    if (v & mask & TACLR) { s.r = 0; s.pre = 0; s.phase = 0; }
    if (mode() && !clock() && !warned) { warned = true; cpu.bus.say(`ta${t.i}clk`, `${name}'s clock TASSEL ${(s.ctl >> 8) & 3} (TACLK or INCLK, an outside clock) is not modelled: the timer stays still`); }
  }, () => { s.ctl = 0; });
  word(t.base + 0x10, () => { sync(); return s.r; }, (v, mask) => { s.r = merge(s.r, v, mask); }, () => { s.r = 0; s.phase = 0; s.pre = 0; });
  for (const n of units) {
    word(t.base + 2 + 2 * n, () => s.cctl[n], (v, mask) => {
      const was = s.cctl[n], ccis = (was >> 12) & 3;
      s.cctl[n] = merge(was, v, mask) & ~CCI | (was & CCI);
      if (!(s.cctl[n] & 0x00e0)) setOut(n, (s.cctl[n] & OUT) >> 2);   // (OUTMOD 0: the OUT bit)
      // (CCIS switched between GND and VCC: the program's own capture edge)
      const now = (s.cctl[n] >> 12) & 3;
      if (now !== ccis && now >= 2) edge(n, now === 3 ? 1 : 0);
    }, () => { s.cctl[n] = 0; setOut(n, 0); });
    word(t.base + 0x12 + 2 * n, () => s.ccr[n], (v, mask) => { s.ccr[n] = merge(s.ccr[n], v, mask); }, () => { s.ccr[n] = 0; });
  }
  if (t.ex0) word(t.ex0, () => s.ex0, (v, mask) => { s.ex0 = merge(s.ex0, v, mask) & 7; }, () => { s.ex0 = 0; });
  // TAxIV: the highest priority pending interrupt of the shared vector (CCR1 2, CCR2 4, TAIFG), its flag cleared
  cpu.bus.attach(t.iv, {
    read: () => {
      sync();
      for (const n of units) if (n && s.cctl[n] & CCIE && s.cctl[n] & CCIFG) { s.cctl[n] &= ~CCIFG; return 2 * n; }
      if (s.ctl & TAIE && s.ctl & TAIFG) { s.ctl &= ~TAIFG; return t.taifg; }
      return 0;
    },
    write: () => { for (const n of units) if (n) s.cctl[n] &= ~CCIFG; s.ctl &= ~TAIFG; },
  });
  cpu.addInterrupt({ vector: vectors[0], pending: () => !!(s.cctl[0] & CCIE && s.cctl[0] & CCIFG), accept: () => { s.cctl[0] &= ~CCIFG; } });
  cpu.addInterrupt({ vector: vectors[1], pending: () => units.some((n) => n && s.cctl[n] & CCIE && s.cctl[n] & CCIFG) || !!(s.ctl & TAIE && s.ctl & TAIFG) });
  cpu.ports?.onLevel((pin, level) => {
    const f = cpu.ports.selected(pin);
    const m = f && /^TA(\d)\.CCI(\d)([AB])$/.exec(f);
    if (m && +m[1] === t.i && +m[2] < t.units && ((s.cctl[+m[2]] >> 12) & 3) === (m[3] === 'A' ? 0 : 1)) edge(+m[2], level ?? 0);
  });
  cpu.clocks.onChange(() => { sync(); schedule(); });
  const api = {
    name,
    /** Its count now, and its outputs' levels (the output units'). */
    get count() { sync(); return s.r; },
    get outputs() { return [...s.out]; },
    /** An internal capture input's level (the G2553's CAOUT on Timer0_A3's CCI1B, #7361): unit n's input A or B, an
     *  edge captured when CCIS selects it. */
    input(n, which, level) { if (n < t.units && ((s.cctl[n] >> 12) & 3) === (which === 'A' ? 0 : 1)) edge(n, level); },
    reset() { if (s.event) cpu.clearClockEvent(s.event); s.event = null; s.ticks = ticker.ticks(); },
  };
  return api;
}

export function attachTimers(cpu) {
  cpu.timers = TIMERS[cpu.device.x ? 'FR2433' : 'G2553'].map((t) => timerA(cpu, t));
  return cpu.timers;
}
