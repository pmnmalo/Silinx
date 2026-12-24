// Project storage of the browser (single-file) edition, behind one interface (web/js/api-local.js):
// - browserStore: the projects in the browser's localStorage, one entry per project (#4725);
// - folderStore (web/js/folder-store.js): the projects in a folder on the disk that the user picked (File System Access API,
//   Chrome / Edge: a FileSystemDirectoryHandle), each one a normal project folder in the full
//   application's format (silinx.json, src/, sim/, constraints/, build/… as server/projects.js
//   writes them), so the same folder opens in the full application and zips for a submission.
// projectOps(getStore, examples, { beforeMigrate }): the project operations of the API (list, create, open, save,
// read / write / rename / delete files, delete a project) on the store in use.
// No browser global is touched at import time: the unit tests run this in Node with an in-memory
// FileSystemDirectoryHandle (test/fixtures/fs-access-fake.js).

import { DEV_SITE } from './prefs.js';
import { constraintsExtOf } from '../../packages/silinx-fpga/src/parts.js';
import { topForBoard } from '../../core/board-generics.js';
import { resolveBoard } from '../../core/devices.js';
import { DEFAULT_DEVICE, boardsDevice, newProjectJson, newProjectDirs, projectJsonText, isDefaultConstraints } from '../../core/project-defaults.js';
import { ISE_ONLY_OUTPUT, ISE_OUTPUT, describesFiles, projectFile, silinxJsonOf } from '../../core/project-software.js';
import { clone } from '../../core/util.js';   // (a relative path: Node imports this module too, as api-local.js)
import { PROJECT_NAME_RE, projectNameError, sameProject } from '../../core/project-name.js';
import { renameProblem, renamedFile } from '../../core/project-rename.js';
import { gateMessages, hiddenPath, requireGated } from '../../core/import-gate.js';
import { deleteIn, newNameRefusal, renameIn } from '../../core/project-move.js';
import { nameRefusal, savedOver, writeDescription, writeOver, writeRefusal } from '../../core/project-write.js';
import { markUntrusted } from '../../core/trust.js';
import * as trustRecords from './trust-records.js';
import { ANCESTOR_FILE, isProjectId, originOf } from '../../core/project-rev.js';
import { systemOnBench, ON_BENCH, noDevice } from '../../core/project-devices.js';
import { boardRefusal, circuitExample, createRefusal, multiStart, noDeviceStart, requestStart } from '../../core/project-start.js';
import { exampleName } from '../../core/examples.js';
import { newSystemFiles, BENCH_PATH, FOLDER_BENCH_PATH, mcuBoard } from '../../core/bench-doc.js';
import { describedShape } from '../../core/project-migrations.js';
// (a single device's settings on its bench's part, #7191: loaded on first use, not at start-up, #5093)
const deviceSettings = () => import('../../core/device-settings.js');
// (a project read with its bench, or a project of before's in bench/, as the local server's)
const withBenchOf = ({ projectWithBench }, json, files) => projectWithBench(json, files?.[BENCH_PATH] ?? null, files?.[FOLDER_BENCH_PATH] ?? null, files ?? null);

// an example's copy (`json`, `files`: its texts by path, its bench among them) moved into its device's folder (#7013, as the
// server's: core/device-folder.js singleDeviceLayout), or as it is
// an example's files with its bench at the root (#7426, format 4's; an example's of format 3 in bench/), as the server's copy
const rootedBench = (files) => {
  if (files[FOLDER_BENCH_PATH] === undefined || files[BENCH_PATH] !== undefined) return files;
  const { [FOLDER_BENCH_PATH]: bench, ...rest } = files;
  return { ...rest, [BENCH_PATH]: bench };
};
// an example's copy ({ json, files }) with its constraints file named after its top (#8302, core/top-constraints.js)
async function topNamed(made) {
  const r = (await import('../../core/top-constraints.js')).topNamedFiles(made.json, made.files);
  return { json: r.project, files: r.files };
}
const intoDeviceFolder = async (json, files) => (await import('../../core/device-folder.js')).inDeviceFolder(json, files);

// a new project's files with its bench (a Circuit project's, an FPGA single device project's, #6834: core/project-bench.js)
const withBench = async (json, files) => {
  const b = (await import('../../core/project-bench.js')).missingBench(json, Object.keys(files));
  return b ? { ...files, [b.path]: b.text } : files;
};
// an example's copy (New Project's; `ex`: its description and its files' texts): { json, files }, not written yet
async function exampleCopy(ex, { name, device, board, start }) {
  const json = { ...clone(ex.json), name }, fromBoard = json.board;
  // (what it is its bench's, #7925: the example read with its bench's devices)
  const noBoard = boardRefusal((await import('../../core/bench-shape.js')).withBenchDevices(json, ex.files?.[FOLDER_BENCH_PATH] ?? ex.files?.[BENCH_PATH] ?? null), { board, device });   // (a System example, #4702)
  if (noBoard) fail(noBoard);
  // (a Circuit example, #5757: a design project, no board, its constraints file left out, as the server's)
  if (noDeviceStart(start)) {
    const c = circuitExample(json), files = rootedBench(clone(ex.files));
    for (const f of c.drop) delete files[f];
    // (its bench its top module as a chip on a breadboard, its ports on switches, buttons, LEDs, as the server's, #7044)
    const mb = await (await import('../../core/circuit-module-bench.js')).exampleModuleBench(c.project, files);
    if (mb) files['bench.circ.json'] = mb.text;
    return { json: c.project, files: await withBench(c.project, files) };
  }
  if (device) json.device = device;
  // (a board given alone, another than the example's: its own device, as the server's, #10276)
  else if (board && board !== fromBoard) json.device = boardsDevice(board) ?? json.device;
  if (board !== undefined) json.board = board;
  json.files ||= [];
  // a device whose constraints are of another format (the 7-series' XDC, #3142): the example's file left out, the
  // board's written when the project opens (implement.js boardUcf), as the server does
  const files = rootedBench(clone(ex.files)), ext = constraintsExtOf(json.device);
  if (json.constraints && !json.constraints.toLowerCase().endsWith(ext)) {
    delete files[json.constraints];
    json.constraints = json.constraints.replace(/\.[^./]*$/, '') + ext;
  }
  // another board than the example's: its clock and its buttons' and switches' levels as the top's generics,
  // as the server does (core/board-generics.js, #3710)
  if (json.board && json.board !== fromBoard) {
    const design = json.files.filter(f => f.role !== 'sim' && /^(vhdl|verilog)$/.test(f.lang) && typeof files[f.path] === 'string');
    const top = topForBoard(design.map(f => ({ path: f.path, lang: f.lang, text: files[f.path] })), json.top, resolveBoard(json.board, { part: json.device?.part }));
    if (top) files[top.path] = top.text;
    // (gates, a schematic with no generic: an inverter after switches that read '0' when on, as the server's, #9753)
    const g = await (await import('../../core/example-levels.js')).gatesForBoard(json, files, resolveBoard(json.board, { part: json.device?.part }));
    if (g) { Object.assign(files, g.files); if (g.stimuli) json.stimuli = g.stimuli; }
  }
  // (no board: its bench the chip and the circuit the example needs around it, the top's levels its parts', as the
  // server's, #6898: core/chip-bench.js)
  if (!json.board) {
    const c = await (await import('../../core/chip-bench.js')).exampleChipBench(json, files, { from: ex.json.device });
    if (c) { files['bench.circ.json'] = c.text; if (c.top) files[c.top.path] = c.top.text; if (c.constraints) files[c.constraints.path] = c.constraints.text; }   // (its pins chosen by Silinx, #8049)
  }
  // (a board without all the example uses: the parts it lacks on its bench, as the server's, #10324)
  if (json.board) {
    const text = await (await import('../../core/board-example-bench.js')).exampleBoardBench(json, files);
    if (text) files['bench.circ.json'] = text;
  }
  // (in its device's folder, #7063, as the server's: its files moved, its bench's part named by the folder)
  let made = { json, files: await withBench(json, files) };
  made = await intoDeviceFolder(made.json, made.files);
  made = await topNamed(made);   // (its constraints file named after its top, as the server's, #8302)
  return made;
}

import { foldName, PROJECT_FILE } from '../../core/fold-name.js';
import { langOfPath } from '../../core/file-kinds.js';
import { versionField } from '../../core/doc-envelope.js';
import { noteRewrite, textTag } from '../../core/text-tag.js';
import { listed, revisions, sameText, textOf } from './folder-watch.js';
import { captureOf, migrateProject, olderProject, unknownFields } from '../../core/project-json.js';
import { importedBytes, isBytes, keepMark } from '../../core/file-bytes.js';
import { listedDamaged, listedProject, onceListed, readBytes, readText, sourcesOf } from '../../core/project-read.js';
import { newDeviceFolder } from '../../core/import-source.js';
import { cleanPath, fail, isDescriptor, namesOf, notDescriptor, safePath, spelled, under } from './store-paths.js';

export { folderStore, RACY_MS } from './folder-store.js';   // (#405: a module of its own)
export { cleanPath, safePath };

export const NAME_RE = PROJECT_NAME_RE;   // (core/project-name.js, #3538)
// the site's development edition (https://pmnmalo.github.io/Silinx/dev/, built from main): its
// own browser storage, so that a development build never touches the stable edition's projects
// (a workspace folder on the disk can still be opened by both); its settings too (web/js/prefs.js)
export { DEV_SITE };
// (one entry per project, #4725; before, every project in the one entry BROWSER_KEY, which is read and moved out)
const BROWSER_KEY = DEV_SITE ? 'silinx.dev.standalone.fs' : 'silinx.standalone.fs';
const BROWSER_PROJECT_PREFIX = DEV_SITE ? 'silinx.dev.standalone.project:' : 'silinx.standalone.project:';

const langOf = langOfPath;   // (core/file-kinds.js, #4733)
// silinx.json's text, a new empty project's silinx.json: core/project-defaults.js's, as the local server's (#4766)
export { projectJsonText };
/** A new empty project's silinx.json (core/project-defaults.js newProjectJson, as the local server's, #4766). */
export const emptyProjectJson = (name, { device, board } = {}) => newProjectJson(name, { device, board });
const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
const str = (v, dflt = '') => (typeof v === 'string' ? v : dflt);

/**
 * An imported project description (a zip's or a bundle's silinx.json) in the shape the app relies
 * on, as normalizeDoc / normalizeModel do for the drawings (#483): `files` an array of
 * { path, lang, role, vhdlStandard? } with paths inside the project, strings for `top` / `simTop` / `constraints`,
 * the known `device` fields, objects for `stimuli` / `impl`. A field in another shape is dropped, and what the
 * user would miss (a file, the constraints, the capture) is said in `warnings`; one it does not know is kept (#9331). Returns { json, warnings }.
 */
export function normalizeProjectJson(saved, name) {
  const warnings = [];
  const base = emptyProjectJson(name);
  if (!plain(saved)) return { json: base, warnings: [`${PROJECT_FILE} is not a project description: an empty project`] };
  const json = { ...unknownFields(saved), ...base, name };
  const dev = plain(saved.device) ? saved.device : {};
  json.device = { family: str(dev.family, DEFAULT_DEVICE.family), part: str(dev.part, DEFAULT_DEVICE.part), package: str(dev.package, DEFAULT_DEVICE.package), speed: str(dev.speed, DEFAULT_DEVICE.speed) };
  json.board = typeof saved.board === 'string' ? saved.board : null;
  json.top = str(saved.top); json.simTop = str(saved.simTop);
  // (format 3, #7191: a single device's top and constraints on its bench's part, absent here: kept absent, so that its part's
  // are read, never written over by a default)
  const onPart = (versionField(saved) ?? 0) >= 3;
  if (onPart && !('top' in saved)) delete json.top;
  // (format 5, #7892: its board and device on that part too, kept absent the same way)
  const onPartDevice = (versionField(saved) ?? 0) >= 5;
  for (const k of ['board', 'device']) if (onPartDevice && !(k in saved)) delete json[k];
  const seen = new Set();
  json.files = [];
  for (const f of Array.isArray(saved.files) ? saved.files : []) {
    const path = plain(f) ? safePath(f.path) : null;
    if (!path || isDescriptor(path)) { warnings.push(`${PROJECT_FILE}: file path outside the project dropped (${plain(f) ? f.path : JSON.stringify(f)})`); continue; }
    if (seen.has(path)) continue;
    seen.add(path);
    const lang = ['vhdl', 'verilog', 'ucf', 'text'].includes(f.lang) ? f.lang : langOf(path);
    // (a VHDL file's own standard, #6801: none, the project's)
    json.files.push({ path, lang, role: f.role === 'sim' ? 'sim' : 'design', ...(lang === 'vhdl' && (f.vhdlStandard === '93' || f.vhdlStandard === '2008') ? { vhdlStandard: f.vhdlStandard } : {}) });
  }
  if (onPart && !('constraints' in saved)) delete json.constraints;
  else if (saved.constraints == null || saved.constraints === '') json.constraints = null;
  else {
    json.constraints = safePath(saved.constraints);
    if (!json.constraints) warnings.push(`${PROJECT_FILE}: constraints path outside the project dropped (${typeof saved.constraints === 'string' ? saved.constraints : JSON.stringify(saved.constraints)})`);
  }
  const excluded = (Array.isArray(saved.excluded) ? saved.excluded : []).map(safePath).filter(Boolean);
  if (excluded.length) json.excluded = excluded;
  json.stimuli = plain(saved.stimuli) ? saved.stimuli : {};
  // (a project read, made before the Optimization or saying none: Fast, Speed at Normal, #2470; a new one Fast too, #4828)
  json.impl = { ...base.impl, optMode: 'Speed', optLevel: 1, ...(plain(saved.impl) ? saved.impl : {}) };
  if (saved.preferredLanguage === 'vhdl' || saved.preferredLanguage === 'verilog') json.preferredLanguage = saved.preferredLanguage;
  if (saved.vhdlStandard === '2008') json.vhdlStandard = '2008';   // (its VHDL standard, #6147: none, VHDL-93)
  if (saved.verilogStandard === 'sv') json.verilogStandard = 'sv';   // (its Verilog's, #8034: SystemVerilog; none, Verilog)
  if (plain(saved.sourceLanguage)) json.sourceLanguage = saved.sourceLanguage;
  if (plain(saved.system)) json.system = saved.system;   // (a System's Simulation and Emulation Properties, #5581, #5612, #6077)
  if (typeof saved.synthTool === 'string') json.synthTool = saved.synthTool;
  if (captureOf(saved.capture)) json.capture = saved.capture;
  else if (saved.capture != null) warnings.push(`${PROJECT_FILE}: capture dropped: not a logic analyzer's settings`);
  // (its profile, #5440, written whichever it is, #5907; a design and simulation project has no board, #3780; a System
  // project of before #5440, kind system, none; one since, none unless it has a top, or is a processor board's: #5756, #5883)
  // (format 6, #7925: what it is read from its bench; a description of before's profile or kind kept as it says it, read
  // till its bench is, core/project-migrations.js describedShape, #7925 A3)
  const fromBench = (versionField(saved) ?? 0) >= 6;
  delete json.profile;
  // (as its migration reads it: version 1's kind as its profile, none an FPGA's)
  const said = fromBench ? {} : migrateProject(saved);
  for (const k of ['profile', 'kind']) if (typeof said[k] === 'string') json[k] = said[k];
  // (a description of before as its migration reads it, its kind or profile, #7925: one read with its bench's devices, theirs)
  const shape = Array.isArray(saved[ON_BENCH]) ? null : describedShape(saved);
  const none = shape ? shape === 'circuit' : noDevice(saved), system = shape ? ['mcu', 'multi'].includes(shape) : systemOnBench(saved);
  if ((!fromBench || 'board' in saved) && (none || (system && (saved.kind === 'system' || (!saved.top && !mcuBoard(saved.board)))))) json.board = null;
  if (saved.trusted === false) json.trusted = false;   // (a project from outside, #2830: never made trusted by its description)
  // (its id and the origin of a copy, #4205)
  if (isProjectId(saved.id)) json.id = saved.id;
  if (originOf(saved)) json.origin = originOf(saved);
  return { json: clone(json), warnings };
}

/**
 * A zip's entries as the import gate let them through (core/import-gate.js gateZip / gateEntries, #2830) as a
 * project (#483): a .xise (an ISE project, read by `xiseProject(name, text, files)`) or a silinx.json (a Silinx
 * export) at its root; every other file keeps its path, skipped with a warning when it would leave the project;
 * build/ is never imported. Returns { json, files, warnings, missing, ancestor } (missing: the files silinx.json lists
 * that the zip has not; bytes: those of the files text cannot hold, a binary one left out unless `binary`, #9322; the gate's refusals first in the warnings; ancestor: the text of a copy's ANCESTOR_FILE, or
 * null, #4205), not stored.
 */
export function projectFromZip(name, gated, { xiseProject, textOf, binary = true }) {
  const entries = requireGated(gated, 'projectFromZip').map(f => ({ ...f, text: f.text ?? textOf(f) })); textOf = e => e.text;
  // (its silinx.json describing its own files, else its .xise, a silinx.json of settings taken with it, #8837, #8849:
  // core/project-software.js projectFile, as the server's import)
  const pjAny = entries.find(e => e.path === silinxJsonOf(entries.map(x => x.path)));
  const pf = projectFile(entries.map(e => e.path), null, { silinxProject: !pjAny || describesFiles(textOf(pjAny)) });
  const xe = pf?.software === 'xilinx' ? entries.find(e => e.path === pf.path) : undefined;
  const pe = pf ? pjAny : undefined;
  // (a project file the import gate refused: why)
  const refused = gated.refusals.find(x => /(\.xise|(^|\/)silinx\.json)$/i.test(x.path));
  if (!xe && !pe) fail(refused ? `${refused.path}: not imported: ${refused.reason}` : 'the zip contains no .xise (ISE project) and no silinx.json');
  const root = (xe || pe).path.includes('/') ? (xe || pe).path.replace(/\/[^/]*$/, '') : '';
  const rel = p => (!root ? p : p.startsWith(root + '/') ? p.slice(root.length + 1) : null);
  const warnings = gateMessages(gated);
  const files = {}, bytes = {};
  for (const e of entries) {
    const r = rel(e.path);
    if (r === null) continue;
    const k = safePath(r);
    if (!k) { warnings.push(`zip entry outside the project skipped (${r})`); continue; }
    const b = importedBytes(e);
    if (/^build\//.test(k) || (b?.binary && (xe ? ISE_OUTPUT : ISE_ONLY_OUTPUT).test(k))) continue;
    if (b?.binary && !binary) { warnings.push(`${k}: not imported: the browser's storage keeps text files only`); continue; }
    files[k] = textOf(e); if (b && k !== BENCH_PATH) bytes[k] = b.bytes;
  }
  const p = xe ? xiseProject(name, textOf(xe), files) : { json: emptyProjectJson(name), files: {}, warnings: [] };
  warnings.push(...p.warnings);
  // (an ISE project's sources are xiseProject's already; a Silinx export's files are all the zip's: the empty project's
  // default constraints path is not a file, and constraints/top.ucf, the pins, is one to keep, #2894)
  const known = new Set(xe ? p.json.files.map(f => f.path).concat(p.json.constraints) : []);
  // (a Silinx project's .xise beside it not taken, but one its description lists, #8849; ISE's own outputs never: the
  // narrower list for a Silinx project, core/project-software.js ISE_ONLY_OUTPUT)
  let described = new Set();
  if (pe && !xe) try { described = new Set(JSON.parse(textOf(pe).replace(/^\uFEFF/, '')).files.map(f => f?.path)); } catch { /* no list */ }
  for (const [k, v] of Object.entries(files)) if (!known.has(k) && !(/\.xise$/i.test(k) && !described.has(k)) && !ISE_ONLY_OUTPUT.test(k) && !isDescriptor(k) && !(pe && !xe && k === ANCESTOR_FILE)) p.files[k] = v;
  const missing = [];
  if (pe) {
    let saved = null;
    try { saved = JSON.parse(textOf(pe)); } catch { warnings.push(`${PROJECT_FILE} is not valid JSON: ignored`); }
    if (saved !== null) {
      const n = normalizeProjectJson(saved, name);
      warnings.push(...n.warnings);
      // an ISE project exported by Silinx: the settings ISE does not know about come from silinx.json
      p.json = xe ? { ...p.json, board: n.json.board ?? p.json.board, stimuli: n.json.stimuli, preferredLanguage: n.json.preferredLanguage, ...(n.json.vhdlStandard ? { vhdlStandard: n.json.vhdlStandard } : {}), impl: { ...p.json.impl, ...n.json.impl } } : n.json;
      if (!xe) {
        for (const f of n.json.files) if (p.files[f.path] === undefined) missing.push(f.path);
        // (a constraints file not in the zip is missing, but the device's default, a new project's not written yet, #4288, #4356)
        const c = n.json.constraints;
        if (c && !isDefaultConstraints(c, n.json.device, n.json.top) && p.files[c] === undefined && !missing.includes(c)) missing.push(c);
      }
    }
  }
  // a project from outside: trusted only once the user says so (#2830, core/trust.js)
  // (a copy's ancestor, #4205: kept apart by the caller, never a project file)
  for (const k of Object.keys(bytes)) if (p.files[k] !== files[k]) delete bytes[k];   // (left out, or written anew)
  return { json: markUntrusted(p.json), files: p.files, bytes, warnings, missing, ancestor: pe && !xe ? files[ANCESTOR_FILE] ?? null : null };
}

/**
 * An old project bundle (a .silinx.json file: { format: 'silinx-bundle', project, files }, which the browser edition's
 * File ▸ Download Project Bundle made before #3548) as a Silinx zip's entries: its silinx.json and its text files, each
 * with its path, for the import gate and projectFromZip; null for a text that is not one.
 */
export function bundleEntries(text) {
  let b;
  try { b = JSON.parse(text); } catch { return null; }
  if (!plain(b) || b.format !== 'silinx-bundle') return null;
  const files = plain(b.files) ? Object.entries(b.files).filter(([path, data]) => typeof data === 'string' && !isDescriptor(path)) : [];
  // (none: false, not a project description, which projectFromZip says)
  return [{ path: PROJECT_FILE, data: JSON.stringify(b.project ?? false) }, ...files.map(([path, data]) => ({ path, data }))];
}

// ------------------------------------------------------------------ the browser's storage
const storageFull = e => new Error(`browser storage is full or unavailable (${e.message}); export your project (File > Export Project (.zip)…) to keep it`);
const unreadable = e => new Error(`the browser storage could not be read (${e.message})`);
/** The keys of a Storage (a localStorage), [] when it cannot say. */
export function storageKeys(st) {
  if (typeof st?.key !== 'function') return [];
  const out = [];
  for (let i = 0; i < st.length; i++) { const k = st.key(i); if (k != null) out.push(k); }
  return out;
}
/**
 * Projects in localStorage (`storage`), one entry per project (#4725): BROWSER_PROJECT_PREFIX + name holds
 * { json, files: { path: text }, modified }. Nothing is cached: every operation reads its project's entry again and
 * writes it whole, so two tabs (two stores on one storage) keep each other's projects and changes. An entry that cannot
 * be read (the storage failing, its JSON damaged) is an error, never a project to write over; a write that fails
 * changes nothing. The projects of earlier versions, all in the one entry BROWSER_KEY, are moved out to their own
 * entries one by one (each written before it leaves the old entry); one that does not fit stays there, read as before.
 */
export function browserStore(storage = () => globalThis.localStorage) {
  const ls = () => (typeof storage === 'function' ? storage() : storage);
  const keyOf = name => BROWSER_PROJECT_PREFIX + name;
  const getItem = k => { try { return ls().getItem(k); } catch (e) { throw unreadable(e); } };
  const setItem = (k, v) => { try { ls().setItem(k, v); } catch (e) { throw storageFull(e); } };
  const parse = (name, text) => {
    let p;
    try { p = JSON.parse(text); } catch { p = null; }
    if (plain(p) && plain(p.json) && plain(p.files)) return p;
    throw Object.assign(new Error(`project '${name}' is damaged in the browser storage: not read (nor written over)`), { status: 422, damaged: 'its entry in the browser storage cannot be read' });
  };
  // the old entry's projects ({} when none; null when it cannot be read: left as it is)
  const legacy = () => {
    const t = getItem(BROWSER_KEY);
    if (t == null) return {};
    try { const v = JSON.parse(t); return plain(v) ? v : null; } catch { return null; }
  };
  // the old entry's projects moved to entries of their own, each written before it leaves the old entry (a project
  // with an entry already: the entry is the newer); one that does not fit stays
  const migrate = () => {
    const old = legacy();
    if (!old || !Object.keys(old).length) return;
    const left = { ...old };
    for (const [name, p] of Object.entries(old)) {
      try { if (getItem(keyOf(name)) == null) ls().setItem(keyOf(name), JSON.stringify(p)); } catch { continue; }
      delete left[name];
    }
    try { if (Object.keys(left).length) ls().setItem(BROWSER_KEY, JSON.stringify(left)); else ls().removeItem(BROWSER_KEY); } catch { /* moved again next time */ }
  };
  const read = name => {
    migrate();
    const t = getItem(keyOf(name));
    if (t != null) return parse(name, t);
    const old = legacy()?.[name];
    return old && plain(old.json) && plain(old.files) ? old : null;
  };
  // (a name that is none is said so, as the server does, once nothing is there: one of before the rule still opens)
  const get = name => read(name) || (projectNameError(name) ? fail(projectNameError(name)) : fail(`project '${name}' not found`, 404));
  // the project read again, changed, written whole (out of the old entry too when it was there)
  const change = (name, fn) => {
    const p = get(name);
    fn(p);
    p.modified = Date.now();
    setItem(keyOf(name), JSON.stringify(p));
    migrate();
  };
  const names = () => {
    migrate();
    const out = new Set(storageKeys(ls()).filter(k => k.startsWith(BROWSER_PROJECT_PREFIX)).map(k => k.slice(BROWSER_PROJECT_PREFIX.length)));
    for (const n of Object.keys(legacy() || {})) out.add(n);
    return [...out];
  };
  const store = {
    kind: 'browser', label: null,
    // (modified: when it last changed, ms, kept beside it; 0 for one saved before, #1156; a damaged one listed, with why, #9800)
    list: async () => { const { withBenchDevices } = await import('../../core/bench-shape.js'); return names().flatMap(n => { try { const p = read(n); return p ? [{ ...withBenchDevices(p.json, p.files?.[BENCH_PATH] ?? p.files?.[FOLDER_BENCH_PATH] ?? null), name: n, modified: p.modified || 0 }] : []; } catch (e) { return e.damaged ? [{ name: n, damaged: e.damaged, modified: 0 }] : []; } })
      .sort((a, b) => a.name.localeCompare(b.name)); },
    // (a damaged entry is there: its name taken)
    exists: async name => getItem(keyOf(name)) != null || !!legacy()?.[name],
    load: async name => get(name),
    create: async (name, json, files = {}) => {
      if (getItem(keyOf(name)) != null || legacy()?.[name]) fail(`project '${name}' already exists`, 409);
      const p = { json: { ...clone(json), name }, files: Object.fromEntries(Object.entries(files).map(([k, v]) => [cleanPath(k), v])), modified: Date.now() };
      setItem(keyOf(name), JSON.stringify(p));
    },
    saveJson: async (name, json) => change(name, p => { p.json = { ...clone(json), name }; delete p.json.fileTree; delete p.json[ON_BENCH]; }),   // (its bench's devices read from its bench, #7892)
    writeFile: async (name, path, text) => (typeof text === 'string' ? change(name, p => { const f = cleanPath(path); p.files[f] = keepMark(text, p.files[f]); }) : fail(`${path}: the browser's storage keeps text files only`)),
    // a file, or a folder (everything under it)
    removePath: async (name, path) => change(name, p => {
      path = cleanPath(path);
      for (const k of Object.keys(p.files)) if (under(k, path)) delete p.files[k];
    }),
    renamePath: async (name, from, to) => change(name, p => {
      from = cleanPath(from); to = cleanPath(to);
      for (const k of Object.keys(p.files).filter(x => under(x, from))) { const v = p.files[k]; delete p.files[k]; p.files[to + k.slice(from.length)] = v; }
    }),
    // (a damaged one too: its name free again, #9800)
    deleteProject: async name => {
      try { get(name); } catch (e) { if (!e.damaged) throw e; }
      try { ls().removeItem(keyOf(name)); } catch (e) { throw storageFull(e); }
      const old = legacy();
      if (old?.[name]) { delete old[name]; setItem(BROWSER_KEY, JSON.stringify(old)); }
    },
    // Rename Project… (#4641): its entry under the new name, the old one removed only once that is stored
    renameProject: async (from, to) => {
      const p = get(from), was = getItem(keyOf(from));
      const files = Object.fromEntries(Object.entries(p.files).map(([k, v]) => [renamedFile(k, from, to) && !(renamedFile(k, from, to) in p.files) ? renamedFile(k, from, to) : k, v]));
      setItem(keyOf(to), JSON.stringify({ ...p, json: { ...p.json, name: to }, files, modified: Date.now() }));
      // (the old entry not removed: the new one taken back, the project as it was; only while the old one is there whole, #9799)
      if (keyOf(from) !== keyOf(to)) await store.deleteProject(from).catch(e => {
        try { if (getItem(keyOf(from)) !== was) throw e; ls().removeItem(keyOf(to)); } catch { fail(`'${from}' was renamed '${to}', but its old entry could not be removed (${e.message}): '${to}' is complete, delete '${from}'`, 500); }
        throw e;
      });
    },
    // the build's outputs stay in memory in this storage (too large for localStorage)
    writeBuild: async () => {},
    readBinary: async () => null,
    readText: async () => null,
  };
  return store;
}

// ------------------------------------------------------------------ a build's results in build/
// The full application keeps them in the project's build/ folder (server/open-flow.js: reports.json,
// for the Design Summary; server/impl-routes.js: open/fpga-view.json, the FPGA view's model of
// open/routed.xdl). In a workspace folder the browser edition writes and reads back the same files,
// so a build is still there after a reload (in the browser's storage: this session only).
export const BUILD_REPORTS = 'build/reports.json';
export const BUILD_VIEW = 'build/open/fpga-view.json';
// the FPGA view's cache: the browser edition's key, or the full application's (open:<version>:…)
const viewKey = version => `browser:${version}`;
const viewUsable = (c, version) => !!c?.model?.available && (c.key === viewKey(version) || String(c.key).startsWith(`open:${version}:`));

/** Writes a build's results into the project's build/ folder (a store without one: nothing).
 *  report: build/reports.json; view: the FPGA view's model (null: the cache of an earlier one removed). */
export async function saveBuildResults(store, name, { report, view, modelVersion }) {
  if (store.kind !== 'folder') return;
  if (report) await store.writeBuild(name, BUILD_REPORTS, JSON.stringify(report, null, 2) + '\n');
  if (view) await store.writeBuild(name, BUILD_VIEW, JSON.stringify({ key: viewKey(modelVersion), model: view }));
  else await store.removePath(name, BUILD_VIEW);
}

/** The build's results read back from the project's build/ folder: { report, view } (null: none).
 *  The FPGA view only of the Silinx toolchain's routed design (reports.json of an ISE run: none)
 *  and of this model format (modelVersion: packages/silinx-fpga/src/xdl.js MODEL_VERSION). */
export async function readBuildResults(store, name, { modelVersion }) {
  const json = async path => { try { return JSON.parse(await store.readText(name, path)); } catch { return null; } };
  const report = await json(BUILD_REPORTS);
  if (!report || typeof report !== 'object') return { report: null, view: null };
  let view = null;
  if (report.source === 'open' && report.summary?.routed) {
    const c = await json(BUILD_VIEW);
    if (viewUsable(c, modelVersion)) view = c.model;
  }
  return { report, view };
}

// ------------------------------------------------------------------ the project operations
// one operation at a time on a project of a store: this page's, one after the other, and the browser's other tabs' by its
// Web Lock, where it has them (as the versions', web/js/versions-local.js)
const running = new Map();
/** `fn` run while the browser holds the Web Lock `key`: its answer or its error, the error thrown once the lock is let go,
 *  never inside it: Firefox says a lock's callback that fails as an error nobody waits for, the caller's `catch` or not (#9897). */
export const underWebLock = async (locks, key, fn) => {
  const r = await locks.request(key, async () => { try { return { value: await fn() }; } catch (error) { return { error }; } });
  if ('error' in r) throw r.error;
  return r.value;
};
function withProjectLock(store, name, fn) {
  const key = `silinx-project\u0000${store.kind}:${store.label || ''}\u0000${String(name).toLowerCase()}`, web = globalThis.navigator?.locks;
  const run = (running.get(key) || Promise.resolve()).then(() => (web ? underWebLock(web, key, fn) : fn()));
  const tail = run.catch(() => {});
  running.set(key, tail);
  tail.then(() => { if (running.get(key) === tail) running.delete(key); });
  return run;
}
// a file or a folder moved. A rename of its case through another name: a case-insensitive file system has the old name and
// the new one as the same file, which a copy then a removal of the old would lose; its second move failed, the first one
// taken back, else the name it was left with said (#9798)
async function movePath(store, name, from, to) {
  if (from === to) return;
  if (foldName(from) !== foldName(to)) { await store.renamePath(name, from, to); return; }
  const tmp = `${to}.renaming-${Date.now()}`;
  await store.renamePath(name, from, tmp);
  try { await store.renamePath(name, tmp, to); } catch (e) {
    try { await store.renamePath(name, tmp, from); } catch { fail(`'${from}' was not renamed (${e.message}), and it could not be given its name back: it is now '${tmp}', complete: rename it`, 500); }
    throw e;
  }
}
// the operations that read a project, change it and write it, each run whole, as under the local server's project lock: two
// at once each wrote the description they had read, an entry lost (#9795), two saves over one revision both taken (#9796).
// One operation calls another by `ops`, inside the lock it holds
function oneAtATime(ops, S) {
  const locked = fn => async (name, ...a) => withProjectLock(S(), name, () => fn(name, ...a));
  return {
    ...ops,
    // (opened: its migration writes it; read in the middle of a command, nothing is written)
    project: (name, o) => (o?.asIs ? ops.project(name, o) : locked(ops.project)(name, o)),
    ...Object.fromEntries(['saveProject', 'trustProject', 'writeFile', 'renameFile', 'deleteFile', 'deleteProject'].map(k => [k, locked(ops[k])])),
    // (both names held, in one order whoever asks, as the server's)
    renameProject: async (from, to) => {
      const names = [...new Set([from, to].map(n => String(n).toLowerCase()))].sort();
      return names.reduceRight((run, n) => () => withProjectLock(S(), n, run), () => ops.renameProject(from, to))();
    },
  };
}
/** The API's project calls on the store `getStore()` returns (the one in use). */
export function projectOps(getStore, examples = {}, { beforeMigrate = null } = {}) {
  const S = () => getStore();
  // silinx.json read through its migrations (#5907: in memory) and written in this Silinx's version, a version of the
  // project kept before its first save in it (beforeMigrate, as a document's, #5906)
  // (a single device's settings on its bench part, #7191: read into the project as the local server's)
  const asRead = async p => (p && plain(p.json) ? { ...p, json: withBenchOf(await deviceSettings(), migrateProject(p.json), p.files) } : p);
  const loaded = async (name, opts) => asRead(await S().load(name, opts));
  // (a project of a newer Silinx version: read-only, nothing of it written, as the local server's, #7190; build/'s files, a
  // run's outputs, apart)
  const writable = (name, p, path = null) => {
    const refused = writeRefusal(name, p?.json, path);
    if (refused) throw Object.assign(new Error(refused), { status: 409 });
  };
  const refusal = (status, message, more = {}) => { throw Object.assign(new Error(message), { status }, more); };
  // what is at a path: as the project was read, or, in a folder on the disk, there (an empty folder, build/'s)
  const kindOf = (name, p) => f => (p.files[f] !== undefined ? 'file' : Object.keys(p.files).some(k => k.startsWith(`${f}/`)) ? 'folder' : S().kindAt?.(name, f) ?? null);
  // the first hidden file or folder in the folder `f`, as the local server finds it (difference 11, #9761)
  const hiddenIn = (name, p) => async f => (S().hiddenInside ? S().hiddenInside(name, f) : Object.keys(p.files).map(k => (k.startsWith(`${f}/`) ? hiddenPath(k, f) : null)).find(Boolean) ?? null);
  // (kept: its version kept already, core/project-open.js's format 6, #7925)
  const saveJson = async (name, json0, { kept = false, rewrote = null } = {}) => {
    const { [ON_BENCH]: _devs, ...json } = json0;   // eslint-disable-line no-unused-vars (its bench's devices: read, never written, #7892)
    const was = await S().load(name).catch(() => null);
    // (core/project-write.js, as the local server's)
    const over = was?.files?.[BENCH_PATH] ?? null;
    // (a top that is no identifier, of a project of before, is no reason to refuse its other changes: as it is read, a single
    // device's in its bench's part)
    const held = (await asRead(was))?.json ?? null;
    let there = over;   // (the bench's text now: written, and again as it was when silinx.json is not, #9761)
    return writeDescription({
      fail: refusal,
      keepVersion: json_ => beforeMigrate && Promise.resolve().then(() => beforeMigrate(name, { json: json_ })).catch(() => {}),
      writeBench: async text => { await S().writeFile(name, BENCH_PATH, text, { over: there }); there = text; if (text !== over) rewrote?.(over, text); },
      writeJson: j => S().saveJson(name, j),
    }, name, migrateProject(json), { was: was?.json ?? null, next: json, bench: over, kept, held });
  };
  // a new project written whole (New Project, an import), as the local server writes one: a single device's settings on its
  // bench's part (#7191)
  const create = async (name, json, files = {}, opts) => {
    const sp = (await deviceSettings()).benchFromProject(json, files[BENCH_PATH] ?? null);
    return S().create(name, sp ? sp.json : json, sp?.bench ? { ...files, [BENCH_PATH]: sp.bench } : files, opts);
  };
  // (#4735: a folder on the disk's projects: the user's own recorded as trusted, the migration first; none in the
  // browser's own storage, which nothing but Silinx writes)
  const folder = () => (S().kind === 'folder' ? S().label : null);
  const recordOwn = async name => {
    if (folder() === null) return;
    await trustRecords.migrateOnce(folder(), () => S().list());
    trustRecords.record(folder(), name);
  };
  // the project's files as they are listed: build/'s, a run's outputs, never (difference 14, #9761), as the local server's
  const inBuild = f => f.startsWith('build/');
  const treeOf = files => Object.keys(files).filter(f => !inBuild(f)).sort();
  // the project, as it is loaded now, as core/project-read.js reads one
  const placeOf = async name => {
    const p = await loaded(name);
    return {
      fail: refusal,
      names: onceListed(namesOf(p.files)),
      // (a workspace folder's as it is on the disk now, as the local server reads it; build/'s, which no walk reads, from there too)
      text: async key => {
        if (inBuild(key) && S().current) return S().readText(name, key);
        const t = p.files[key], now = S().current && listed(key) ? await S().current(name, key) : t;
        return now == null || !sameText(now, t) ? now : t;
      },
      // (a workspace folder's file; the browser's storage keeps text only)
      bytes: async key => (p.files[key] === undefined && !(inBuild(key) && await kindOf(name, p)(key) === 'file') ? null : await S().readBinary(name, key)
        || fail(`${key}: the browser's storage keeps text files only: an .elf needs a workspace folder (File ▸ Open Workspace Folder…), or give the firmware's .hex`)),
    };
  };
  const revs = revisions();
  const ops = {
    etagOf: revs.of,
    list: async () => Promise.all((await S().list()).map(async (j0) => {
      if (j0.damaged) return listedDamaged(j0.name, j0.damaged, j0.modified || 0);   // (as the server's, #9800)
      // (a single device's top on its bench part, #7191)
      const files = 'top' in j0 ? null : (await S().load(j0.name).catch(() => null))?.files ?? null;
      const j = 'top' in j0 ? j0 : withBenchOf(await deviceSettings(), j0, files);
      return listedProject(j.name, j, j0.modified || 0);
    })),
    load: name => loaded(name),
    create: async ({ name, template: given = 'empty', device, board, start: asked = null, kind = null }) => {
      const template = exampleName(given);   // (an example's old name, #5894)
      if (projectNameError(name)) fail(projectNameError(name));
      // (its start; kind, its older name, no longer taken, #7892: the server's rule and message)
      const r = requestStart({ start: asked, kind });
      if (r.error) fail(r.error);
      const { start } = r;
      // (a circuit, #3780: empty or a Circuit example's, no board, no constraints; multi-device, #4702: empty or a System
      // example's; core/project-start.js, the server's rule and messages)
      const refused = createRefusal(start, template);
      if (refused) fail(refused);
      // (one in another case too: the same folder on a case-insensitive file system, #3538)
      const other = sameProject(await S().list(), name)?.name;
      if (other || await S().exists(name)) fail(`project '${other ?? name}' already exists`, 409);
      if (template && template !== 'empty') {
        const ex = examples[template] || fail(`unknown template '${template}'`);
        const made = await exampleCopy(ex, { name, device, board, start });
        await recordOwn(name);
        await create(name, migrateProject(made.json), made.files);
        return clone(made.json);
      }
      // (a board given alone: its own device, not the default chip, as the server's, #10276)
      if (board && !device && !noDeviceStart(start) && !multiStart(start)) device = boardsDevice(board) ?? undefined;
      // (an FPGA project's files in its device's folder, #7013, as the server's)
      const folder = newDeviceFolder(board, device || DEFAULT_DEVICE);   // (an FPGA project's: core/project-defaults.js; no device: its default chip's, xc3s250e, #7297)
      const json = newProjectJson(name, { device, board, start, folder });   // (core/project-defaults.js, as the server's, #4766)
      await recordOwn(name);
      // (a multi-device project: its System document and its bench, its one node, #6328)
      const sysFiles = multiStart(start) ? Object.fromEntries(newSystemFiles(name, json.preferredLanguage).map((f) => [f.path, f.text])) : {};
      await create(name, json, await withBench(json, sysFiles), { dirs: newProjectDirs(start, folder) });   // (none for multi-device, #6111)
      return clone(json);
    },
    /** A whole project at once (imports, bundles, copies): its description normalised (what it drops
     *  is for the caller to say: normalizeProjectJson), every file's path inside the project. */
    put: async (name, json, files = {}, { bytes = {} } = {}) => {
      if (projectNameError(name)) fail(projectNameError(name));
      const clean = normalizeProjectJson(json, name).json;
      const out = {};
      for (const [k, v] of Object.entries(files)) { const p = cleanPath(k); if (!isDescriptor(p)) out[p] = v; }
      await create(name, migrateProject(clean), out, { bytes });
      return clone(clean);
    },
    project: async (name, { asIs = false } = {}) => {
      let p = await loaded(name, { fresh: true });
      // (a project of before migrated, as the server's, core/project-open.js #7201: its bench, #6834; a single device's files
      // into its device's folder, #7013; a multi-device project onto its bench, #6477; a bench of before renamed, #6788; one
      // version of it as it was kept first, the line that says it returned)
      // (asIs: read in the middle of a command, never migrated, #9369)
      let moved = null;
      if (p && !asIs) {
        const r = await (await import('../../core/project-open.js')).openMigration({
          name, project: p.json, files: treeOf(p.files),
          read: async (f) => p.files[f] ?? '',
          older: async () => olderProject((await S().load(name).catch(() => null))?.json),
          // (its format as stored, #7426: its layout's migration by it)
          version: async () => versionField((await S().load(name).catch(() => null))?.json) ?? 1,
          // (its description as stored when it is of an older format, as saveJson's first save keeps it, #5907, #7925)
          keepVersion: async () => {
            if (!beforeMigrate) return;
            const was = await S().load(name).catch(() => null);
            await Promise.resolve().then(() => beforeMigrate(name, olderProject(was?.json) ? { json: was.json } : undefined)).catch(e => { if (e?.unsettled) throw e; });
          },
          writeProject: (j, o) => saveJson(name, j, o), writeFile: (f, t) => S().writeFile(name, f, t),
          // (onto its empty place, the device's folder's src/ a new project made: that place removed first, as the server's,
          // server/bench-migrate.js, #7298; difference 23, #9761)
          renameFile: async (from, to) => { await S().removeIfEmpty?.(name, to); return ops.renameFile(name, from, to); }, deleteFile: (f) => S().removePath(name, f),
          // (the project as it is now, after a step of the opening: #8302's constraints step in the same opening)
          refresh: async () => { const q = await loaded(name, { fresh: true }); return { project: q.json, files: treeOf(q.files), read: async (f) => q.files[f] ?? '' }; },
        }).catch(async e => { if (!e?.unsettled) throw e; p = await loaded(name, { fresh: true }); return null; });   // (no version kept, the project changing: migrated at its next opening, #9931)
        if (r && !r.refused) { moved = r.moved ?? null; p = await loaded(name, { fresh: true }); }
      }
      return revs.mark({ ...clone(p.json), fileTree: treeOf(p.files), ...(moved ? { moved } : {}) }, p.json);
    },
    // (ifMatch: over the revision read only, its etagOf, else a 412 with the current one, as the local server's, #4726)
    saveProject: async (name, pj, { ifMatch = null } = {}) => {
      const cur = await loaded(name, { fresh: true });
      revs.require(name, cur.json, ifMatch);
      const clean = savedOver({ ...clone(pj), name }, cur.json);
      delete clean.fileTree;
      let bench = null;   // (its bench written again with it, #9474)
      await saveJson(name, clean, { rewrote: (...w) => { bench = w; } });
      const out = revs.mark(clone((await import('../../core/bench-shape.js')).withBenchDevices(clean, cur.files?.[BENCH_PATH] ?? null)), (await loaded(name)).json);   // (its bench's devices, #7892)
      return bench ? noteRewrite(out, ...bench) : out;
    },
    // the user trusts a project from outside (#2830): the vendor tools and programming may run for it
    trustProject: async (name) => {
      const { trusted, madeBy, ...json } = (await loaded(name)).json;   // eslint-disable-line no-unused-vars
      if (folder() !== null) trustRecords.record(folder(), name, typeof json.id === 'string' ? json.id : null);
      await saveJson(name, json);
      return clone({ ...json, name });
    },
    readFile: async (name, path) => readText(await placeOf(name), path),
    // (a file's bytes, a firmware's .elf, #5198)
    readFileBytes: async (name, path) => readBytes(await placeOf(name), path),
    // (data: its text, or its bytes, as the local server's, #9291)
    writeFile: async (name, path, data, { ifMatch = null } = {}) => {
      if (typeof data !== 'string' && !isBytes(data)) fail('text: the whole text of the file');
      const text = typeof data === 'string' ? data : textOf(data);
      const p = await loaded(name);
      // written again: back in the project
      path = notDescriptor(await spelled(p, cleanPath(path)));
      writable(name, p, path);
      const known = p.files[path] ?? null;
      const { converted } = await writeOver({
        fail: refusal,
        kind: kindOf(name, p), tagged: () => known, stored: () => known,
        named: rel => { const misnamed = nameRefusal(rel); if (misnamed) fail(misnamed); },
        keepVersion: () => beforeMigrate && Promise.resolve().then(() => beforeMigrate(name)).catch(() => {}),
        before: () => p.json, after: () => clone(p.json),
        keep: async rel => { const was = await S().readBinary(name, rel) ?? known; return () => (was === null ? S().removePath(name, rel) : S().writeFile(name, rel, was, { over: text })); },
        write: (rel, d) => S().writeFile(name, rel, d, { over: known }),
        save: json => saveJson(name, json),
      }, path, data, text, { ifMatch });
      return { ok: true, tag: textTag(text), ...(converted ? { converted } : {}) };
    },
    renameFile: async (name, from, to) => {
      const asked = { from, to };
      const p = await loaded(name);
      from = notDescriptor(await spelled(p, cleanPath(from)), 'cannot be renamed'); to = notDescriptor(await spelled(p, cleanPath(to), { last: false }), 'cannot be renamed');
      writable(name, p);
      const misnamed = newNameRefusal(to, asked.to);
      if (misnamed) fail(misnamed);
      // (core/project-move.js, as the local server's)
      return renameIn({
        fail: refusal,
        kind: kindOf(name, p), hiddenInside: hiddenIn(name, p),
        names: namesOf(p.files),
        move: (a, b) => movePath(S(), name, a, b),
        project: () => clone(p.json),
        save: async json => { await saveJson(name, json); return clone(json); },
      }, from, to, asked);
    },
    // (trash: into the folder's .trash, where the store keeps one, the folder's: keepsTrash, #3364)
    // mustExist: nothing at that path is a 404, else nothing to do, as the server's (#9761)
    deleteFile: async (name, path, { trash = false, mustExist = false } = {}) => {
      const asked = path;
      const p = await loaded(name);
      path = notDescriptor(await spelled(p, cleanPath(path)), 'cannot be deleted');
      writable(name, p, path);
      // (core/project-move.js, as the local server's)
      let aside = null, bytes = null;
      const was = Object.fromEntries(Object.entries(p.files).filter(([f]) => under(f, path)));
      const trashed = await deleteIn({
        fail: refusal,
        hiddenInside: hiddenIn(name, p), deletesHidden: S().kind === 'browser',
        there: kindOf(name, p), text: f => p.files[f],
        remove: async f => { aside = await S().removePath(name, f, { trash: true, held: trash ? null : b => { bytes = b; } }) || null; return trash ? aside : null; },
        // (from the folder's .trash, or its bytes when it had no room there; the browser's storage has none: as they were read)
        putBack: async () => {
          if (bytes) { await S().writeFile(name, path, bytes, { over: null }); return; }
          if (S().untrash) { if (aside) await S().untrash(name, aside, path); return; }
          for (const [f, t] of Object.entries(was)) await S().writeFile(name, f, t);
        },
        removed: () => (trash || !aside ? null : S().dropTrash(aside)),
        project: () => clone(p.json),
        save: json => saveJson(name, json),
      }, name, path, { trash, mustExist, asked });
      return { ok: true, ...(trashed ? { trashed } : {}) };
    },
    deleteProject: async name => { await S().deleteProject(name); if (folder() !== null) trustRecords.forget(folder(), name); return { ok: true }; },
    // Rename Project… (#4641): the server's checks and messages (core/project-rename.js)
    renameProject: async (from, to) => {
      if (!await S().exists(from)) fail(`project '${from}' not found`, 404);
      const problem = renameProblem(from, to, (await S().list()).map(j => j.name));
      if (problem) fail(problem.message, problem.status);
      if (folder() !== null) trustRecords.moveRecord(folder(), from, to);
      try { await S().renameProject(from, to); } catch (e) { if (folder() !== null) trustRecords.moveRecord(folder(), to, from); throw e; }
      return { name: to };
    },
    sources: async name => {
      const p = await loaded(name);
      // (each by the project's own spelling, as the local server's: SRC/a.vhd is src/a.vhd, an exact name first)
      const at = { fail: refusal, names: onceListed(namesOf(p.files)), text: key => p.files[key] };
      return sourcesOf(p.json.files, f => readText(at, f));
    },
  };
  return oneAtATime(ops, S);
}

/** The projects of a listing ({ name, modified }) by when each was last used, the newest first (#1156): its last change
 *  or, when later, its last opening in this browser (opened: { name: ms }); then by name. Each gets `used` (ms, 0: never). */
export function byLastUsed(list, opened = {}) {
  return list.map(p => ({ ...p, used: Math.max(+p.modified || 0, +opened[p.name] || 0) }))
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name));
}

/** Copies every project of store `from` into store `to`; one already there (same name) is not
 *  copied, nor a damaged one. Returns { copied: [names], skipped: [names] }. */
export async function copyProjects(from, to) {
  const copied = [], skipped = [];
  // (#4735: into a folder on the disk, a project trusted here recorded as trusted there, the folder's migration first)
  if (to.kind === 'folder') await trustRecords.migrateOnce(to.label, () => to.list());
  for (const j of await from.list()) {
    if (j.damaged) continue;   // (it stays where it is, #9800)
    if (await to.exists(j.name)) { skipped.push(j.name); continue; }
    const p = await from.load(j.name);
    if (to.kind === 'folder' && p.json.trusted !== false) trustRecords.record(to.label, j.name, typeof p.json.id === 'string' ? p.json.id : null);
    await to.create(j.name, p.json, { ...p.files });
    copied.push(j.name);
  }
  return { copied, skipped };
}
