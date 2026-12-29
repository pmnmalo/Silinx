// Silinx - what a message calls a part of a circuit (#11303): a device of the bench (a board, a chip, an instrument) by its name, its
// label's, as the Design pane's tree and the drawing do; another part by its id (its label is its port's). One rule for the
// circuit's check (core/circuit-check.js), the bench's nodes (core/bench-circuit.js, what try_it refuses) and a run's messages
// (core/circuit-sim.js, core/bench-sim-circuit.js). Isomorphic module.
import { isNodePart } from './bench-doc.js';
import { partDefOf } from './circuit-parts.js';

/** What a message calls the part `p`. */
export const nameOf = (p) => (p.label && isNodePart(partDefOf(p)) ? p.label : p.id);

/** The circuit's nets (core/circuit-net.js circuitNets) with their devices' pins named so (`who`, which netText reads). */
export function namedNets(m, nets) {
  const names = new Map(m.parts.filter((p) => nameOf(p) !== p.id).map((p) => [p.id, nameOf(p)]));
  const named = (pins) => (pins.some((q) => names.has(q.part)) ? pins.map((q) => (names.has(q.part) ? { ...q, who: names.get(q.part) } : q)) : pins);
  return names.size ? { ...nets, nets: nets.nets.map((n) => ({ ...n, pins: named(n.pins) })), at: new Map([...nets.at].map(([k, s]) => [k, { ...s, pins: named(s.pins) }])) } : nets;
}
