// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System made from its bench alone (#6431, the bench-only design, roadmap #6313's phase 4): the bench is the project's
// one document. A board part is a node (its label the node's id and its folder, core/system-circuit.js boardNodeId), its
// node's settings its part's properties: an FPGA's top module, variant, constraints (and pins), a Zynq's PS program,
// clocks and register map; a microcontroller's firmware, runtime and language; each node's interfaces. A Terminal part
// is a terminal node, an MQTT broker part a broker node, its `links` the MQTT links of the boards it joins (a network: no
// cable). The bench itself is a circuit node, its folder's name its id. Its cables are the links (core/circuit-cables.js).
// benchSystem derives the System (core/system-doc.js's model) from the bench; benchFromSystem migrates a System document
// onto its bench, its nodes' settings onto their parts. Isomorphic module.
import { normalizeSystem, linkEnd, BENCH_PATH, PART_KINDS, NODE_PROPS, partNodeKind, partNodeProps } from './system-doc.js';
/** A part's node, its kind and its settings (core/system-doc.js's, #6440: the page's start-up). */
export { NODE_PROPS, INSTRUMENT_PARTS, partNodeKind, partNodeProps } from './system-doc.js';
const lc = (s) => String(s ?? '').toLowerCase();
// the diagram's place of a node: its part's on the bench, in the System diagram's pixels
const SCALE = 20;
/** Whether a part (`d` its definition) is a System's node: a board, or an instrument (a Terminal, an MQTT broker). */
export const isNodePart = (d) => d?.kind === 'board' || d?.kind === 'node';

/** The node id of a bench at `path`: its folder's name (`bench/bench.circ.json`: bench; a Board project's
 *  `shield/shield.circ.json`: shield), or `bench`. */
export const benchNodeId = (path) => /^([^/]+)\//.exec(String(path ?? ''))?.[1] ?? 'bench';

/**
 * The System of a bench `m` (a circuit, normalized) at `path`, named `name`: core/system-doc.js's model (normalized),
 * made from the bench alone. Its nodes: each board part's and instrument part's, in the bench's order, then the bench's
 * own (a circuit node, `bench: true` at `bench/bench.circ.json`); its links: its cables (each of its interfaces' kind; one whose ends name no interface of the
 * System left out, as core/circuit-cables.js benchLinks), then its brokers' MQTT links. `defOf(type)`: a part's definition.
 */
export function benchSystem(m, { path = BENCH_PATH, name = 'system', defOf }) {
  const nodes = [], mqtt = [];
  for (const p of m?.parts ?? []) {
    const d = defOf(p.type), kind = partNodeKind(p, d);
    if (!kind) continue;
    const props = partNodeProps(p, d), id = String(p.label || p.id);
    const { links, ...settings } = props;
    const k = PART_KINDS[kind], lang = !settings.lang ? k.lang?.(d.board) : null;
    nodes.push({ id, kind, ...(k.board ? { board: d.board } : {}), ...(lang ? { lang } : {}), ...settings,
      interfaces: settings.interfaces ?? k.interfaces(d?.board), x: (p.x ?? 0) * SCALE, y: (p.y ?? 0) * SCALE });
    if (links) mqtt.push(...links.map((l) => ({ id: l.id, kind: 'mqtt', a: l.a, b: l.b })));
  }
  // (a System's bench, `bench/bench.circ.json`, marked so, #6328: run with its boards; a Board project's assembly not)
  nodes.push({ id: benchNodeId(path), kind: 'circuit', circuit: path, ...(path === BENCH_PATH ? { bench: true } : {}), ...(m?.spiHz ? { spiHz: m.spiHz } : {}), interfaces: [], x: 0, y: 0 });
  const iface = (e) => { const x = linkEnd(e); return nodes.find((n) => lc(n.id) === lc(x?.node))?.interfaces?.find((i) => i.name === x?.iface) ?? null; };
  const links = (m?.cables ?? []).filter((c) => iface(c.a) && iface(c.b)).map((c) => ({ id: c.id, kind: iface(c.a).kind, a: c.a, b: c.b }));
  return normalizeSystem({ name, nodes, links: [...links, ...mqtt] });
}

// the circuit node of a System that is its bench: the one at BENCH_PATH, else the first whose circuit holds a board part
// naming one of its nodes on that board, else none
function benchNodeOf(sys, circuits, defOf) {
  const cs = sys.nodes.filter((n) => n.circuit);
  const holds = (n) => (circuits[n.id]?.parts ?? []).some((p) => { const d = defOf(p.type); return d?.kind === 'board' && sys.nodes.some((q) => lc(q.id) === lc(p.label || p.id) && q.board === d.board); });
  return cs.find((n) => n.circuit === BENCH_PATH) ?? cs.find(holds) ?? null;
}

/**
 * A System document `sys` (normalized) migrated onto its bench (#6431): { path (the bench's), model (the bench, its parts
 * carrying their nodes' settings), warnings } or { error }. `circuits`: { node id: its circuit, normalized } (its circuit
 * nodes'). The bench is the circuit node at `bench/bench.circ.json`, else the one whose circuit holds the System's boards,
 * else a new one at `bench/bench.circ.json`. Each FPGA and microcontroller node's settings go onto its board part (the
 * part labelled with its id on its board), a board not on the bench placed to the right of its parts; a terminal or a
 * broker node becomes its part; each link a cable (an MQTT link its broker's). `defOf(type)`: a part's definition;
 * `boardType(board)`: the part type of a board, or null when it has none; `lang`: a new bench's language.
 */
export function benchFromSystem(sys, circuits = {}, { defOf, boardType, lang = 'vhdl' }) {
  const at = benchNodeOf(sys, circuits, defOf), path = at?.circuit ?? BENCH_PATH, warnings = [];
  const m0 = at ? circuits[at.id] : null;
  const m = { format: 'silinx-circuit', version: 1, name: m0?.name ?? benchNodeId(path), lang: m0?.lang ?? (lang === 'verilog' ? 'verilog' : 'vhdl'),
    ...(m0 ?? {}), parts: [...(m0?.parts ?? [])].map((p) => ({ ...p })), wires: [...(m0?.wires ?? [])], cables: [...(m0?.cables ?? [])] };
  if (at?.spiHz) m.spiHz = at.spiHz;
  for (const n of sys.nodes.filter((x) => x.circuit && x !== at)) warnings.push(`${n.id}: a circuit of no board, not on the bench (${n.circuit})`);
  const used = new Set([...m.parts, ...m.wires, ...m.cables].map((x) => lc(x.id)));
  const freeId = (pfx) => { let k = 1; while (used.has(lc(`${pfx}${k}`))) k++; used.add(lc(`${pfx}${k}`)); return `${pfx}${k}`; };
  // (a new part to the right of the bench's parts, its top on the bench's first row)
  const right = () => Math.ceil(Math.max(0, ...m.parts.map((p) => (p.x ?? 0) + (defOf(p.type)?.size?.x1 ?? 6) + 4)));
  const settings = (n, kind) => Object.fromEntries(NODE_PROPS[kind].filter((k) => k !== 'links' && n[k] != null).map((k) => [k, n[k]]));
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.board)) {
    const i = m.parts.findIndex((p) => lc(p.label || p.id) === lc(n.id) && defOf(p.type)?.board === n.board);
    if (i >= 0) { m.parts[i] = { ...m.parts[i], label: n.id, ...settings(n, n.kind) }; continue; }
    const type = n.board && boardType(n.board);
    if (!type) return { error: `${n.id}: its board ${n.board ?? '(none)'} has no part to place on the bench` };
    const d = defOf(type);
    m.parts.push({ id: freeId(d?.prefix ?? 'X'), type, x: Math.ceil(right() - (d?.size?.x0 ?? 0)), y: Math.round(-(d?.size?.y0 ?? 0)), label: n.id, ...settings(n, n.kind) });
  }
  const mqtt = sys.links.filter((l) => l.kind === 'mqtt');
  for (const n of sys.nodes.filter((x) => PART_KINDS[x.kind]?.part)) {
    const k = PART_KINDS[n.kind], type = k.part, i = m.parts.findIndex((p) => p.type === type && lc(p.label || p.id) === lc(n.id));
    const links = k.network ? mqtt.filter((l) => [l.a, l.b].some((e) => lc(linkEnd(e)?.node) === lc(n.id))).map(({ id, a, b }) => ({ id, a, b })) : null;
    const props = { label: n.id, ...settings(n, n.kind), ...(links?.length ? { links } : {}) };
    if (i >= 0) m.parts[i] = { ...m.parts[i], ...props };
    else m.parts.push({ id: freeId(k.prefix), type, x: right(), y: 0, ...props });
  }
  for (const l of sys.links.filter((x) => x.kind !== 'mqtt')) if (!m.cables.some((c) => lc(c.id) === lc(l.id))) m.cables.push({ id: l.id, a: l.a, b: l.b });
  if (!m.cables.length) delete m.cables;
  return { path, model: m, warnings };
}
