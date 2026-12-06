// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench part's node settings set (#6433, the bench-only design #6431): a board part's an FPGA's top module, variant,
// constraints, pins, Zynq PS program, clocks and register map, a microcontroller's firmware, language and runtime, a
// board's USB id; the bench's own SPI clock. Checked as the System document's node is (core/system-edit.js changeNode,
// the System editor's and edit_system's checks and words), on the System made from the bench (core/system-doc.js
// benchSystem), then written back onto the part: the Circuit editor's Properties panel and edit_circuit's set. A node's
// id is its part's label, its board its part's type, its place its part's: not set here. Isomorphic module.
import { benchSystem, partNodeKind, NODE_PROPS, BENCH_PATH, linkEnd } from './system-doc.js';
import { renamedInBench } from './circuit-cables.js';
import { changeNode, addInterface, changeInterface, removeInterface } from './system-edit.js';
import { partDef, partDefOf } from './circuit-parts.js';
import { langChangeRefusal, relInNode, sourceLang } from './system-layout.js';
const lc = (s) => String(s ?? '').toLowerCase();

/** The node settings a part of each node kind takes here (its NODE_PROPS but a broker's links; an FPGA's interfaces, its
 *  signals on its board's pins, #6433: a microcontroller's are its board's, a terminal's and a broker's their own). */
export const NODE_FIELDS = Object.fromEntries(Object.entries(NODE_PROPS).map(([k, ps]) => [k, ps.filter((p) => p !== 'links' && (p !== 'interfaces' || k === 'fpga'))]));

/**
 * The bench `m` (a circuit, normalized) at `path` with its part `id`'s node settings `fields` set: { model, node (its
 * node, as the System reads it) } or { error }. A field null or '' removes it (as changeNode's); a field its node kind does
 * not take, or a value its checks refuse, is refused with their words. `sources`: its node's sources written by hand
 * (nodeSources), a language they cannot run in refused (#7192).
 */
export function setNodeProps(m, id, fields = {}, { path = BENCH_PATH, sources = null } = {}) {
  const i = (m.parts ?? []).findIndex((p) => lc(p.id) === lc(id));
  if (i < 0) return { error: `no part ${id} in the circuit` };
  const p = m.parts[i], kind = partNodeKind(p, partDefOf(p));
  if (!kind) return { error: `${p.id} (${p.type}) is no node of the System: a board, a Terminal or an MQTT broker is` };
  const node = String(p.label || p.id), allowed = NODE_FIELDS[kind];
  // (an FPGA's pins are its constraints file's, #5581: not a setting of its part, as its Properties have none, #6700)
  if ('pins' in fields && allowed.includes('constraints')) return { error: `${p.id} (${node}): its pins are in its constraints file${p.constraints ? `, ${p.constraints}` : ''}: write them there (write_file, Edit Constraints), not on its part` };
  for (const k of Object.keys(fields)) if (!allowed.includes(k)) return { error: `${p.id} (${node}) has no node setting '${k}' (${allowed.join(', ') || 'none'})` };
  const { interfaces, ...rest } = fields;
  let r = changeNode(benchSystem(m, { path, defOf: partDef }), node, rest);
  if (r.error) return { error: r.error };
  // (its language changed, #7192: one its kind takes, then refused when its sources written by hand cannot run in it,
  // `sources` its node's)
  if (fields.lang && sources) { const why = langChangeRefusal(node, fields.lang, sources); if (why) return { error: why }; }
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
  // (its language taken off, '' or null: none written, though its node has its kind's, #7629: an FPGA's (default))
  for (const k of ['lang', 'vhdlStandard']) if (fields[k] === '' || fields[k] === null) delete out[k];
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
  const kind = partNodeKind(p, partDefOf(p)), from = String(p.label || p.id);
  if (!kind) return { error: `${p.id} (${p.type}) is no node of the System: a board, a Terminal or an MQTT broker is` };
  if (String(to) === from) return { model: m, rename: null };
  const r = changeNode(benchSystem(m, { path, defOf: partDef }), from, { id: String(to) });
  if (r.error) return { error: r.error };
  const n = r.system.nodes.find((x) => x.id === r.id), keys = NODE_FIELDS[kind].filter((k) => k in p);
  const renamed = renamedInBench(m, [{ from, to: r.id }]);
  return { model: { ...renamed, parts: renamed.parts.map((x) => (x.id === p.id ? { ...x, label: r.id, ...Object.fromEntries(keys.map((k) => [k, n[k]])) } : x)) }, rename: { from, to: r.id } };
}

/**
 * The bench `m` at `path` with its part `id`'s node's interfaces edited as the System editor's side panel did (#6656, the
 * Circuit editor's Properties and edit_circuit's interface): `op` { add: { kind, name?, ps?, … } } (core/system-edit.js
 * addInterface), { change: name, fields } (changeInterface) or { remove: name } (removeInterface), each with its checks
 * and words; written back onto the part (its node kind's interfaces by default: none written), its new name in the
 * cables' and the brokers' links' ends, those that reach an interface removed gone: { model, id (node.iface), node } or
 * { error }.
 */
export function editInterface(m, id, op = {}, { path = BENCH_PATH } = {}) {
  const i = (m.parts ?? []).findIndex((p) => lc(p.id) === lc(id));
  if (i < 0) return { error: `no part ${id} in the circuit` };
  const p = m.parts[i], kind = partNodeKind(p, partDefOf(p));
  if (!kind) return { error: `${p.id} (${p.type}) is no node of the System: a board, a Terminal or an MQTT broker is` };
  const node = String(p.label || p.id), sys = benchSystem(m, { path, defOf: partDef });
  const r = op.add ? addInterface(sys, node, op.add) : op.change != null ? changeInterface(sys, node, String(op.change), op.fields ?? {})
    : op.remove != null ? removeInterface(sys, node, String(op.remove)) : { error: `${node}: an interface's edit is add, change or remove` };
  if (r.error) return { error: r.error };
  const n = r.system.nodes.find((x) => lc(x.id) === lc(node));
  // (its node kind's interfaces when its part says none: not written)
  const { interfaces: _, ...bare } = p, def = benchSystem({ parts: [bare] }, { path, defOf: partDef }).nodes[0].interfaces;
  const out = { ...bare, ...(JSON.stringify(n.interfaces) === JSON.stringify(def) ? {} : { interfaces: n.interfaces }) };
  // (its ends: renamed with it, or gone with it)
  const from = op.change != null ? `${lc(node)}.${lc(op.change)}` : op.remove != null ? `${lc(node)}.${lc(op.remove)}` : null;
  const to = op.change != null ? r.id : null, hit = (e) => { const x = linkEnd(e); return !!x && `${lc(x.node)}.${lc(x.iface)}` === from; };
  const ends = (list) => (from ? list.filter((c) => to || (!hit(c.a) && !hit(c.b))).map((c) => (to && (hit(c.a) || hit(c.b)) ? { ...c, a: hit(c.a) ? to : c.a, b: hit(c.b) ? to : c.b } : c)) : list);
  const parts = m.parts.map((x, k) => (k === i ? out : x)).map((x) => (Array.isArray(x.links) && from ? { ...x, links: ends(x.links) } : x));
  return { model: { ...m, parts, ...(m.cables ? { cables: ends(m.cables) } : {}) }, id: r.id, node: n };
}

/** The nodes renamed from the bench `before` (as saved) to `after` (#6683, the Circuit editor's save): each board part in
 *  both whose label (its node's id) changed, [{ from, to }] (renamed back, or undone: none). */
export function benchRenames(before, after) {
  const was = new Map((before?.parts ?? []).map((p) => [p.id, p]));
  return (after?.parts ?? []).filter((p) => was.has(p.id) && partNodeKind(p, partDefOf(p)))
    .map((p) => ({ from: String(was.get(p.id).label || p.id), to: String(p.label || p.id) })).filter((r) => r.from !== r.to);
}

/** The sources written by hand of the bench `m`'s part `id`'s node (#7192): the files `files` (the project's paths) in its
 *  folder (its node's id) of a source's language, but those Silinx makes (`made`: the drawings' HDL and code, a set). */
export function nodeSources(m, id, files = [], made = new Set()) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(id));
  const node = p ? String(p.label || p.id) : null;
  return node ? files.filter((f) => relInNode(f, node) != null && sourceLang(f) && !made.has(f)) : [];
}
