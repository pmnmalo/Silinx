// Silinx - what a circuit's lamps show over a time (#10483): the time each LED, each display's segment, was lit since the
// last reading, as the eye sees it. An LED (a bar's, a shield's) at the share of that time it was lit; a 7-segment
// display's segments by the time any of the display was: a multiplexed display's digit, dark most of the time, as bright as
// one always on, and seen for PERSIST_NS of the circuit's time after it was last lit (the Multi-function Shield's rule,
// #6321). Counted when a level changes (at()), not at every step of the run (#10482).
//
//   const w = new LampWatch(sim);              // sim: createCircuitSim's
//   w.at(sim.time);                            // after a change of its levels
//   w.take(sim.time);                          // { leds, glow, lit }, the count started again
//
// Isomorphic ES module, no DOM.
import { PERSIST_NS } from './circuit-shields.js';

// (0..1) the share of the time from which a lamp counts as lit
const LIT = 0.5;

// the lamps that are a display's segments (a … g, dp, a part package's `D1_a`): [[lamp's index]], a display each
function displaysOf(lamps) {
  const by = new Map();
  lamps.forEach((l, i) => {
    const m = /^(.*_)?(?:[a-g]|dp)$/.exec(l.name ?? '');
    if (!m) return;
    const key = `${l.part}|${m[1] ?? ''}`;
    by.set(key, [...(by.get(key) ?? []), i]);
  });
  return [...by.values()].filter((x) => x.length >= 7);
}

export class LampWatch {
  constructor(sim) {
    this.sim = sim;
    this.lamps = sim.lampList;
    this.now = sim.lampStates();
    this.time = this.from = sim.time;
    this.on = new Float64Array(this.lamps.length);   // (ns) each lamp's time lit since `from`
    this.displays = displaysOf(this.lamps).map((of) => ({ of, on: 0, last: -Infinity, seen: null }));
    this.single = new Set(this.lamps.keys());
    for (const d of this.displays) for (const i of d.of) this.single.delete(i);
  }

  /** The lamps' states read again at `time` (ns), a level having changed: as they were until then, counted. */
  at(time) {
    const dt = time - this.time;
    if (dt > 0) {
      for (let i = 0; i < this.now.length; i++) if (this.now[i] === 'on') this.on[i] += dt;
      for (const d of this.displays) if (d.of.some((i) => this.now[i] === 'on')) { d.on += dt; d.last = time; }
      this.time = time;
    }
    this.now = this.sim.lampStates();
  }

  /**
   * What the lamps showed since the last take, up to `time` (ns): { leds (each part's: 'on', 'off' or 'x', or a list of
   * them, as the circuit's leds()), glow (the same, each 0..1), lit (the ports of those on) }. With no time gone by, as they are now.
   */
  take(time) {
    this.at(time);
    const span = time - this.from, v = Array.from(this.now, (s) => (s === 'on' ? 1 : 0));
    if (span > 0) for (const i of this.single) v[i] = this.on[i] / span;
    for (const d of this.displays) {
      if (d.on > 0) d.seen = d.of.map((i) => this.on[i] / d.on);
      else if (d.of.some((i) => this.now[i] === 'on')) { d.seen = d.of.map((i) => v[i]); d.last = time; }
      const seen = d.seen && time - d.last <= PERSIST_NS ? d.seen : null;
      d.of.forEach((i, k) => { v[i] = seen ? seen[k] : 0; });
      d.on = 0;
    }
    this.on.fill(0);
    this.from = time;
    const leds = {}, glow = {}, lit = [];
    this.lamps.forEach((l, i) => {
      const s = v[i] >= LIT ? 'on' : this.now[i] === 'x' ? 'x' : 'off';
      if (s === 'on') lit.push(l.port);
      if (l.alone) { leds[l.part] = s; glow[l.part] = v[i]; } else { (leds[l.part] ??= []).push(s); (glow[l.part] ??= []).push(v[i]); }
    });
    return { leds, glow, lit };
  }
}
