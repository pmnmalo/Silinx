// Silinx - the constants of a Spartan-6 switch box (#10423): can its TIEOFF tie every pin that takes a 0 or a 1 from it?
// Its GND_WIRE and VCC_WIRE reach a LUT's first two inputs, a clock enable and, for the 0, every input through two wires
// alone, GFAN0 and GFAN1, or through another pin's switch box input that has the same constant or that nothing uses. A
// slice with both constants there (shift registers side by side, their address a constant) can need the two wires for
// both: nextpnr then goes round for ever, two wires overused, or stops on an arc. ISE ties such a 1 from the TIEOFF's KEEP1,
// which goes to every input by a switch of its own, and a 0 that has no way from a free LUT (browser + Node).
//
//   constantsFit(device, { gnd, vcc, used }) -> boolean

import { wireName } from './tieoffs.js';

// a switch box's wires on a constant's way to a pin: its inputs of the pins and what joins them
const INSIDE = /^(LOGICIN_B\d+|GFAN\d|FAN_B|GND_WIRE|VCC_WIRE)$/;
const MAX_FREE = 12;   // wires left free to try each way (4096 cases)

/**
 * Whether one switch box's constants fit in it. gnd, vcc: { from: the HARD0's or HARD1's node, pins: the site pins' nodes
 * tied to it }, or nothing; used: the site pins' nodes of the signals (their
 * switch box inputs carry them). A pin's node is reached from its switch box input, the one switch into it. True also where
 * there is too much to try (the router's then).
 */
export function constantsFit(device, { gnd, vcc, used }) {
  const ties = [[0, gnd], [1, vcc]].filter(([, c]) => c?.pins.length);
  const into = inputsOf(device, ties.map(([, c]) => c.from));
  // the value each wire must have: a pin's input its constant, a signal's input none of them
  const value = new Map(), entry = pin => [...(into.get(pin) ?? [])];
  for (const [v, { pins }] of ties) {
    for (const p of pins) { const e = entry(p); if (e.length !== 1) return true; value.set(e[0], v); }
  }
  const taken = new Set();
  for (const p of used) for (const e of entry(p)) taken.add(e);
  const roots = new Map(ties.map(([v, c]) => [c.from, v]));
  // the wires a constant can pass through on its way: those before the pins' inputs, that no signal has
  const wires = new Set(value.keys()), todo = [...wires];
  while (todo.length) {
    for (const from of into.get(todo.pop()) ?? []) {
      if (roots.has(from) || taken.has(from) || wires.has(from)) continue;
      wires.add(from);
      todo.push(from);
    }
  }
  const free = [...wires].filter(w => !value.has(w));
  if (free.length > MAX_FREE) return true;
  const list = [...wires];
  for (let k = 0; k < 2 ** free.length; k++) {
    free.forEach((w, i) => value.set(w, (k >> i) & 1));
    const has = new Set();
    for (let more = true; more;) {
      more = false;
      for (const w of list) {
        if (has.has(w)) continue;
        const v = value.get(w);
        for (const from of into.get(w) ?? []) {
          if (roots.has(from) ? roots.get(from) === v : has.has(from) && value.get(from) === v) { has.add(w); more = true; break; }
        }
      }
    }
    if (list.every(w => has.has(w) || free.includes(w))) return true;
  }
  return false;
}

/** The switches into each node of a switch box, from its constants on, inside it. */
function inputsOf(device, from) {
  const into = new Map(), seen = new Set(from);
  let front = [...from];
  while (front.length) {
    const next = [];
    for (const n of front) {
      device.forEachPip(n, to => {
        if (!into.has(to)) into.set(to, new Set());
        into.get(to).add(n);
        if (!seen.has(to)) { seen.add(to); if (INSIDE.test(wireName(device, to))) next.push(to); }
      });
    }
    front = next;
  }
  return into;
}
