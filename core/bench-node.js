// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench part's node settings set (#6433, the bench-only design #6431): a board part's an FPGA's top module, variant,
// constraints, pins, Zynq PS program, clocks and register map, a microcontroller's firmware, language and runtime, a
// board's USB id; the bench's own SPI clock. Checked as the System document's node is (core/bench-edit.js changeNode,
// the System editor's and edit_system's checks and words), on the System made from the bench (core/bench-doc.js
// benchModelOf), then written back onto the part: the Circuit editor's Properties panel and edit_circuit's set. A node's
// id is its part's label, its board its part's type, its place its part's: not set here. Isomorphic module.
import { benchModelOf, partNodeKind, NODE_PROPS, BENCH_PATH, linkEnd, boardKind, mcuBoard } from './bench-doc.js';
import { MCU_KINDS } from './device-classes.js';
import { renamedInBench } from './circuit-cables.js';
import { changeNode, addInterface, changeInterface, removeInterface } from './bench-edit.js';
import { partDef, partDefOf } from './circuit-parts.js';
import { psOfBoard } from './zynq-ps.js';
import { langChangeRefusal, relInNode, sourceLang } from './bench-layout.js';
import { LANGUAGE_FIELDS } from './preferred-language.js';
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
  if (!kind) return { error: `${p.id} (${p.type}) is no device of the bench: a board, a Terminal or an MQTT broker is` };
  const node = String(p.label || p.id), allowed = NODE_FIELDS[kind];
  // (an FPGA's pins are its constraints file's, #5581: not a setting of its part, as its Properties have none, #6700)
  if ('pins' in fields && allowed.includes('constraints')) return { error: `${p.id} (${node}): its pins are in its constraints file${p.constraints ? `, ${p.constraints}` : ''}: write them there (write_file, Edit Constraints), not on its part` };
  for (const k of Object.keys(fields)) if (!allowed.includes(k)) return { error: `${p.id} (${node}) has no device setting '${k}' (${allowed.join(', ') || 'none'})` };
  // (a Pico's or an ESP32-C3's language changed, #9231, #9232, '' its default, MicroPython: a firmware of the other language taken off, the new
  // one's found by its build: its C's .hex, its MicroPython's main.py; its Python firmware with C)
  const langs = mcuBoard(partDefOf(p)?.board)?.langs ?? [];
  if (langs.includes('c') && langs.includes('micropython')) {
    const inC = ('lang' in fields ? fields.lang : p.lang) === 'c';
    if (inC && fields.runtime) return { error: `${node}: its program is in C: no Python firmware to choose (its Base language, in its Properties)` };
    if ('lang' in fields && !('firmware' in fields) && p.firmware && /\.py$/i.test(p.firmware) === inC) fields = { ...fields, firmware: '' };
    if (inC && p.runtime) fields = { ...fields, runtime: '' };
  }
  const { interfaces, ...rest } = fields;
  let r = changeNode(benchModelOf(m, { path, defOf: partDef }), node, rest);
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
  for (const k of LANGUAGE_FIELDS) if (fields[k] === '' || fields[k] === null) delete out[k];
  return { model: { ...m, parts: m.parts.map((x, k) => (k === i ? out : x)) }, node: n };
}

/**
 * The bench `m` at `path` with its part `id`'s node renamed `to` (its part's label, #6477): checked as the System editor's
 * rename (core/bench-edit.js changeNode: an identifier, free), its files' paths in its folder renamed with it (its firmware,
 * its constraints, its PS program and map), its cables' ends: { model, rename: { from, to } } or { error }. The folder itself
 * is the caller's to rename (server/bench-folders.js applyNodeFolders).
 */
export function renameNode(m, id, to, { path = BENCH_PATH } = {}) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(id));
  if (!p) return { error: `no part ${id} in the circuit` };
  const kind = partNodeKind(p, partDefOf(p)), from = String(p.label || p.id);
  if (!kind) return { error: `${p.id} (${p.type}) is no device of the bench: a board, a Terminal or an MQTT broker is` };
  if (String(to) === from) return { model: m, rename: null };
  const r = changeNode(benchModelOf(m, { path, defOf: partDef }), from, { id: String(to) });
  if (r.error) return { error: r.error };
  const n = r.system.nodes.find((x) => x.id === r.id), keys = NODE_FIELDS[kind].filter((k) => k in p);
  const renamed = renamedInBench(m, [{ from, to: r.id }]);
  return { model: { ...renamed, parts: renamed.parts.map((x) => (x.id === p.id ? { ...x, label: r.id, ...Object.fromEntries(keys.map((k) => [k, n[k]])) } : x)) }, rename: { from, to: r.id } };
}

/**
 * The bench `m` at `path` with its part `id`'s node's interfaces edited as the System editor's side panel did (#6656, the
 * Circuit editor's Properties and edit_circuit's interface): `op` { add: { kind, name?, ps?, … } } (core/bench-edit.js
 * addInterface), { change: name, fields } (changeInterface) or { remove: name } (removeInterface), each with its checks
 * and words; written back onto the part (its node kind's interfaces by default: none written), its new name in the
 * cables' and the brokers' links' ends, those that reach an interface removed gone: { model, id (node.iface), node } or
 * { error }.
 */
export function editInterface(m, id, op = {}, { path = BENCH_PATH } = {}) {
  const i = (m.parts ?? []).findIndex((p) => lc(p.id) === lc(id));
  if (i < 0) return { error: `no part ${id} in the circuit` };
  const p = m.parts[i], kind = partNodeKind(p, partDefOf(p));
  if (!kind) return { error: `${p.id} (${p.type}) is no device of the bench: a board, a Terminal or an MQTT broker is` };
  const node = String(p.label || p.id), sys = benchModelOf(m, { path, defOf: partDef });
  // (an add sees the bench's cables, its System's links, #10565)
  const cabled = { ...sys, links: [...(sys.links ?? []), ...(m.cables ?? []).filter((c) => !sys.links?.some((l) => l.id === c.id))] };
  const r = op.add ? addInterface(cabled, node, op.add) : op.change != null ? changeInterface(sys, node, String(op.change), op.fields ?? {})
    : op.remove != null ? removeInterface(sys, node, String(op.remove)) : { error: `${node}: an interface's edit is add, change or remove` };
  if (r.error) return { error: r.error };
  const n = r.system.nodes.find((x) => lc(x.id) === lc(node));
  // (its node kind's interfaces when its part says none: not written)
  const { interfaces: _, ...bare } = p, def = benchModelOf({ parts: [bare] }, { path, defOf: partDef }).nodes[0].interfaces;
  const out = { ...bare, ...(JSON.stringify(n.interfaces) === JSON.stringify(def) ? {} : { interfaces: n.interfaces }) };
  // (its ends: renamed with it, or gone with it)
  const from = op.change != null ? `${lc(node)}.${lc(op.change)}` : op.remove != null ? `${lc(node)}.${lc(op.remove)}` : null;
  const to = op.change != null ? r.id : null, hit = (e) => { const x = linkEnd(e); return !!x && `${lc(x.node)}.${lc(x.iface)}` === from; };
  const ends = (list) => (from ? list.filter((c) => to || (!hit(c.a) && !hit(c.b))).map((c) => (to && (hit(c.a) || hit(c.b)) ? { ...c, a: hit(c.a) ? to : c.a, b: hit(c.b) ? to : c.b } : c)) : list);
  const parts = m.parts.map((x, k) => (k === i ? out : x)).map((x) => (Array.isArray(x.links) && from ? { ...x, links: ends(x.links) } : x));
  return { model: { ...m, parts, ...(m.cables ? { cables: ends(m.cables) } : {}) }, id: r.id, node: n };
}

/** An interface's kind as edit_circuit's cable names it to add (#7790): uart, gpio, spi, i2c, mqtt, ps_uart (a Zynq's). */
export const addKey = (a) => (a.ps ? 'ps_uart' : a.kind);
const KIND_NAME = { uart: 'UART', gpio: 'GPIO', spi: 'SPI', i2c: 'I²C', mqtt: 'MQTT', ps_uart: 'PS UART' };

/**
 * The interfaces the board part `p` (its definition `d`) can be given (#6656: its Properties' + UART, + GPIO…; the Cable
 * tool's menu, #7790): [{ kind, ps?, name? }], editInterface's add, in its Properties' order: an FPGA's a UART, GPIO, an
 * SPI and an I²C bus (its module's ports), a Zynq's PS UART; a microcontroller's GPIO (its board's pins), its MQTT (a
 * networked board's), its board's buses. None for a part that is no FPGA's or microcontroller's board.
 */
export function interfaceAdds(p, d) {
  const adds = ADDS[partNodeKind(p, d)];
  return adds ? adds(benchModelOf({ parts: [p] }, { defOf: partDef }).nodes[0]) : [];
}
// (each board's node kind's, by its node `n`: an FPGA's, a microcontroller's; #7846: by kind, not tested by its name)
const ADDS = {
  fpga: (n) => [{ kind: 'uart' }, { kind: 'gpio' }, { kind: 'spi' }, { kind: 'i2c' }, ...(psOfBoard(n.board, n.variant) && !n.interfaces.some((f) => f.ps) ? [{ kind: 'uart', ps: true }] : [])],
  mcu: (n) => { const b = mcuBoard(n.board); return [{ kind: 'gpio' }, ...(b?.network && !n.interfaces.some((f) => f.kind === 'mqtt') ? [{ kind: 'mqtt', name: 'mqtt' }] : []), ...(MCU_KINDS[boardKind(b)] ?? MCU_KINDS.avr).buses.filter((k) => k !== 'i2c' || !b || Object.keys(b.i2cs).length).map((k) => ({ kind: k }))]; },
};

// a bus's signals in its tip's order, and what follows a board's (`spiMapped`: an Explorer 16/32's SPI modules mapped by its program, #6074)
const BUS_SIGNALS = { spi: ['SPI', 'spis', ['sck', 'mosi', 'miso', 'ss']], i2c: ['I²C', 'i2cs', ['scl', 'sda']] };
/** What + SPI or + I²C (`kind`) adds on the processor board `board`: its own buses' names and pins (#10565; core/boards-mcu.js),
 *  the first with its signals' names; null: it has none. */
export function busTip(board, kind) {
  const b = mcuBoard(board), [name, key, signals] = BUS_SIGNALS[kind] ?? [], all = Object.entries(b?.[key] ?? {});
  if (!all.length) return null;
  const named = (x) => signals.map((s) => `${s.toUpperCase()} ${x[s]}`).join(', '), bare = (x) => signals.map((s) => x[s]).join(', ');
  if (all.length === 1) return `Add the board's ${name} bus (${all[0][0]}), the master: ${named(all[0][1])}`;
  return `Add one of the board's ${name} buses, the master: ${all.map(([id, x], i) => `${id} (${i ? bare(x) : named(x)})`).join(' or ')}${kind === 'spi' && b.spiMapped ? ', where the program maps an SPI module' : ''}`;
}

/** The interfaces the bench `m`'s part `id` can be given for a cable (#7790: the Cable tool's menu on a board with none,
 *  edit_circuit's cable): interfaceAdds' that editInterface takes (a microcontroller's buses all added: none), of the
 *  kind `kind` when given (the cable's other end's). */
export function cableAdds(m, id, { path = BENCH_PATH, kind = null } = {}) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(id));
  if (!p) return [];
  return interfaceAdds(p, partDefOf(p)).filter((a) => (!kind || a.kind === kind) && !editInterface(m, p.id, { add: a }, { path }).error);
}

/** Why a cable cannot reach the node `node` (its part with no interface, #7790): none of the interfaces `adds` (cableAdds')
 *  its board takes, of the kind `kind` when given. The Cable tool's console line, edit_circuit's error. */
export const noCableInterface = (node, kind = null) => `${node} has no interface to join, and its board takes no ${kind ? `${KIND_NAME[kind] ?? kind} ` : ''}interface a cable could join`;

/**
 * The bench `m` at `path` with an interface added to its part `id` (a board with none, #7790) for a cable's end, as its
 * Properties add it (editInterface): `key` its kind (addKey's: uart, gpio, spi, i2c, mqtt, ps_uart), one of cableAdds' (of
 * `kind`, the other end's, when given). { model, end (node.iface), line } or { error }: a kind its board does not take
 * refused, with those it takes.
 */
export function addCableInterface(m, id, key, { path = BENCH_PATH, kind = null } = {}) {
  const p = (m.parts ?? []).find((x) => lc(x.id) === lc(id));
  if (!p) return { error: `no part ${id} in the circuit` };
  const node = String(p.label || p.id), adds = cableAdds(m, p.id, { path, kind });
  if (!adds.length) return { error: noCableInterface(node, kind) };
  const a = adds.find((x) => addKey(x) === lc(key));
  if (!a) return { error: `${node} has no interface to join: add one of the kinds its board takes${kind ? ' for this cable' : ''} (${adds.map(addKey).join(', ')})${key ? `, not '${key}'` : ''}` };
  const r = editInterface(m, p.id, { add: a }, { path });
  if (r.error) return r;
  return { model: r.model, end: r.id, line: `${r.id}: ${a.ps ? 'its PS UART' : `${['spi', 'i2c', 'mqtt'].includes(a.kind) ? 'an' : 'a'} ${KIND_NAME[a.kind]} interface`} added to ${node}, for the cable` };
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
