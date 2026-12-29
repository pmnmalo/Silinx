// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The logic analyzer's settings of a device as they are stored (#3176, #11281): on the bench's FPGA (`capture`, beside its
// constraints: core/bench-doc.js), alone or of several; in silinx.json in a project of before. Isomorphic module.
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** Whether `v` is a list of texts. */
export const texts = v => Array.isArray(v) && v.every(x => typeof x === 'string');
const whole = v => Number.isInteger(v) && v >= 0;
const word = v => typeof v === 'string' && /^\w+$/.test(v);
const optional = (v, is) => v == null || is(v);
/** The logic analyzer's settings (`capture`, core/ila-insert.js) of a description or a bench from outside, or null when they are not
 *  in its shape (#9331): the signals' names and values are checked against the design when it is implemented; the board
 *  clock's pin and names are words, as they are written in the constraints. */
export function captureOf(v) {
  const bc = v?.boardClock, t = v?.trigger;
  return isObject(v) && texts(v.probes) && optional(v.clock, x => typeof x === 'string') && optional(v.depth, whole) && optional(v.pre, whole)
    && optional(bc, c => isObject(c) && word(c.name) && word(c.pin) && Number.isFinite(c.period) && c.period > 0 && optional(c.iostandard, word) && optional(c.label, x => typeof x === 'string'))
    && optional(t, x => isObject(x) && optional(x.combine, word) && optional(x.conditions, cs => Array.isArray(cs)
      && cs.every(c => isObject(c) && typeof c.probe === 'string' && typeof c.op === 'string' && optional(c.value, y => ['string', 'number'].includes(typeof y))))) ? v : null;
}

/** The captures a session keeps in memory (the browser edition's), each project's by their file (build/capture.json, a bench's
 *  device's build/nodes/<id>/capture.json, #11281): keep(project, file, text), read(project, file) → its text or null (a file
 *  of any other name, `constructor` too), rename(project, to). */
export function keptCaptures() {
  const kept = new Map();
  return {
    keep(project, file, text) { if (!kept.has(project)) kept.set(project, new Map()); kept.get(project).set(file, text); },
    read: (project, file) => kept.get(project)?.get(file) ?? null,
    /** The devices' changed by `change` ({ device: text } => the same, as they are renamed or taken off: core/bench-device-moves.js movedByName). */
    move(project, change) {
      const of = (f) => /^build\/nodes\/([^/]+)\/capture\.json$/.exec(f)?.[1], own = [...kept.get(project) ?? []];
      if (!own.length) return;
      const devices = change(Object.fromEntries(own.filter(([f]) => of(f)).map(([f, t]) => [of(f), t])));
      kept.set(project, new Map([...own.filter(([f]) => !of(f)), ...Object.entries(devices).map(([n, t]) => [`build/nodes/${n}/capture.json`, t])]));
    },
    rename(project, to) { const v = kept.get(project); if (v) { kept.delete(project); kept.set(to, v); } },
  };
}
