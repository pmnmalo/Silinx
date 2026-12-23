// Silinx - a System's circuit nodes checked (#5215, core/bench-check.js's, docs/SPECIFICATION.md): a circuit node's own fields
// (its circuit, a .circ.json of the project; no interfaces), and, its circuit read, its boards (each a node of the
// System of that board, by its label) and their pins (an FPGA's on a port of its module, not an inout one; a 5 V
// Arduino's pin and a 3.3 V FPGA's input on one net; a node's pin both a link's and the circuit's). Isomorphic module.
import { circuitNodePins } from './bench-circuit.js';
import { circuitNets } from './circuit-net.js';
import { partDef } from './circuit-parts.js';
import { unbridgedPins } from './circuit-check.js';
import { benchLinks, cableRefusal } from './circuit-cables.js';
import { isNodePart } from './bench-doc.js';

const node = (id) => ({ kind: 'node', id });
const up = (s) => String(s).toUpperCase();
const lc = (s) => String(s ?? '').toLowerCase();
const isBoard = (type) => partDef(type)?.kind === 'board';
// (a cable's end: a board or an instrument, a Terminal, #6433)
const isNode = (type) => isNodePart(partDef(type));

/** A circuit node's fields: its circuit given, a .circ.json, in the project (`files`; null: not checked); no interfaces. */
export function checkCircuitFields(n, { files }, { err }) {
  const ref = node(n.id);
  if (!n.circuit) err(`${n.id}: a circuit node with no circuit (a .circ.json of the project)`, ref);
  else if (!/\.circ\.json$/i.test(n.circuit)) err(`${n.id}: its circuit ${n.circuit} is not a .circ.json`, ref);
  else if (files && !files.includes(n.circuit)) err(`${n.id}: no circuit ${n.circuit} in the project`, ref);
  if (n.interfaces.length) err(`${n.id}: a circuit node has no interfaces: its boards' pins it wires are its links`, ref);
}

// the parts of the circuit `m` that join something: a wire, or another part's pin, on a net of theirs (as Check Circuit's
// "joins nothing", core/circuit-check.js, sees them)
function joinedParts(m) {
  const out = new Set();
  for (const net of circuitNets(m).nets) {
    const parts = new Set(net.pins.map((q) => q.part));
    if (net.wires.length || parts.size > 1) for (const p of parts) out.add(p);
  }
  return out;
}

/**
 * The circuit nodes whose circuits are read (`circuits`: { path: its circuit, normalized }; null: not checked): their
 * boards and pins, said; a node's pin a link drives (`wires`, analyzeSystem's) an error, #8806: one it reads from its board
 * the circuit may read too, and a net of meters and probes alone may read either, #8844. Returns the nodes they reach
 * (their ids, lower case, the circuit nodes' too): a board the circuit's wires or parts reach, #9258, or the System's one
 * device, with nothing to join.
 */
export function checkCircuitNodes(sys, { circuits, modules, nodePorts }, wires, { err, warn }) {
  const used = new Set(), one = sys.nodes.filter((x) => !x.circuit).length < 2;
  for (const n of sys.nodes.filter((x) => x.kind === 'circuit' && x.circuit && circuits?.[x.circuit])) {
    const r = circuitNodePins(sys, n, circuits[n.circuit], { ports: modules, nodePorts });
    for (const p of r.problems) (p.severity === 'error' ? err : warn)(p.message, node(n.id));
    for (const x of unbridgedPins(circuits[n.circuit])) warn(x.message, node(n.id));   // (a Nucleo's PA2 and PA3)
    if (r.boards.length) used.add(n.id.toLowerCase());
    const joined = joinedParts(circuits[n.circuit]);
    for (const b of r.boards) if (one || joined.has(b.part)) used.add(b.node.toLowerCase());
    for (const q of r.pins) {
      const mine = q.port ?? q.nodePin;
      // (a pin the link drives, two drivers; one it reads from its board, read by the circuit too: a probe on a UART's TX,
      // #8806; a net of meters and probes alone drives nothing: a probe on its RX, #8844)
      const w = q.to !== 'read' && wires.find((x) => x.to.node === q.node && up(x.to.pin) === up(mine));
      if (w) err(`${n.id}: ${q.node}'s ${mine} is both the link ${w.link}'s and the circuit's (${q.part} ${q.pin})`, node(n.id));
    }
  }
  return used;
}

/**
 * The System `sys` with its benches' cables among its links (#6328, core/circuit-cables.js): each circuit node's circuit
 * read (`circuits`: { path: its circuit, normalized }) gives its cables, each a link of its interfaces' kind; a cable
 * refused (an end on no board of the bench, no interface, two kinds, an interface used twice, an id a link's) said as an
 * error of its node, and left out.
 */
export function withBenchCables(sys, circuits, { err }) {
  const links = [...(sys.links ?? [])];
  for (const n of sys.nodes.filter((x) => x.circuit && circuits?.[x.circuit]?.cables?.length)) {
    const m = circuits[n.circuit];
    for (const c of m.cables) {
      // (the System's link that is this cable, its ends the same: a bench-only project's System read with its cables, #6477)
      const same = links.find((l) => lc(l.id) === lc(c.id));
      if (same && [same.a, same.b].sort().join() === [c.a, c.b].sort().join()) continue;
      const why = same ? `the bench has a cable named ${c.id}` : cableRefusal(sys, m, c, { isBoard: isNode, except: c.id });
      if (why) { err(`${n.id}: its cable ${c.id}: ${why}`, node(n.id)); continue; }
      links.push(...benchLinks(sys, { cables: [c] }));
    }
  }
  return links.length === (sys.links ?? []).length ? sys : { ...sys, links };
}

/** The System's benches with no board on them yet (#6328: a new multi-device project's, empty): their node ids, lower case
 *  (`circuits`: { path: its circuit, normalized }). They join nothing yet and are not said to. */
export const emptyBenches = (sys, circuits) => new Set(sys.nodes.filter((n) => n.circuit && circuits?.[n.circuit] && !circuits[n.circuit].parts.some((p) => isBoard(p.type))).map((n) => lc(n.id)));

/** Why the node `id` of the System `sys` cannot be removed there (#6328): a board of a bench (`circuits`, normalized,
 *  by their paths), removed on its bench; or null. */
export function benchBoardRefusal(sys, circuits, id) {
  const n = sys.nodes.find((x) => x.circuit && lc(x.id) !== lc(id) && circuits?.[x.circuit]?.parts.some((p) => isBoard(p.type) && lc(p.label || p.id) === lc(id)));
  return n ? `${id} is a board of the bench ${n.circuit}: delete it there` : null;
}
