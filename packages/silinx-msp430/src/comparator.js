// silinx-msp430 - the G2553's Comparator_A+ (#7361, SLAU144 chapter 21: CACTL1, CACTL2, CAPD; SLAS735J tables 12, 17,
// 19 and its electrical characteristics). Its + terminal is CA0, CA1 or CA2 (P2CA4 and P2CA0), its - terminal CA1..CA7
// (P2CA3..P2CA1), on P1.0..P1.7; CAREFx puts an internal reference on one of them instead (CARSEL 0: the + terminal,
// 1: the - one, whatever CAEX): 0.25 VCC, 0.5 VCC or the diode's, at the data sheet's typical values (0.24 VCC,
// 0.48 VCC, 490 mV). With CAON, CAOUT is 1 while the + terminal is above the - one; CAEX exchanges the terminals and
// inverts the output (the same CAOUT, the tie the other way); CASHORT shorts them; CAF's filter delays a change by its
// response time (1.5 µs, else 120 ns: at once). Off (CAON 0), CAOUT is 0. A change of CAOUT: CAIFG on its edge (CAIES
// 0 rising, 1 falling), its interrupt on the Comparator_A+ vector (CAIE; CAIFG cleared as it is taken); CAOUT on P1.3
// (P1DIR, P1SEL and P1SEL2 set) or P1.7 (P1DIR and P1SEL set, P1SEL2 clear); Timer0_A3's CCI1B (a capture's input).
//
// A terminal's voltage: the pin's from outside (cpu.comparator.setInput('P1.1', 1.2), the ADC's own: one voltage a
// pin), else its digital level's (0 or VCC; floating, 0 V). An unconnected terminal (no input, no reference) reads 0 V.
//
// Not modelled: the offset and the hysteresis, the reference's load, the internal resistors' sample and hold beyond
// CASHORT, CAPD's cut of the pins' digital inputs (CAPD kept).

const VCC = 3.3;
const REFS = [null, 0.24 * VCC, 0.48 * VCC, 0.49];
const CAEX = 0x80, CARSEL = 0x40, CAON = 0x08, CAIES = 0x04, CAIE = 0x02, CAIFG = 0x01;
const CASHORT = 0x80, CAF = 0x02, CAOUT = 0x01;
const FILTER = 1.5e-6;

export function attachComparator(cpu) {
  const s = { ctl1: 0, ctl2: 0, capd: 0, out: 0, event: null };
  const pin = (n) => `P1.${n}`;
  const volts = (n) => cpu.adc.voltage(pin(n)) ?? (cpu.ports.level(pin(n)) ?? 0) * VCC;
  // the + and - terminals' voltages (an unconnected one 0 V)
  const terminals = () => {
    const plus = ((s.ctl2 >> 5) & 2) | ((s.ctl2 >> 2) & 1), minus = (s.ctl2 >> 3) & 7;
    let p = plus ? volts(plus - 1) : 0, m = minus ? volts(minus) : 0;
    const ref = REFS[(s.ctl1 >> 4) & 3];
    if (ref !== null) { if (s.ctl1 & CARSEL) m = ref; else p = ref; }
    if (s.ctl2 & CASHORT) m = p;
    return [p, m];
  };
  const target = () => {
    if (!(s.ctl1 & CAON)) return 0;
    const [p, m] = terminals();
    return s.ctl1 & CAEX ? (p >= m ? 1 : 0) : (p > m ? 1 : 0);
  };
  // CAOUT's new level: its edge's flag, its pins, the timer's capture input
  const set = (v) => {
    if (v === s.out) return;
    s.out = v;
    if (v === (s.ctl1 & CAIES ? 0 : 1)) s.ctl1 |= CAIFG;
    cpu.ports.drive('CAOUT', v);
    cpu.timers[0].input(1, 'B', v);
  };
  // the comparator again: its output at once, or after the filter's time (CAF)
  const update = () => {
    if (!(s.ctl2 & CAF) || !(s.ctl1 & CAON)) { if (s.event) cpu.clearClockEvent(s.event); s.event = null; set(target()); return; }
    if (s.event || target() === s.out) return;
    s.event = cpu.addClockEvent(() => { s.event = null; set(target()); }, Math.max(1, Math.round(FILTER * cpu.clocks.freq('MCLK'))));
  };
  cpu.bus.attach(0x0059, { size: 1, read: () => s.ctl1, write: (v) => { s.ctl1 = v; update(); },
    reset: () => { if (s.event) cpu.clearClockEvent(s.event); Object.assign(s, { ctl1: 0, ctl2: 0, capd: 0, event: null }); set(0); s.ctl1 = 0; } });   // (CAIFG too)
  cpu.bus.attach(0x005a, { size: 1, read: () => (s.ctl2 & 0xfe) | s.out, write: (v) => { s.ctl2 = v & 0xfe; update(); } });
  cpu.bus.attach(0x005b, { size: 1, read: () => s.capd, write: (v) => { s.capd = v; } });
  const vector = Object.keys(cpu.device.interrupts).map(Number).find((v) => cpu.device.interrupts[v] === 'Comparator_A+');
  cpu.addInterrupt({ vector, pending: () => (s.ctl1 & (CAIE | CAIFG)) === (CAIE | CAIFG), accept: () => { s.ctl1 &= ~CAIFG; } });
  // (its inputs' changes: a voltage from outside, a pin's level)
  cpu.adc.onInput(() => update());
  cpu.ports.onLevel(() => update());
  const api = {
    /** CAOUT now. */
    get out() { return s.out; },
    /** A pin's voltage (CA0..CA7: P1.0..P1.7) from outside: the ADC's too. */
    setInput(p, v) { cpu.adc.setInput(p, v); },
  };
  cpu.comparator = api;
  return api;
}
