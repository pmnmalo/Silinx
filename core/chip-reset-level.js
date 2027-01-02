// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The level of a reset that the check of the reset (core/chip-reset.js) did not have to find, since no register needs its
// initial value (#12265): `q <= d` takes its value from an input, reset or not. A Tiny Tapeout project still puts such an input on the
// reset pin, and at the wrong level the chip never leaves its reset; its name does not say the level (an active-low `reset`).
// So the design is simulated with the input held at each level, the other inputs at random values that change at each clock cycle, from
// several power-ups: a register held at one value in all of them is one that level sets. A level is the reset's when it
// sets all the registers the other does, and more. Else it is not known, and nothing is said. Isomorphic (no DOM, no Node APIs).
//
//   resetLevels(design, { budget }) = [{ name, high }] of the one-bit inputs named as a reset, those whose level is found
import { copyOf, numbers, powerUp, registersOf, same } from './chip-reset.js';
import { Simulator } from './simulator.js';
import * as V from './values.js';

const CYCLES = 40, LAST = 8;    // the clock cycles held, as the check's; the last ones looked at
const RUNS = 6, TRIES = 16;     // the power-ups, and those tried at most (an index out of its bounds stops one)
const INPUTS = 8, BUDGET_MS = 5000;
const NAMED = /rst|reset|clr|clear/i;

export function resetLevels(design, { budget = BUDGET_MS } = {}) {
  const { state, procs, inputs, clocks } = registersOf(design), until = Date.now() + budget;
  const free = inputs.filter(s => !clocks.includes(s) && s.t.kind === 'logic'), named = free.filter(s => s.t.w === 1 && NAMED.test(s.name)).slice(0, INPUTS);
  if (!clocks.length || !state.length || !named.length) return [];

  /** The registers' values in the last cycles of a run from a power-up, `sig` held at `level`; null: the run stopped. */
  const run = (sig, level, seed, flip) => {
    const sim = new Simulator(design, { maxWaveEvents: 0 }), next = numbers(seed), seen = [];
    const set = (s, v) => sim.setSignal(s, V.withSign(V.mk(s.t.w, v), s.t.s));
    const draw = s => { let v = 0n; for (let i = 0; i < s.t.w; i += 32) v = (v << 32n) | BigInt(next()); return v & ((1n << BigInt(s.t.w)) - 1n); };
    const others = () => free.forEach(s => { if (s !== sig) set(s, draw(s)); });
    let t = 0;
    const step = f => { t += 1000; sim.at(t, f); sim.run(t); };
    for (const s of inputs) set(s, 0n);
    set(sig, level ? 0n : 1n);   // (the other level first: an asynchronous reset acts on its edge)
    sim.run(0);
    step(() => {
      for (const r of state) {
        const f = r.sig ? null : sim.frameOf(r.p), v = powerUp(r.t, r.sig ? r.sig.val : f?.[r.i], next, flip);
        if (r.sig) sim.deposit(r.sig, v, procs); else if (f) f[r.i] = v;
      }
      set(sig, level ? 1n : 0n);
      others();
    });
    for (let i = 0; i < CYCLES && !sim.finished; i++) {
      step(() => clocks.forEach(c => set(c, 1n)));
      step(() => { clocks.forEach(c => set(c, 0n)); others(); });
      if (i >= CYCLES - LAST) seen.push(state.map(r => copyOf(r.sig ? r.sig.val : sim.frameOf(r.p)?.[r.i])));
    }
    return sim.finished ? null : seen;
  };
  /** The registers (their places in `state`) that `sig` at `level` holds at one value, whatever the rest; null: not known. */
  const held = (sig, level) => {
    let first = null, good = 0;
    const still = new Set(state.keys());
    for (let k = 1; k <= TRIES && good < RUNS; k++) {
      if (Date.now() > until) return null;
      const seen = run(sig, level, ((k + 1) >> 1) * 7919, k % 2 === 0);
      if (!seen) continue;
      good++;
      first ||= seen[0];
      for (const i of still) if (!seen.every(v => same(v[i], first[i]))) still.delete(i);
    }
    return good < RUNS ? null : still;
  };

  const levels = [];
  for (const sig of named) {
    const high = held(sig, true), low = high && held(sig, false);
    if (!low || high.size === low.size) continue;
    const [more, less] = high.size > low.size ? [high, low] : [low, high];
    if ([...less].every(i => more.has(i))) levels.push({ name: sig.name, high: more === high });
  }
  new Simulator(design, { maxWaveEvents: 0 });   // (the design's signals at their initial values again)
  return levels;
}
