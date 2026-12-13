// A project's nodes (#5414, roadmap #5416's phase 2: every project a System): what the Design pane shows as branches and
// the MCP server's project_info says, from one function. Read from the project's System (core/project-bench-model.js, #5416's
// phase 3): an FPGA project or a design and simulation project has one node, derived (nothing written: no
// .sys.json); a multi-device project's nodes are its System document's (its .sys.json, core/bench-doc.js), each with the files
// it uses. Isomorphic module (browser + Node).
import { projectBenchModel } from './project-bench-model.js';
import { nodeFilesOf } from './bench-layout.js';
import { BENCH_PATH, mcuBoard } from './bench-doc.js';
import { partDefOf } from './circuit-parts.js';
import { languageFields, languageOf } from './preferred-language.js';

/** A System node's own files (the project's: its firmware, its circuit; an FPGA node's constraints, an implicit one's
 *  and a System's, #5581), none for the others. */
const nodeFiles = n => (n.kind === 'mcu' ? [n.firmware] : n.kind === 'circuit' ? [n.circuit] : n.kind === 'fpga' || n.kind === 'design' ? [n.constraints] : [])
  .filter(f => typeof f === 'string' && f);

// a node as the Design pane and project_info give it (a System's: its folder and the files in it, #5488)
// (a single device's node as a System's, #7200's step 3: its device too, its folder when its files are in one; a design
// project's node, its files at the root, none)
const shown = (n, tree) => {
  const inFolder = nodeFilesOf(tree, n.id);
  return { id: n.id, kind: n.kind, board: n.board ?? null, ...(n.variant != null ? { variant: n.variant } : {}), ...(n.device ? { device: n.device } : {}),
    ...(n.chip ? { chip: n.chip } : {}),   // (a device's own chip, #6840, #7657: its part and package, xc3s250e-cp132)
    ...(n.within ? { within: n.within } : {}),   // (a sub-circuit's device, #7716: its placement on the bench, U1)
    module: n.kind === 'fpga' || n.kind === 'design' ? n.module ?? null : null, ...(n.lang != null ? { lang: n.lang } : {}),
    // (its language's details, which its badge says, #7544: an FPGA's VHDL standard, a Python board's runtime)
    ...(n.vhdlStandard != null ? { vhdlStandard: n.vhdlStandard } : {}), ...(n.verilogStandard != null ? { verilogStandard: n.verilogStandard } : {}), ...(n.runtime != null ? { runtime: n.runtime } : {}),
    ...(n.langDefault ? { langDefault: true } : {}), files: nodeFiles(n),
    // (a design project's node, the one of no device, device null, and the bench's, its circuit at the project's root (#7426):
    // no folder of their own while they have no file there; by their fields, not their kind's name, #6051)
    ...((n.device === null || n.circuit === BENCH_PATH) && !inFolder.length ? {} : { folder: n.id, inFolder }) };
};

// a bench's parts by their node's id (its text), none when it does not read
const benchParts = text => { try { return new Map((JSON.parse(text).parts ?? []).map(p => [String(p.label || p.id), p])); } catch { return new Map(); } };
// an FPGA node whose part has no language of its own (its (default), #7629): the project's Preferred Language, `langDefault`
// said (a System's normal form gives every FPGA node one, VHDL's); by its part's fields, an FPGA board's or chip's
function withDefaultLanguage(n, pj, parts) {
  const p = parts.get(n.id), d = p ? partDefOf(p) : null;
  if (!p || p.lang != null || !((d?.kind === 'chip' || d?.kind === 'board') && !mcuBoard(d.board))) return n;   // (a microcontroller's chip its board's language, #7685)
  const { vhdlStandard, verilogStandard, ...rest } = n;   // eslint-disable-line no-unused-vars
  return { ...rest, ...languageFields(languageOf(pj)), langDefault: true };
}

/** A project's nodes: { system (its System document's path, or null), nodes: [{ id, kind, implicit?, board, variant?,
 *  device?, chip? (a device's own chip, #7657), within? (a sub-circuit's device's placement, #7716), module, lang, vhdlStandard?, runtime?, langDefault? (#7629: an FPGA's language the project's, none of its own), files, folder and inFolder (a System's node: its folder, the files in it, #5488) }], owned (the files a node uses, shown under it, not among the project's other rows), error
 *  (its System document unreadable, or null) }. `files` the project's paths (its file tree), `texts` their texts (the
 *  System document's at least). A multi-device project with no System document, or one that cannot be read, has no node. */
export function projectDeviceInfo(pj, { files = [], texts = {} } = {}) {
  const { model, system, error } = projectBenchModel(pj, { files, texts });
  const nodes = (model?.nodes ?? []).map(n => shown(withDefaultLanguage(n, pj, benchParts(texts[system])), files));
  return { system, nodes, owned: [...new Set(nodes.flatMap(n => n.files))], error };
}

// The rows of a multi-device project's hierarchy, as every view draws them (#6537): the Design pane (web/js/design-system.js),
// the Simulate and Implement panels (web/js/system-task-tree.js) and the MCP's project_info (`tree`), from one
// description, so that they cannot drift apart. A multi-device project's top is its System; a processor board's single device project's
// (#5756) its board's bench (#6314, #6466: a shield, #5898), else its board. Under it each bench (a circuit node holding
// boards, core/project-assembly.js) where its circuit node is, its devices under it; the other nodes under the top, in
// the System's order. A node with nothing to do in a view is still its row (a terminal, a circuit in Implement).

/**
 * The tree of a System's nodes `nodes` ([{ id, kind }], in the System's order), its benches `assemblies`
 * (core/project-assembly.js's: [{ node, circuit, devices }]), `board` the single device project's processor board (its silinx.json's,
 * core/processor-board.js processorBoardOf), or null: its top row, { kind: 'system', name, children }, { kind: 'bench',
 * node (its circuit node's id), circuit, children } or { kind: 'node', node (its id), children }; a single device project's top
 * also says its board's node (`board`).
 */
export function benchTree({ name = '', nodes = [], assemblies = [], board = null } = {}) {
  // (a single device project: its one microcontroller, the others its bench's circuits)
  const mcus = nodes.filter(n => n.kind === 'mcu');
  const single = board && mcus.length === 1 && nodes.every(n => n.kind === 'mcu' || n.kind === 'circuit') ? mcus[0].id : null;
  const benches = new Map(assemblies.map(a => [a.node, { kind: 'bench', node: a.node, circuit: a.circuit, children: [] }]));
  const benchOf = new Map(assemblies.flatMap(a => a.devices.map(d => [d, a.node])));
  // (a multi-device project's bench its top, #6633: its boards under it, no System row; one with no bench yet its System's)
  const bench = !single ? assemblies.find(a => a.circuit === BENCH_PATH) : null;
  const top = single ? { ...(benches.get(benchOf.get(single)) ?? { kind: 'node', node: single, children: [] }), board: single }
    : bench ? { ...benches.get(bench.node), system: true, name } : { kind: 'system', name, children: [] };
  if (top.kind === 'bench') benches.set(top.node, top);
  for (const n of nodes) {
    const b = benches.get(n.id);
    if (b) { if (b !== top) top.children.push(b); continue; }
    if (top.kind === 'node' && n.id === single) continue;
    // (a single device project's bench holding its board alone, no assembly yet: no row, #6477)
    if (single && n.files?.includes(BENCH_PATH)) continue;
    (benches.get(benchOf.get(n.id)) ?? top).children.push({ kind: 'node', node: n.id, children: [] });
  }
  return top;
}

/** The rows of the tree `top`, each with its depth, in the order they are drawn: [{ row, depth, parent }]. */
export function treeRows(top) {
  const out = [];
  const walk = (row, depth, parent) => { out.push({ row, depth, parent }); for (const c of row.children) walk(c, depth + 1, row); };
  walk(top, 0, null);
  return out;
}

/** The tree `top` said, a row a line, indented by its depth (project_info's text): `label(row)` names a row. */
export const treeText = (top, label) => treeRows(top).map(({ row, depth }) => `${'  '.repeat(depth)}${label(row)}`);
