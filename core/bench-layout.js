// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project's layout (#5488, roadmap #5479, docs/SPECIFICATION.md "The general model"): a node is a folder of the one
// multi-device project, never a sub-project. Each node's files (an FPGA node's modules and constraints, a microcontroller's
// C, .py, .hex) live in `<id>/`, the folder named by the node's id (an identifier, core/ident.js isName); the System
// document is at the project's root. Each node has its base language, stored with it in the System document: its new
// sources default to it, its drawings generate it. Languages mix in a node only where the toolchain joins them (VHDL
// with Verilog on an FPGA, C with C++ and assembly on a CPU). One module for the server, the web and the MCP server.
// Isomorphic module (browser + Node).

import { isName } from './ident.js';
import { DEVICE_CLASSES } from './device-classes.js';
import { VIEW_RE } from './drawing-kinds.js';

/** The base languages of each node kind (a device's its class's, core/device-classes.js), its default first (a kind with none has no sources of its own: a terminal, a
 *  circuit, whose drawing is its own). */
export const NODE_LANGS = { fpga: DEVICE_CLASSES.fpga.langs, design: DEVICE_CLASSES.fpga.langs, mcu: DEVICE_CLASSES.mcu.langs, terminal: [], circuit: [], broker: [] };
/** The languages' names, as the interface and the MCP server say them. */
export const LANG_NAMES = { vhdl: 'VHDL', verilog: 'Verilog', c: 'C', cpp: 'C++', micropython: 'MicroPython', asm: 'assembly' };
// what a base language joins in its node (the toolchain's own joins: mixed HDL; gcc's C, C++ and assembly)
const JOINS = { vhdl: ['vhdl', 'verilog'], verilog: ['vhdl', 'verilog'], c: ['c', 'cpp', 'asm'], cpp: ['c', 'cpp', 'asm'], micropython: ['micropython'] };

// a node kind in a sentence
const KIND_TEXT = { fpga: 'an FPGA', design: 'a design', mcu: 'a microcontroller', terminal: 'a terminal', circuit: 'a circuit' };

/** A node kind's languages (none for an unknown kind). */
export const nodeLangs = kind => NODE_LANGS[kind] ?? [];

/** A node's base language: its own when its kind has it, else its kind's default (`preferred`, the project's preferred
 *  HDL, when the kind has it), else null (a kind with no language). */
export function baseLang(node, preferred = null) {
  const langs = nodeLangs(node?.kind);
  if (langs.includes(node?.lang)) return node.lang;
  if (langs.includes(preferred)) return preferred;
  return langs[0] ?? null;
}

/** Why `lang` is not a base language of a node of kind `kind`, or null. */
export function langError(kind, lang) {
  const langs = nodeLangs(kind), what = KIND_TEXT[kind] ?? `a ${kind} device`;
  if (!langs.length) return `${what} has no base language`;
  return langs.includes(lang) ? null : `'${lang}' is not ${what}'s base language: ${langs.join(', ')}`;
}

/** Whether a source in `lang` may sit in a node whose base language is `base` (they mix where the toolchain joins them). */
export const langMixes = (base, lang) => (JOINS[base] ?? []).includes(lang);

/** Why the node `id` cannot take the base language `lang` (#7192, a device's language changed): its sources written by
 *  hand (`sources`, their paths) in a language it does not join, named: a microcontroller's C and MicroPython; null when
 *  it may. An FPGA's always may: its VHDL and Verilog mix, its HDL in the old language staying; its C is Silinx HLS's, made
 *  in either, or its PS's program, in ps/, which its HDL language does not touch (#9670). */
export function langChangeRefusal(id, lang, sources = []) {
  if (NODE_LANGS.fpga.includes(lang)) return null;
  const bad = sources.filter((p) => { const l = sourceLang(p); return l && !langMixes(lang, l); });
  return bad.length ? `${id}: its sources ${bad.join(', ')} cannot run in ${LANG_NAMES[lang] ?? lang}: not changed (rewrite them, or remove them, first)` : null;
}

/** A source file's language by its name: 'vhdl', 'verilog', 'c', 'cpp', 'asm', 'micropython', else null. */
export function sourceLang(path) {
  const p = String(path ?? '');
  if (/\.(vhd|vhdl)$/i.test(p)) return 'vhdl';
  if (/\.(v|vh|sv)$/i.test(p)) return 'verilog';
  if (/\.(cpp|cc|cxx|hpp|ino)$/i.test(p)) return 'cpp';
  if (/\.(c|h)$/i.test(p)) return 'c';
  if (/\.(s|asm)$/i.test(p)) return 'asm';
  if (/\.py$/i.test(p)) return 'micropython';
  return null;
}

/** Why `rel` is not a safe path inside a folder (empty, absolute, a backslash, a NUL, a `.` or `..` part, an empty
 *  part), or null. The server checks its joins again (server/projects.js safeJoin). */
export function relPathError(rel) {
  const s = String(rel ?? '');
  if (!s) return 'an empty path';
  if (/[\\\0]/.test(s) || /^[A-Za-z]:/.test(s)) return `'${s}' is not a project's path`;
  if (s.startsWith('/')) return `'${s}' is an absolute path`;
  if (s.split('/').some(p => p === '' || p === '.' || p === '..')) return `'${s}' escapes its folder`;
  return null;
}

/** The project root's own folders (#7426, the maintainer's decision on #7189): the bench's sources and test benches, the
 *  Library, a device's constraints, Silinx's outputs (build/, #8610: no source is made there) and New Source's guided labs
 *  (labs/, core/ident.js newSourceRefusal); no device's folder (its node's id) may take one of these names, in any case. */
export const RESERVED_NAMES = ['src', 'sim', 'lib', 'constraints', 'build', 'labs'];
/** Why `id` cannot name a device (its folder), being one of the root's own folders, or null. */
export const reservedNameError = (id) => (RESERVED_NAMES.includes(String(id ?? '').toLowerCase()) ? `${String(id).toLowerCase()} is a reserved name of the project (its root's ${RESERVED_NAMES.join(', ')}): name the device otherwise` : null);

/** Where a microcontroller node's build writes its firmware when the node names no .hex of its own (#7787): its folder's
 *  build/, <id>/build/<name>.hex (as a micro:bit's .hex, #6646), never one of its sources (each scan of them leaves a
 *  node's build/ out, as git's .gitignore of a project does): made when it is needed, never shipped. */
export const builtFirmwarePath = (id, name) => `${id}/build/${name}.hex`;

const programName = f => String(f).split('/').pop().replace(/\.\w+$/, '');
/**
 * Why the microcontroller node `node`'s program is not one of its `sources` (those its build chooses among, #11753), or null: the
 * program set as its top is known by its firmware's name in its folder's build/ (core/bench-top.js programFirmware), a Python
 * board's by its own path; no other source of the folder is built or run in its place. None set (no firmware, the build's default
 * <id>/build/<id>.hex, a .hex kept elsewhere, core/bench-plan.js isGivenFirmware; a micro:bit's .hex, every .py of its folder)
 * or no source there: null, as before.
 */
export function missingProgram(node, sources) {
  const fw = String(node?.firmware ?? ''), py = /\.py$/i.test(fw), name = programName(fw);
  if (!sources.length || !(py ? relInNode(fw, node.id) != null : /\.hex$/i.test(fw) && /^build\/[^/]+$/i.test(relInNode(fw, node.id) ?? '') && name !== node.id && !/\.py$/i.test(sources[0]))) return null;
  if (sources.some(f => (py ? f === fw : programName(f) === name))) return null;
  return `${node.id}: its program '${py ? fw : name}' is not in its folder ${node.id}/${py ? '' : ` (its firmware is ${fw})`}: put it back, or set another program as its top`;
}

/** A node's folder (its id), or throws when the id is no identifier (#5446: a node's id names its folders). */
export function nodeDir(id) {
  if (!isName(String(id ?? ''))) throw new Error(`'${id}' is not a device's id: a letter, then letters, digits and _`);
  return String(id);
}

/** A file's path in the project from its path in the node's folder (`<id>/<rel>`), or throws on a bad id or path. */
export function nodePath(id, rel) {
  const dir = nodeDir(id), why = relPathError(rel);
  if (why) throw new Error(why);
  return `${dir}/${rel}`;
}

/** A project path's node folder (its first part when it is a node's id, as ids compare: in any case), or null: a file at
 *  the root (the System document) or in a folder that is no node's. `ids` the System's node ids. */
export function nodeOfPath(path, ids) {
  const s = String(path ?? ''), i = s.indexOf('/');
  if (i <= 0 || relPathError(s)) return null;
  const head = s.slice(0, i).toLowerCase();
  return [...ids].find(id => String(id).toLowerCase() === head) ?? null;
}

/** A project path in the node's folder `id`: its path there, else null. */
export function relInNode(path, id) {
  const s = String(path ?? ''), pre = `${String(id)}/`;
  return s.toLowerCase().startsWith(pre.toLowerCase()) && !relPathError(s) ? s.slice(pre.length) : null;
}

/** A path renamed with its node (`old/…` → `new/…`), others as they are. */
export const renamedPath = (path, from, to) => {
  const rel = relInNode(path, from);
  return rel == null ? path : `${to}/${rel}`;
};

/** The paths of `files` (the project's) in the node `id`'s folder. */
export const nodeFilesOf = (files, id) => files.filter(f => relInNode(f, id) != null);

/** A System's files grouped by node: { root (the files at the root or in no node's folder), nodes: { <id>: [...] } }. */
export function groupByNode(files, ids) {
  const nodes = Object.fromEntries([...ids].map(id => [id, []])), root = [];
  for (const f of files) {
    const id = nodeOfPath(f, ids);
    (id == null ? root : nodes[id]).push(f);
  }
  return { root, nodes };
}

/** A node's renames chained ([{ from, to }] in the order its edits made them: a → b, b → c is a → c). */
function chained(renames) {
  const chain = new Map();   // its id when saved -> its id now
  for (const { from, to } of renames) {
    const origin = [...chain].find(([, now]) => now === from)?.[0] ?? from;
    chain.set(origin, to);
  }
  return chain;
}

/**
 * What saving a System does to its nodes' folders (#5488): { renames: [{ from, to }] (a node's folder renamed with it),
 * removed: [id] (a removed node's folder, deleted when the user says so) }, from the System as it was saved (`before`),
 * as it is (`after`) and the renames its edits made since ([{ from, to }], in order). A rename undone, or whose old id
 * is a node's again, renames nothing; a node added has no folder until its first file (folders are a path's, in every
 * store: git's and a zip's too).
 */
export function layoutPlan(before, after, renames = []) {
  const was = new Set((before?.nodes ?? []).map(n => n.id)), now = new Set((after?.nodes ?? []).map(n => n.id));
  const out = [];
  for (const [from, to] of chained(renames)) if (from !== to && was.has(from) && !now.has(from) && now.has(to) && !was.has(to)) out.push({ from, to });
  const moved = new Set(out.map(r => r.from));
  return { renames: out, removed: [...was].filter(id => !now.has(id) && !moved.has(id)) };
}

/** Where a new source goes in a System (#5488): { node, location, lang } in the node `id`'s folder, else the System's first
 *  FPGA or design node's: its folder's src/ for an FPGA's and a design's, alone or beside others (#11291), a processor's its folder itself
 *  (its sketch, its main.py); a sub-folder `dir`, a test bench's sim or a constraints file's, inside it; a lab's labs at the root; its base language (`preferred`, the project's preferred HDL, when it has none of its own); null when
 *  the System has no such node. New Source's and the MCP's new_source's. */
export function sourcePlace(sys, { id = null, dir = 'src', preferred = null } = {}) {
  const nodes = sys?.nodes ?? [];
  const n = nodes.find(x => x.id === id && (nodeLangs(x.kind).length || x.bench === true || x.library === true)) ?? nodes.find(x => x.kind === 'fpga' || x.kind === 'design');
  if (!n) return null;
  // (the bench's own modules at the project's root, its src/ and sim/, in a design's languages, #7427)
  if (n.bench === true) return { node: n.id, location: dir === 'labs' ? 'labs' : dir || 'src', lang: baseLang({ kind: 'design' }, preferred) };
  // (the Library's, lib/ and its test benches lib/sim/, #7428)
  if (n.library === true) return { node: n.id, location: dir === 'sim' ? 'lib/sim' : 'lib', lang: baseLang({ kind: 'design' }, preferred) };
  const location = dir === 'labs' ? 'labs' : (!dir || dir === 'src') && !nodeLangs(n.kind).includes('vhdl') ? n.id : `${n.id}/${dir || 'src'}`;
  return { node: n.id, location, lang: baseLang(n, preferred) };
}

// The project's Library (#7428, the maintainer's decision on #7189): the modules shared by reference, in lib/ at the
// project's root (their test benches in lib/sim/), usable by any device and by the bench, one file changed for everyone.
// A device uses one by listing it among its Modules (its bench part's `modules`); a device's or the bench's own module
// cannot take a Library module's name. (Here, not a module of its own: the start-up's budget, test/boot-size.test.js.)

/** The Library's folder and its test benches' (#7428). */
export const LIB_DIR = 'lib';
export const LIB_SIM = 'lib/sim';

/** Whether the project path `path` is the Library's (lib/…, as the root's folders compare: in any case). */
export const inLibrary = (path) => /^lib\//i.test(String(path ?? ''));

/** A drawing's file. */
export { VIEW_RE };
// a drawing's module by its file's name (traffic.fsm.json: traffic), as a module's drawing is named
const moduleOf = (path) => String(path).split('/').pop().replace(VIEW_RE, '');

/** The drawings of the Library modules the node `node` lists (its `modules`; the Library's alone, lib/, #7428), among
 *  `files` (the project's paths): { drawings: [paths], missing: [the names of no Library drawing] }. */
export function listedDrawings(node, files = []) {
  const drawings = [], missing = [];
  for (const name of node?.modules ?? []) {
    const f = files.find((p) => VIEW_RE.test(p) && inLibrary(p) && moduleOf(p).toLowerCase() === String(name).toLowerCase());
    if (f) { if (!drawings.includes(f)) drawings.push(f); } else missing.push(name);
  }
  return { drawings, missing };
}

/** Whether the project path `path` is one of the bench's own sources (#7427, #7429): the root's src/ and sim/ (a Circuit
 *  project's, which has no device, its modules). */
export const inBench = (path) => /^(src|sim)\//i.test(String(path ?? ''));

/** The Library as a node (New Source's place, core/bench-layout.js sourcePlace; core/source-types.js deviceKind's
 *  library): its id lib, its modules a design's languages, HDL or drawn. */
export const LIBRARY_NODE = { id: 'lib', kind: 'circuit', library: true };
