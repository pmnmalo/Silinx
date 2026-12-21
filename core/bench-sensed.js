// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a bench's parts sense while its Try it runs (#9270, web/js/circuit-try-bench.js): a potentiometer's position, an
// LDR's light, a thermistor's or a sensor's temperature, a generator's duty cycle, a distance, each its value set in the
// run since it started, else its saved one. Kept here as it is set, not read back from the run: a click steps from the one
// before it, paused too, when the run sends no state.
import { partDefOf } from './circuit-parts.js';
import { LM75_TEMP } from './circuit-lm75.js';

/** A part's saved sensed value (`prop`: its `sense`'s; a part package's potentiometer's in `sensed`, #6513), else its default. */
export const savedSense = (p, prop) => p?.sensed?.[prop] ?? p?.[prop] ?? partDefOf(p)?.sense?.find((x) => x.prop === prop)?.default;

/** The values set in a run: set(id, prop, v), setTemp(id, t) (an LM75's, °C, in its range), value(p, prop) (the part p's
 *  now), over(states) (the run's states of its devices, { id: state }, or null, with the values set since), clear() (a new
 *  run: the saved ones again). */
export function createSensed() {
  const held = new Map();   // part id → { prop: value }
  const set = (id, prop, v) => { held.set(id, { ...held.get(id), [prop]: v }); };
  return {
    set,
    setTemp: (id, t) => set(id, 'temp', Math.min(LM75_TEMP.max, Math.max(LM75_TEMP.min, t))),
    value: (p, prop) => held.get(p?.id)?.[prop] ?? savedSense(p, prop),
    over: (states) => states && Object.fromEntries(Object.entries(states).map(([id, s]) => [id, held.has(id) ? { ...s, ...held.get(id) } : s])),
    clear: () => held.clear(),
  };
}
