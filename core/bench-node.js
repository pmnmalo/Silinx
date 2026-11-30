// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench part's node settings set (#6433, the bench-only design #6431): a board part's an FPGA's top module, variant,
// constraints, pins, Zynq PS program, clocks and register map, a microcontroller's firmware, language and runtime, a
// board's USB id; the bench's own SPI clock. Checked as the System document's node is (core/system-edit.js changeNode,
// the System editor's and edit_system's checks and words), on the System made from the bench (core/system-doc.js
// benchSystem), then written back onto the part: the Circuit editor's Properties panel and edit_circuit's set. A node's
// id is its part's label, its board its part's type, its place its part's: not set here. Isomorphic module.
import { benchSystem, partNodeKind, NODE_PROPS, BENCH_PATH } from './system-doc.js';
import { renamedInBench } from './circuit-cables.js';
import { changeNode, addInterface } from './system-edit.js';
import { partDef } from './circuit-parts.js';
const lc = (s) => String(s ?? '').toLowerCase();

/** The node settings a part of each node kind takes here (its NODE_PROPS but a broker's links; an FPGA's interfaces, its
 *  signals on its board's pins, #6433: a microcontroller's are its board's, a terminal's and a broker's their own). */
export const NODE_FIELDS = Object.fromEntries(Object.entries(NODE_PROPS).map(([k, ps]) => [k, ps.filter((p) => p !== 'links' && (p !== 'interfaces' || k === 'fpga'))]));

/**
 * The bench `m` (a circuit, normalized) at `path` with its part `id`'s node settings `fields` set: { model, node (its
 * node, as the System reads it) } or { error }. A field null or '' removes it (as changeNode's); a field its node kind does
 * not take, or a value its checks refuse, is refused with their words.
 */
export function setNodeProps(m, id, fields = {}, { path = BENCH_PATH } = {}) {
  const i = (m.parts ?? []).findIndex((p) => lc(p.id) === lc(id));
  if (i < 0) return { error: `no part ${id} in the circuit` };
  const p = m.parts[i], kind = partNodeKind(p, partDef(p.type));
  if (!kind) return { error: `${p.id} (${p.type}) is no node of the System: a board, a Terminal or an MQTT broker is` };
  const node = String(p.label || p.id), allowed = NODE_FIELDS[kind];
  for (const k of Object.keys(fields)) if (!allowed.includes(k)) return { error: `${p.id} (${node}) has no node setting '${k}' (${allowed.join(', ') || 'none'})` };
  const { interfaces, ...rest } = fields;
  let r = changeNode(benchSystem(m, { path, defOf: partDef }), node, rest);
  if (r.error) return { error: r.error };
  // (its interfaces, each added as the System editor's Add Interface checks it: its name, its kind, its signals)
  if (interfaces !== undefined) {
    if (!Array.isArray(interfaces)) return { error: `${node}: interfaces: a list of { name, kind, … }` };
    r.system.nodes.find((x) => lc(x.id) === lc(node)).interfaces = [];
    for (const f of interfaces) { const a = addInterface(r.system, node, f ?? {}); if (a.error) return { error: a.error }; r.system = a.system; }
  }
  const n = r.system.nodes.find((x) => lc(x.id) === lc(node));
  const out = { ...p };
  // (the settings given, and those the part had, as the node has them now: a default not written)
  for (const k of allowed.filter((x) => x in fields || x in p)) { if (n[k] == null || (typeof n[k] === 'object' && !Object.keys(n[k]).length)) delete out[k]; else out[k] = n[k]; }
  return { model: { ...m, parts: m.parts.map((x, k) => (k === i ? out : x)) }, node: n };
}

/**
 * The bench `m` at `path` with its part `id`'s node renamed `to` (its part's label, #6477): checked as the System editor's
 * rename (core/system-edit.js changeNode: an identifier, free), its files' paths in its folder renamed with it (its firmware,
 * its constraints, its PS program and map), its cables' ends: { model, rename: { from, to } } or { error }. The folder itself
 * is the caller's to rename (server/system-folders.js applyNodeFolders).
 */
export function renameNode(m, id, to, { path = BENCH_PATH } = {}) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(id));
  if (!p) return { error: `no part ${id} in the circuit` };
  const kind = partNodeKind(p, partDef(p.type)), from = String(p.label || p.id);
  if (!kind) return { error: `${p.id} (${p.type}) is no node of the System: a board, a Terminal or an MQTT broker is` };
  if (String(to) === from) return { model: m, rename: null };
  const r = changeNode(benchSystem(m, { path, defOf: partDef }), from, { id: String(to) });
  if (r.error) return { error: r.error };
  const n = r.system.nodes.find((x) => x.id === r.id), keys = NODE_FIELDS[kind].filter((k) => k in p);
  const renamed = renamedInBench(m, [{ from, to: r.id }]);
  return { model: { ...renamed, parts: renamed.parts.map((x) => (x.id === p.id ? { ...x, label: r.id, ...Object.fromEntries(keys.map((k) => [k, n[k]])) } : x)) }, rename: { from, to: r.id } };
}
