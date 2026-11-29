// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System made from its bench alone (#6431, the bench-only design, roadmap #6313's phase 4): the bench is the project's
// one document. A board part is a node (its label the node's id and its folder, core/system-circuit.js boardNodeId), its
// node's settings its part's properties: an FPGA's top module, variant, constraints (and pins), a Zynq's PS program,
// clocks and register map; a microcontroller's firmware, runtime and language; each node's interfaces. A Terminal part
// is a terminal node, an MQTT broker part a broker node, its `links` the MQTT links of the boards it joins (a network: no
// cable). The bench itself is a circuit node, its folder's name its id. Its cables are the links (core/circuit-cables.js).
// benchSystem derives the System (core/system-doc.js's model) from the bench; benchFromSystem migrates a System document
// onto its bench, its nodes' settings onto their parts. Isomorphic module.
import { mcuBoard, normalizeSystem, linkEnd, BENCH_PATH } from './system-doc.js';
// (a UART's settings by default, core/system-edit.js's: not imported, the circuit's normal form on the page's start-up)
const UART_DEFAULTS = { baud: 9600, frame: '8N1' };
const lc = (s) => String(s ?? '').toLowerCase();

// the node kinds a part of the bench is, each described (#6051: no node kind tested by its name): its settings as its
// part's properties (`props`, in their order), whether a board part is it (`board`: a microcontroller's board or an FPGA's),
// an instrument's part type and id prefix (`part`, `prefix`), its interfaces when its part says none (core/system-edit.js
// addNode's: a microcontroller's its board's UARTs and its network's MQTT, a terminal's one UART, a broker's MQTT, an FPGA's
// none), its language when its part says none (a microcontroller of one language: the Pico's MicroPython)
const PART_KINDS = {
  fpga: { props: ['module', 'variant', 'constraints', 'pins', 'ps', 'psClocks', 'psMap', 'lang', 'usb', 'interfaces'], board: true, interfaces: () => [] },
  mcu: { props: ['firmware', 'runtime', 'lang', 'usb', 'interfaces'], board: true, mcu: true,
    interfaces: (board) => { const b = mcuBoard(board); return [...Object.keys(b?.uarts ?? {}).map((name) => ({ name, kind: 'uart', ...UART_DEFAULTS })), ...(b?.network ? [{ name: 'mqtt', kind: 'mqtt' }] : [])]; },
    lang: (board) => mcuBoard(board)?.langs?.[0] ?? null },
  terminal: { props: ['interfaces'], part: 'terminal', prefix: 'T', interfaces: () => [{ name: 'serial', kind: 'uart', ...UART_DEFAULTS }] },
  broker: { props: ['interfaces', 'links'], part: 'mqtt-broker', prefix: 'MB', network: true, interfaces: () => [{ name: 'mqtt', kind: 'mqtt' }] },
};
/** The node settings a part of each node kind keeps as its properties, in their order. */
export const NODE_PROPS = Object.fromEntries(Object.entries(PART_KINDS).map(([k, x]) => [k, x.props]));
/** The parts that are a System's nodes but not boards: a Terminal, an MQTT broker (their types, by node kind). */
export const INSTRUMENT_PARTS = Object.fromEntries(Object.entries(PART_KINDS).filter(([, x]) => x.part).map(([k, x]) => [k, x.part]));
const INSTRUMENT_KIND = Object.fromEntries(Object.entries(INSTRUMENT_PARTS).map(([k, t]) => [t, k]));
// the diagram's place of a node: its part's on the bench, in the System diagram's pixels
const SCALE = 20;

/** The node kind a part of the bench is (`d` its definition, core/circuit-parts.js partDef's): 'fpga', 'mcu', 'terminal',
 *  'broker', or null (a part that is no node). */
export function partNodeKind(p, d) {
  if (INSTRUMENT_KIND[p?.type]) return INSTRUMENT_KIND[p.type];
  if (d?.kind !== 'board') return null;
  return Object.keys(PART_KINDS).find((k) => PART_KINDS[k].board && !PART_KINDS[k].mcu === !mcuBoard(d.board));
}

// a broker part's MQTT links as written: [{ id, a, b }], an entry with no id or ends left out
const normalLinks = (list) => (Array.isArray(list) ? list : []).filter((l) => l?.id && linkEnd(l.a) && linkEnd(l.b)).map((l) => ({ id: String(l.id), a: String(l.a), b: String(l.b) }));

/**
 * A part's node settings in their normal form (the circuit's normal form keeps them, core/circuit.js normalizeCircuit):
 * those the part has of its node kind's (NODE_PROPS), each as the System document writes it; {} for a part that is no
 * node. `d` its definition.
 */
export function partNodeProps(p, d) {
  const kind = partNodeKind(p, d);
  if (!kind) return {};
  const given = NODE_PROPS[kind].filter((k) => p[k] != null);
  if (!given.length) return {};
  const node = normalizeSystem({ nodes: [{ id: 'n', kind, board: d?.board ?? null, ...Object.fromEntries(given.map((k) => [k, p[k]])) }] }).nodes[0];
  return Object.fromEntries(given.map((k) => [k, k === 'links' ? normalLinks(p.links) : node[k]]).filter(([, v]) => v != null));
}

/** The node id of a bench at `path`: its folder's name (`bench/bench.circ.json`: bench; a Board project's
 *  `shield/shield.circ.json`: shield), or `bench`. */
export const benchNodeId = (path) => /^([^/]+)\//.exec(String(path ?? ''))?.[1] ?? 'bench';

/**
 * The System of a bench `m` (a circuit, normalized) at `path`, named `name`: core/system-doc.js's model (normalized),
 * made from the bench alone. Its nodes: each board part's and instrument part's, in the bench's order, then the bench's
 * own (a circuit node); its links: its cables (each of its interfaces' kind; one whose ends name no interface of the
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
  nodes.push({ id: benchNodeId(path), kind: 'circuit', circuit: path, ...(m?.spiHz ? { spiHz: m.spiHz } : {}), interfaces: [], x: 0, y: 0 });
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
