// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The guard every way a source enters a device goes through (#7863): New Source and Import Source read the table of the
// kinds each device takes (core/source-types.js DEVICE_SOURCES, DEVICE_IMPORTS), and so does every other way, here: a
// module moved between the devices, the bench and the Library (Move to ▸, a row dragged, Move to Library, Make Local
// Copy), a file renamed or duplicated (its name's end, its kind, changed, or its folder another device's), a file written
// or added through the MCP. A file is judged by its kind: a drawing by its drawing's (a schematic, a state diagram…), any
// other source by its name's end; a file that is no device's source (a note, a symbol, a wave configuration) is not
// judged. One message for a refusal, the interface's and the MCP's: the file, its kind, the device, the kinds it takes.
// A project opened with a file its device does not take is said in the console (misplacedSources), its files left as
// they are. Isomorphic module (browser + Node).
import { DEVICE_IMPORTS, deviceKind, deviceOf, deviceText, importsOf, sourceTypesOf, importRefusal } from './source-types.js';
import { projectBenchModel } from './project-bench-model.js';
import { benchPlaceOf } from './bench-devices.js';
import { nodeOfPath, relInNode, inLibrary, baseLang } from './bench-layout.js';
import { deviceDir } from './import-source.js';
import { deviceRename } from './device-folder.js';
import { oneDevice } from './project-devices.js';
import { BENCH_PATH, FOLDER_BENCH_PATH, mcuBoard, benchFileOf } from './bench-doc.js';
import { isPsPath, PS_IMPORTS } from './zynq-ps.js';
import { TABLE_RE } from './drawing-kinds.js';

// a drawing's file and its source type (New Source's name), its kind in a sentence and in a list
const DRAWINGS = [
  [/\.sch\.json$/i, 'schematic', 'a schematic', 'schematics'],
  [/\.fsm\.json$/i, 'fsm', 'a state diagram', 'state diagrams'],
  [/\.asm\.json$/i, 'asm', 'an ASM chart', 'ASM charts'],
  [/\.pn\.json$/i, 'petri', 'a Petri net', 'Petri nets'],
  [TABLE_RE, 'boolean', 'a truth table', 'truth tables'],
  [/\.circ\.json$/i, 'circuit', 'a circuit', 'circuits'],
  [/\.regs\.json$/i, 'regmap', 'a register map', 'register maps'],
  [/\.lab\.json$/i, 'lab', 'a guided lab', 'guided labs'],
];
// the ends of a data file a microcontroller's file system carries (a Pico's settings.toml), and a drawing's: no source
// of their own, judged by their kind (a drawing) or not at all
const DATA = ['.json', '.txt', '.csv', '.toml'];
// the ends of a source of some device: a file of another end is no source, not judged
const SOURCE_ENDS = new Set([...Object.values(DEVICE_IMPORTS).flat(), ...PS_IMPORTS].filter(e => !DATA.includes(e)).map(e => e.toLowerCase()));
const endOf = (path) => /\.[^./]+$/.exec(String(path ?? ''))?.[0] ?? '';

/** A file's source kind: { type (New Source's name: a drawing's, else null), end (its name's end), a (its kind in a
 *  sentence) }, or null for a file that is no device's source. */
export function sourceKindOf(path) {
  const d = DRAWINGS.find(([re]) => re.test(String(path ?? '')));
  if (d) return { type: d[1], end: '.json', a: d[2] };
  const end = endOf(path);
  return SOURCE_ENDS.has(end.toLowerCase()) ? { type: null, end, a: `a ${end} file` } : null;
}

// whether a file's end is one of `ends` (one with a capital letter, its case too: a sketch's .S is not its .s)
const endIn = (end, ends) => ends.some(e => (e === e.toLowerCase() ? end.toLowerCase() : end) === e);

/** What the kind of device `kind` takes, said: its files' ends and its drawings (an FPGA's `device`: its constraints
 *  file only, importsOf's). */
export function takesText(kind, device = null) {
  const types = sourceTypesOf(kind);
  const ends = importsOf(kind, device).filter(e => e !== '.json');   // (a drawing said by its kind)
  const drawn = DRAWINGS.filter(([, t]) => types.includes(t)).map(d => d[3]);
  const all = [...ends, ...drawn];
  if (!all.length) return 'it takes no source';
  return `it takes ${all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}` : all[0]}`;
}

/**
 * Why the file `path` cannot be a source of the kind of device `kind` (core/source-types.js deviceKind's: fpga, design,
 * bench, library, a microcontroller's architecture), or null: a drawing whose kind the device has no New Source of, a
 * file whose end it does not import. `device` an FPGA's (its family's constraints file), `ps` a path in a Zynq's ps/,
 * `lang` its node's base language (a microcontroller's of MicroPython: its .py too, an Arduino's of an ESP32's program).
 */
export function sourceRefusal(kind, path, { device = null, ps = false, lang = null } = {}) {
  if (!kind) return null;
  const k = sourceKindOf(path);
  if (!k) return null;
  const ends = ps ? PS_IMPORTS : [...importsOf(kind, device), ...(lang === 'micropython' ? ['.py'] : [])];
  if (k.type ? sourceTypesOf(kind).includes(k.type) : endIn(k.end, ends)) return null;
  return `${path}: ${k.a} is not a source of ${deviceText(kind)}: ${takesText(kind, device)}`;
}

/** Why Import Files / import_source copies no file named `name` into the kind of device `kind` (an FPGA's `device`): its
 *  end not one the device imports (importRefusal's), else a drawing of a kind it does not take, as every other way in
 *  (sourceRefusal's: a circuit into an FPGA, #8042), or null. */
export const importFileRefusal = (kind, name, device = null) => importRefusal(kind, name, device) ?? sourceRefusal(kind, name, { device });

// the kind of device of a project's implicit node (a single device's; a design one's, its bench holding no device, #7892)
const implicitKind = (pj, node) => (deviceKind(node) === 'design' ? 'design' : mcuBoard(pj?.board) ? deviceKind({ kind: 'mcu', board: pj.board }) : deviceKind(node));

/**
 * The place a path of the project `pj` is in, as a source's: { id (a device's, 'bench', 'lib'), kind (its kind of
 * device), device (an FPGA's), ps (in a Zynq's ps/) }, or null (a file at the root, in no device's folder, or in one
 * that has no sources: a terminal's). `files` the project's paths, `texts` their texts (its System document's).
 */
export function placeOfPath(pj, path, { files = [], texts = {} } = {}) {
  const p = String(path ?? '');
  // (the bench's own document, bench.circ.json: the bench's, never a device's, a single device's at the root too, #8042)
  if (p === BENCH_PATH || p === FOLDER_BENCH_PATH) return { id: 'bench', kind: 'bench', device: null, ps: false };
  // (by what its bench holds, #7925; a project read without its bench, as it was said to be)
  const at = benchPlaceOf(pj, p, { files, texts });
  if (at !== undefined) return at;
  if (inLibrary(p)) return { id: 'lib', kind: 'library', device: null, ps: false };
  const bench = /^(src|sim)\//i.test(p);
  const { model, implicit } = projectBenchModel(pj, { files, texts });
  if (implicit && model) {
    const node = model.nodes[0], dir = deviceDir(pj);
    // (a single device in its folder: the root's src/ and sim/ the bench's, #7427; one of before at the root: its own)
    if (dir && bench) return { id: 'bench', kind: 'bench', device: null, ps: false };
    const rel = dir ? relInNode(p, dir) : p;
    if (rel == null) return null;
    return { id: node.id, kind: implicitKind(pj, node), device: node.device ?? null, ps: isPsPath(rel) };
  }
  if (bench) return { id: 'bench', kind: 'bench', device: null, ps: false };
  const id = model ? nodeOfPath(p, model.nodes.map(n => n.id)) : null;
  const node = id == null ? null : model.nodes.find(n => n.id === id);
  const kind = node ? deviceKind(node) : null;
  return kind ? { id, kind, device: deviceOf(node), ps: isPsPath(relInNode(p, id)), lang: baseLang(node, pj?.preferredLanguage) } : null;
}

/** Why the file `path` cannot be where it is in the project `pj` (sourceRefusal's, its place placeOfPath's), or null. */
export function pathRefusal(pj, path, opts = {}) {
  const at = placeOfPath(pj, path, opts);
  return at ? sourceRefusal(at.kind, path, at) : null;
}

// whether a file renamed from `a` to `b` keeps its kind (its drawing's, its end) in the same place: never refused, a
// file a device does not take of before too (renamed, it is left as it was)
const sameKind = (pj, a, b, opts) => {
  const ka = sourceKindOf(a), kb = sourceKindOf(b);
  return (ka?.type ?? ka?.end.toLowerCase()) === (kb?.type ?? kb?.end.toLowerCase()) && placeOfPath(pj, a, opts)?.id === placeOfPath(pj, b, opts)?.id;
};

/**
 * A file or a folder renamed or copied from `from` to `to` (Rename, Duplicate, Rename Folder, rename_file): why a file
 * it carries cannot be a source where it goes (pathRefusal's for the first of them), or null; one that keeps its kind in
 * its place never refused. `files` the project's paths (a folder's files among them). The folder of a device is its name: one of
 * several refused, renamed with its device (#11645), but to that very name; one alone on its bench, renamed with its device
 * (#11666, folderDevice), refused where the device's own rename is (deviceRename: a name reserved, taken, no name).
 */
export function renameRefusal(pj, from, to, opts = {}) {
  const a = String(from ?? '').replace(/\/+$/, ''), b = String(to ?? '').replace(/\/+$/, '');
  const inside = (opts.files ?? []).filter(f => f.startsWith(`${a}/`)).map(f => [f, b + f.slice(a.length)]);
  for (const [x, y] of inside.length ? inside : [[a, b]]) {
    const why = sameKind(pj, x, y, opts) ? null : pathRefusal(pj, y, opts);
    if (why) return why;
  }
  const device = deviceOfFolder(pj, a, opts);
  if (device == null || b === device) return null;
  const lone = loneRename(pj, a, b, opts);
  if (lone) return lone.error ?? null;
  return `${a} is the folder of the device ${device}: rename the device in its Properties (Name), its folder goes with it`;
}

// the device whose own folder `a` is (its name), or null
function deviceOfFolder(pj, a, opts) {
  const its = a.includes('/') ? null : (opts.files ?? []).find(f => f.startsWith(`${a}/`)), at = its ? placeOfPath(pj, its, opts) : null;
  return at && !['bench', 'lib'].includes(at.id) && at.id.toLowerCase() === a.toLowerCase() ? at.id : null;
}

// the device alone on its bench named as its folder `a`, renamed `b`: { part (its part's id), from, to }, { error } or null
function loneRename(pj, a, b, opts) {
  if (!oneDevice(pj) || deviceOfFolder(pj, a, opts) !== a) return null;
  let part = null;
  try { part = JSON.parse(opts.texts?.[BENCH_PATH] ?? 'null')?.parts?.find(p => String(p.label ?? '') === a); } catch { /* no bench to read */ }
  const r = part ? deviceRename(pj, b, opts.files, a) : null;
  return r && (r.error || r.from === a) ? { ...r, part: part.id } : null;
}

/** The device alone on its bench that a folder's rename from `from` to `to` renames (#11666: its folder is its name, as its
 *  Properties' Name): { part, from, to }, or null (another folder, a device of several, one refused: renameRefusal's). */
export function folderDevice(pj, from, to, opts = {}) {
  const r = loneRename(pj, String(from ?? '').replace(/\/+$/, ''), String(to ?? '').replace(/\/+$/, ''), opts);
  return r && !r.error ? r : null;
}

// a drawing's generated file (its code, its HDL): next to it, named as it (traffic.fsm.json: traffic.vhd, traffic.c)
const generated = (f, drawn) => drawn.has(f.replace(/\.[^./]+$/, '').toLowerCase());

/** The files of the project `pj` (`files`, with its System's `texts`) its devices do not take: their warnings (a project
 *  opened, #7863: Open Project's warnings), its files left as they are. A drawing's generated file and the build's files are not judged. */
export function misplacedSources(pj, { files = [], texts = {} } = {}) {
  const drawn = new Set(files.filter(f => sourceKindOf(f)?.type).map(f => f.replace(/\.[a-z]+\.json$/i, '').toLowerCase()));
  const out = [];
  for (const f of files) {
    if (/(^|\/)build\//i.test(f) || generated(f, drawn)) continue;
    const at = placeOfPath(pj, f, { files, texts }), why = at ? sourceRefusal(at.kind, f, at) : null;
    // (a circuit in a device's folder, #8042: its place the bench's, Move to ▸ Bench)
    const to = why && sourceKindOf(f)?.type === 'circuit' && !sourceRefusal('bench', f) ? ' to the bench (its row\'s Move to ▸ Bench)' : '';
    if (why) out.push(`${why} (left as it is: move it${to}, or remove it from the project)`);
  }
  return out;
}

/** What the guard reads of the project `name` on the store `P` (server/projects.js's, the page's): { pj, files, texts
 *  (its System document's, its circuits') }, for pathRefusal's and renameRefusal's `opts` (and `pj`). */
export async function guardContext(P, name) {
  const pj = await P.readProject(name), files = await P.fileTree(name), doc = benchFileOf(files), texts = {};
  for (const f of files.filter(x => x === doc || /\.circ\.json$/i.test(x))) { try { texts[f] = await P.readFile(name, f); } catch { /* not read */ } }
  return { pj, files, texts };
}

/** Why the file `path` cannot enter the project `name` where it is (pathRefusal's), read on the store `P`, or null. */
export async function storeRefusal(P, name, path) {
  const g = await guardContext(P, name);
  return pathRefusal(g.pj, path, g);
}
