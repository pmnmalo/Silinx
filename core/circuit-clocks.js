// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The clock sources of a circuit whose simulated time is measured (an oscilloscope, a capacitor, a sensor that keeps
// time): each flips at its own instants of that time, every half period from the start, however late the page moves it
// on; a slow computer runs the whole circuit slower, and its oscilloscope still reads the clock's own frequency.
// (#11090) Isomorphic module: the circuit editor's Try it (web/js/circuit-try.js) uses it.

/** A clock's frequency as it is said: 50 MHz, 32.768 kHz, 0.5 Hz (#11163). */
export function clockText(hz) {
  const [u, f] = hz >= 1e6 ? ['MHz', 1e6] : hz >= 1e3 ? ['kHz', 1e3] : ['Hz', 1];
  return `${Number((hz / f).toPrecision(6))} ${u}`;
}

/** The clocks of a circuit's parts, from the time `now` (ns): [{ id, half (its half period, ns), at (its next flip) }]. */
export const clocksOf = (parts, now = 0) => parts.filter((p) => p.type === 'clock').map((p) => {
  const half = 5e8 / (p.hz || 1);
  return { id: p.id, half, at: now + half };
});

/**
 * The simulation `sim` (core/circuit-sim.js) moved on by `ns`, each of `clocks` flipped at its instants on the way;
 * those of the same instant together, then the circuit run and `ran(result)` called.
 */
export function advanceClocked(sim, clocks, ns, ran = () => {}) {
  const end = sim.time + ns, to = (t) => { if (t > sim.time) sim.advance(t - sim.time); };
  for (;;) {
    const at = Math.min(...clocks.map((c) => c.at));   // (none: Infinity)
    if (!(at <= end)) break;
    to(at);
    for (const c of clocks) if (c.at === at) { sim.set(c.id, !sim.inputs()[c.id]); c.at += c.half; }
    ran(sim.run());
  }
  to(end);
}
