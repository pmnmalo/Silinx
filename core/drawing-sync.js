// A drawing's HDL file kept in sync with it on the server (#2674), as the interface's editors keep it (web/js/drawings.js
// syncHdlFromAsm / Fsm / Schematic, drawings-tt.js syncHdlFromTt): a drawing (schematic, ASM chart, state diagram,
// truth table, Petri net) is the base of its HDL file (its generatedFile, in the project), which is made from it
// again (core/view-hdl.js viewHdl, the editors' generators) when it changes; a drawing with errors leaves its file as
// it was, stale (#303), and Check Syntax stops on it. A drawing in another language than its file's gets its HDL file
// in that language and the other one removed (drawings.js drawnHdlLanguage); its device's language (else the project's
// Preferred Language, #7191) and a drawing's own (Source Properties) put the drawings in it (drawings-lang.js, #1477, #2254). A drawing made from its
// HDL (base 'hdl') is a view of it, not its base: none of this.
import { benchFileOf } from './bench-doc.js';
import { compile } from './compile.js';
import { circuitPartModules } from './circuit-modules.js';
import { benchModule } from './bench-flatten.js';
import { attachSymbols, isSymbolFile, modulesFromLibrary } from './schdoc.js';
import { VIEW_RE, definesModule, drawingInLanguage, drawnHdlClash, drawnHdlPath, modelLanguage, viewHdl, whyNotMade } from './view-hdl.js';
import { systemOnBench, ownBench } from './project-devices.js';
import { useProjectParts } from './circuit-kicad.js';
import { chipRunner } from './circuit-live-model.js';
import { chipSources } from './device-sources.js';
import { codeName, cpuDrawingRefusal, declaredTwice, deviceScopes, drawingC, drawingNode, isCodeFile, isCpuLang, nodeCodeOpts } from './drawing-code.js';
import { cacheState, drawingHash, readStamp, stampHdl } from './hdl-cache.js';
import { deviceKind, deviceViews } from './source-types.js';
import { checkSymbols } from './symbol-sync.js';
import { sameNameIn } from './fold-name.js';

import { drawingLanguageIn, hdlOf, isSvModel, modelLanguageId, pathDeviceLanguage, ownLanguage, parseSourceLanguage, sourceLanguageIn, withFileChoice } from './preferred-language.js';
import { projectDeviceInfo } from './project-device-info.js';
import { circuitChipsOf } from './circuit-check.js';
import { sourcesWithDrawn } from './drawn-sources.js';
import { loadPrimitives } from './unisim-lazy.js';
import { loadCircuitHdl, needsCircuitHdl } from './circuit-hdl-lazy.js';   // (#9987)
import { benchDrawingsOf, isBenchDrawing, placeTexts } from './bench-hdl.js';
const kindOf = path => VIEW_RE.exec(path)?.[1].toLowerCase();
const indent = path => (kindOf(path) === 'sch' ? 1 : 2);
const isVerilog = file => /\.s?v$/i.test(file);
// whether the project has a file of that name, in any case (src/big.vhd for src/BIG.vhd: one file to a case-insensitive disk)
const taken = (tree, file) => sameNameIn(file, tree) !== null;

/** The project's modules from its HDL sources (the schematics' module symbols), as the editors read them, with their
 *  symbols of their own (<module>.sym.json, #3755). path: as the schematic there sees them, its device's own before others of
 *  their names (#10308). */
export async function projectModules(P, name, hdl = null, path = null) {
  if (path != null) return (await modulesByPath(P, name, hdl))(path);
  hdl ??= (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  let mods;
  let lib;
  try { lib = compile(hdl); mods = modulesFromLibrary(lib, { sources: Object.fromEntries(hdl.map(s => [s.path, s.text])) }); } catch { return {}; }
  // (a circuit's ICs' modules are the circuit's, not the project's, #4216: as the interface's palette)
  for (const n of circuitPartModules(lib, hdl)) for (const k of Object.keys(mods)) if (k.toLowerCase() === n) delete mods[k];
  return attachSymbols(mods, await symbolFiles(P, name));
}

/** projectModules, and the drawings' with no HDL file, theirs made in memory (a bench's, #8219, #9217: core/drawn-sources.js),
 *  as the page's palette has them: a schematic tool's, not the drawings' check's (run after every change). */
export const paletteModules = async (P, name, path = null) => projectModules(P, name, await sourcesWithDrawn(P, name), path);

/** The project's HDL as a circuit's KiCad parts modelled by its modules read it (#4283, #4284): { modules (their ports,
 *  projectModules'), runner (their live models, core/circuit-live-model.js modelRunners) }; {} with no HDL compiled. Its
 *  drawings with no HDL file theirs made in memory (#8219: core/drawn-sources.js), as its flows make it. */
export async function projectHdl(P, name) {
  const hdl = await sourcesWithDrawn(P, name), ids = await placeIds(P, name);
  let lib;
  try { lib = compile(hdl); } catch { return {}; }
  // (a state diagram, an ASM chart, a truth table or a Petri net on the bench run by its own engine, #7194: an ideal
  // chip, core/circuit-live-model.js)
  const fsms = {};
  // (and a schematic by Try it's engine, #8219: core/sch-chip.js, the primitives its palette's flip-flops need loaded)
  for (const f of (await P.fileTree(name)).filter((x) => /\.(fsm|asm|tt|bool|pn|sch)\.json$/i.test(x))) fsms[f] = await P.readFile(name, f).catch(() => '');
  await loadPrimitives();
  // (the project's circuits' chips, #7195: a circuit holding itself through others refused by its Check)
  const circs = {};
  for (const f of (await P.fileTree(name)).filter((x) => /\.circ\.json$/i.test(x))) circs[f] = await P.readFile(name, f).catch(() => '');
  // (a circuit's chip run by the circuit simulation, its sub-circuits to any depth, #7195)
  // (the bench's module, #7780: a chip of it said by the Check)
  return { modules: await projectModules(P, name, chipSources(hdl, ids)), runner: chipRunner({ hdl, drawings: { ...fsms, ...circs }, ids, lib }), circuitChips: circuitChipsOf(circs), bench: benchModule(circs) };
}

/** The project's symbol files: { path: text }. */
async function symbolFiles(P, name) {
  const out = {};
  for (const f of (await P.fileTree(name)).filter(isSymbolFile)) { try { out[f] = await P.readFile(name, f); } catch { /* unreadable */ } }
  return out;
}

// the drawing's model and its HDL file in the project (null: none, or not the drawing's base)
async function linkOf(P, name, path) {
  if (!kindOf(path)) return null;
  let m;
  try { m = JSON.parse(await P.readFile(name, path)); } catch { return null; }
  if (!m || typeof m !== 'object' || m.base === 'hdl' || !m.generatedFile) return null;
  const pj = await P.readProject(name);
  const tree = await P.fileTree(name);
  const target = m.generatedFile;
  // (a drawing's C, #5486: a file of the project folder, not an HDL source of its list)
  if (!tree.includes(target) || !(isCodeFile(target) || (pj.files || []).some(f => f.path === target)) || (pj.excluded || []).includes(path)) return null;
  // (a drawing of the bench: no HDL file, #8219; one of before's, migrated when the project opens, core/bench-hdl-migrate.js)
  if (isBenchDrawing(pj, path, { files: tree, texts: await placeTexts(tree, f => P.readFile(name, f)) })) return null;
  // (a circuit's parts: the project's KiCad parts too, #4280)
  if (kindOf(path) === 'circ') await useProjectParts(P, name);
  return { m, target, tree };
}

// a drawing's node (nodeOfDrawing's) that has no hardware view of it, not a microcontroller's (its program made from it
// instead): a node that is no device (a circuit, a processor board's shield), #6160
const noHdlNode = at => !!at && !isCpuLang(at.lang) && !deviceViews(deviceKind(at.node)).gates;

// a file's path => projectModules as a schematic there sees them: compiled once, and once more a device where a name is
// declared twice (#10308)
async function modulesByPath(P, name, hdl = null) {
  hdl ??= (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  const at = declaredTwice(hdl) ? (await scopesOf(P, name)).modulesAt(hdl, hdl, all => all) : () => hdl, made = new Map();
  return path => { const srcs = at(path); if (!made.has(srcs)) made.set(srcs, projectModules(P, name, srcs)); return made.get(srcs); };
}
// whose the project's files are (core/drawing-code.js deviceScopes)
async function scopesOf(P, name) {
  const files = await P.fileTree(name), texts = {};
  for (const f of [benchFileOf(files)].filter(Boolean)) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable: no System */ } }
  return deviceScopes(await P.readProject(name), { files, texts });
}

/** The devices of the project's bench whose folders may each have a module of one name (deviceScopes' ids). */
export const placeIds = async (P, name) => (await scopesOf(P, name)).ids;

/** A drawing's node in its project's System (core/drawing-code.js drawingNode: { node, lang }), or null. */
export async function nodeOfDrawing(P, name, path) {
  const tree = await P.fileTree(name);
  const texts = {};
  for (const f of [benchFileOf(tree)].filter(Boolean)) { try { texts[f] = await P.readFile(name, f); } catch { /* unreadable: no System */ } }
  return drawingNode(await P.readProject(name), path, { files: tree, texts });
}

/** A drawing's HDL file made again from it (its C in a CPU node, #5486): { target, written, removed, stale: its errors'
 *  text or null, messages } (null: a drawing with no HDL file in the project, or not a drawing). Its HDL file is a cache
 *  of it (#5872, core/hdl-cache.js): written with its silinx-sync line; one changed outside Silinx (its text not the
 *  line's) or of before that line, not the drawing's, kept in a version first (kept: its number; a warning for the
 *  first); its text the drawing's but its line not (a file of before): written, stamped (nothing said); the drawing's layout
 *  changed alone (the same HDL): left as it is. fast: nothing made for a file made from the drawing as it is and not
 *  changed since (a check's); outside: the drawing changed outside Silinx, said; own: its HDL file changed by Silinx
 *  itself (a rename's), not kept. */
export async function syncDrawing(P, name, path, modules = null, { fast = false, outside = false, own = false } = {}) {
  const link = await linkOf(P, name, path);
  if (!link) return null;
  const at = await nodeOfDrawing(P, name, path);
  if (isCpuLang(at?.lang)) return syncCode(P, name, path, link, at);
  if (noHdlNode(at)) return null;   // (a node that is no device: its drawing alone, #6160)
  const { m, target, tree } = link;
  const modsOf = async () => modules || (kindOf(path) === 'sch' ? await projectModules(P, name, null, path) : {});
  // in another language than its file's: its HDL file in that language, the other one removed
  // (SystemVerilog's .sv, Verilog's .v, #8034)
  if (m.lang && (isVerilog(target) !== (m.lang === 'verilog') || (m.lang === 'verilog' && /\.sv$/i.test(target) !== isSvModel(m)))) {
    if (needsCircuitHdl(path)) await loadCircuitHdl();
    const r = drawingInLanguage(path, JSON.stringify(m), modelLanguageId(m, m.lang), { modules: await modsOf() });
    const L = m.lang === 'verilog' ? (isSvModel(m) ? 'SystemVerilog' : 'Verilog') : 'VHDL';
    if (!r.hdl || r.errors.length) return { target, written: null, removed: null, stale: r.errors.map(e => e.replace(`${path}: `, '')).join('; '), ...(r.notLoaded ? { notLoaded: true } : {}), messages: [`WARNING: ${target} not made in ${L} yet: ${r.notLoaded ? '' : `${path} has errors: `}${r.errors.map(e => e.replace(`${path}: `, '')).join('; ')}`] };
    if (taken(tree, r.target)) return { target, written: null, removed: null, stale: null, messages: [`WARNING: the HDL of ${path} is not made in ${L}: ${r.target} exists already`] };
    await P.deleteFile(name, target);
    await P.writeFile(name, r.target, await stampHdl(r.hdl, await drawingHash(r.text), m.lang));
    await P.writeFile(name, path, r.text);
    return { target: r.target, written: r.target, removed: target, stale: null, messages: [`${path}: its HDL is now in ${L}, ${r.target} (${target} removed)`] };
  }
  const had = await P.readFile(name, target).catch(() => null);
  // (own: its HDL file changed by Silinx itself, a rename's: not an edit of the user's)
  const read = had === null ? null : await cacheState(had, m);
  const state = own && (read === 'edited' || read === 'unknown') ? 'drawing' : read;
  const unchanged = { target, written: null, removed: null, stale: null, messages: [] };
  const dh = await drawingHash(m);
  const seen = `${name}\0${target}`, sig = `${dh}:${had}`;
  // (a check's, #5872: made from the drawing as it is and not changed since, or found the drawing's already, nothing)
  if (fast && (state === 'fresh' || (state === 'drawing' && verified.get(seen) === sig))) return unchanged;
  if (needsCircuitHdl(path)) await loadCircuitHdl();
  const r = viewHdl(path, JSON.stringify(m), { modules: await modsOf(), linked: () => false });
  if (r.errors.length) {
    const why = r.errors.map(e => e.replace(`${path}: `, '')).join('; ');
    return { target, written: null, removed: null, stale: why, ...(r.notLoaded ? { notLoaded: true } : {}), messages: [`WARNING: ${target} not updated: ${r.notLoaded ? '' : `${path} has errors: `}${why}`] };
  }
  const want = await stampHdl(r.text, dh, isVerilog(target) ? 'verilog' : 'vhdl');
  if (had === want) return unchanged;
  const body = had === null || readStamp(had).body !== readStamp(want).body;
  // (the drawing's layout changed, its HDL the same: the file left as it is, no change in git; its check remembered)
  if (!body && state === 'drawing') { remember(seen, sig); return unchanged; }
  // (its text changed outside Silinx, or a file of before #5872 not the drawing's: kept in a version, then the drawing's)
  const kept = had !== null && body && (state === 'edited' || state === 'unknown') ? await keepVersion(P, name, editedLabel(target)) : null;
  await P.writeFile(name, target, want);
  // (only its line new: a file of before #5872, or its line changed by hand, its text the drawing's)
  if (!body) return { ...unchanged, written: target, stamped: target };
  const done = { target, written: target, removed: null, stale: null, ...(kept ? { kept: kept.id ?? null } : {}) };
  if (state === 'edited') return { ...done, messages: [editedWarning(target, path, kept)] };
  const before = kept ? ` (${kept.id ? `its text before, from a file with no silinx-sync line, is kept in version ${kept.id}` : `its text before could not be kept in a version: ${kept.error}`})` : '';
  const why = outside && state === 'drawing' ? ' (the drawing was changed outside Silinx)' : '';
  return { ...done, messages: [`${target} updated from ${path}${why}${before}`] };
}

/** Every drawing of the project checked against its HDL file (#5872), as the project is opened, the project's folder
 *  changes or before a flow runs: one made from the drawing as it is and not changed since left as it is (its
 *  silinx-sync line's hashes), the others made again (syncDrawing's: an HDL file changed outside Silinx kept in a
 *  version, the drawing winning; a drawing with errors leaves its file, stale, and the flows stop on it). A drawing with
 *  no HDL file in the project is left as it is (adoptDrawing's, as the interface's opening); `make` (a flow's, a badge's,
 *  #7708): a CPU node's drawing's missing code made, deleted code too; a flow's, of every drawing, warns of several drawings
 *  that name one HDL file (twice: their paths, #12238). only: these drawings. The
 *  schematics last (the modules they use made first). Then the modules' symbols put in step with their interfaces, and
 *  the schematics' instances of the modules made again flagged when out of date (core/symbol-sync.js). { results: [{
 *  path, ...syncDrawing's }] (those that did or said something; a symbol file's, a schematic's flagged instances:
 *  instances), written: [the files written], messages }. */
// a CPU node's drawing's missing code made (adoptDrawing's, deleted code too), or null when it was not made; an FPGA's
// HDL as before (#231: made as the interface reads the project; make_target)
async function made(P, name, f) {
  if (!isCpuLang((await nodeOfDrawing(P, name, f))?.lang)) return null;
  const r = await adoptDrawing(P, name, f, { deleted: true });
  return r?.written ? r : null;
}

export async function checkDrawings(store, name, { only = null, make = false } = {}) {
  const P = readOnce(store);
  const pj = await P.readProject(name);   // (not its bench: no HDL, #6834; nor its bench's drawings, #8219)
  const onBench = await benchDrawingsOf(P, name);
  const drawings = (await P.fileTree(name)).filter(f => kindOf(f) && (!only || only.includes(f)) && !ownBench(pj, f) && !onBench(f))
    .sort((a, b) => (kindOf(a) === 'sch') - (kindOf(b) === 'sch') || a.localeCompare(b));
  const out = { results: [], written: [], messages: [] };
  const changed = [], from = new Map();   // (from: an HDL file -> the drawings it is made from, in this order)
  for (const r of await toVhdl2008(P, name, drawings)) {
    out.results.push(r);
    for (const w of [r.path, r.written, r.removed]) if (w && !out.written.includes(w)) out.written.push(w);
    out.messages.push(...r.messages);
  }
  for (const f of drawings) {
    // (make: a flow's or a badge's, #7708: a CPU node's drawing whose code is missing, never made or deleted, gets it first;
    // one that cannot be made, its errors or a file in the way, left to its editor and its row)
    const r = await syncDrawing(P, name, f, null, { fast: true, outside: true }) ?? (make ? await made(P, name, f) : null);
    if (r?.target && !r.stale) from.set(r.target, [...from.get(r.target) ?? [], f]);
    if (!r || (!r.written && !r.removed && !r.messages.length)) continue;
    out.results.push({ path: f, ...r });
    for (const w of [r.written, r.removed]) if (w && !out.written.includes(w)) out.written.push(w);
    out.messages.push(...r.messages);
    if (r.written && !r.stamped) { try { changed.push(JSON.parse(await P.readFile(name, f)).name); } catch { /* not its JSON */ } }
  }
  // (a flow's: a file of several drawings has the last one's, #12238)
  for (const [target, paths] of make && !only ? from : []) if (paths.length > 1) {
    const messages = [twiceWarning(target, paths)];
    out.results.push({ path: paths.at(-1), target, written: null, removed: null, stale: null, twice: paths, messages });
    out.messages.push(...messages);
  }
  // the symbols in step with their modules, the schematics' instances of the modules made again flagged (#5872)
  if (changed.length || (await P.fileTree(name)).some(isSymbolFile)) {
    const s = await checkSymbols(P, name, await modulesByPath(P, name), { changed: changed.filter(Boolean) });
    for (const f of s.written) { out.written.push(f); out.results.push({ path: f, target: f, written: f, removed: null, stale: null, messages: s.messages.filter(m => m.startsWith(`${f} `)) }); }
    for (const x of s.stale) out.results.push({ path: x.path, target: null, written: null, removed: null, stale: null, instances: { module: x.module, ids: x.instances }, messages: s.messages.filter(m => m.startsWith(`WARNING: ${x.path}: `) && m.includes(` of ${x.module} `)) });
    out.messages.push(...s.messages);
  }
  return out;
}

// The store P of one check (#7571): the project, its file tree and its sources read once, not again for each drawing (four
// reads of the whole project a drawing, each a request of the page's, walking the whole project in a workspace folder of
// the browser edition's); what writes (a file written, removed, renamed, the project or a version saved) reads them again.
// Each read gets a copy of its own, as the store's.
const READS = new Set(['readProject', 'fileTree', 'readSources']);
const PASSING = new Set(['readFile', 'readFileBytes']);
const copy = (v) => { try { return structuredClone(v); } catch { return v; } };
function readOnce(P) {
  const kept = new Map();
  const once = (k) => (n) => {
    const key = `${k}\0${n}`;
    if (!kept.has(key)) kept.set(key, Promise.resolve(P[k](n)).catch((e) => { kept.delete(key); throw e; }));
    return kept.get(key).then(copy);
  };
  const writes = (k) => async (...a) => { kept.clear(); try { return await P[k](...a); } finally { kept.clear(); } };
  const out = {};
  for (const k of Object.keys(P)) {
    const f = P[k];
    out[k] = typeof f !== 'function' ? f : READS.has(k) ? once(k) : PASSING.has(k) ? (...a) => P[k](...a) : writes(k);
  }
  return out;
}

// a multi-device project's devices, their languages resolved (core/project-device-info.js: an FPGA of none of its own the
// project's, #7629) for core/preferred-language.js pathDeviceLanguage (a VHDL-93 FPGA's drawings in VHDL-93, #7723,
// #7727): { nodes }, or null (a single device's language is the project's, #7191)
export async function devicesOf(P, name, pj) {
  if (!systemOnBench(pj)) return null;
  const tree = await P.fileTree(name), f = benchFileOf(tree);
  return { nodes: projectDeviceInfo(pj, { files: tree, texts: f ? { [f]: await P.readFile(name, f).catch(() => '') } : {} }).nodes };
}

// The drawings in VHDL-2008 (their own, else their device's, #7723, else the project's) whose model does not say it, from before #6820 (its
// HDL VHDL-93's, its combinational processes' lists): put in it, their HDL made again, process(all) (#6836); not those
// in Verilog, made from their HDL, or in a processor's node (its C); said when their HDL changed (a truth table's has no
// process). [{ path, ...syncDrawing's, messages }]
async function toVhdl2008(P, name, drawings) {
  const pj = await P.readProject(name), out = [], sys = await devicesOf(P, name, pj);
  for (const f of drawings) {
    if (drawingLanguageIn(pj, sys, f) !== 'vhdl-2008') continue;
    let m;
    try { m = JSON.parse(await P.readFile(name, f)); } catch { continue; }
    if (m.base === 'hdl' || modelLanguage(m) !== 'vhdl' || m.vhdlStandard === '2008' || isCpuLang((await nodeOfDrawing(P, name, f))?.lang)) continue;
    let r;
    if (needsCircuitHdl(f)) await loadCircuitHdl();
    try { r = drawingInLanguage(f, JSON.stringify(m), 'vhdl-2008'); } catch { continue; }
    if (!r) continue;
    await P.writeFile(name, f, JSON.stringify({ ...r.model, generatedFile: r.from || undefined }, null, indent(f)));
    const s = r.from ? await syncDrawing(P, name, f) : null;
    out.push({ target: s?.target ?? null, written: s?.written ?? null, removed: s?.removed ?? null, stale: s?.stale ?? null, path: f,
      messages: s?.written ? [`${f} is in VHDL-2008, ${ownLanguage(pj, f) ? 'its own' : pathDeviceLanguage(pj, sys, f) ? "its device's" : "its project's"}: its HDL made in it (process(all))`, ...s.messages] : s?.messages || [] });
  }
  return out;
}

// the HDL files found to be their drawing's as it is, their line's drawing hash an older one (its layout changed since):
// `project\0file` -> `drawing hash:file's text`, a check's fast way past them (a few hundred at most)
const verified = new Map();
function remember(key, sig) {
  verified.delete(key);
  verified.set(key, sig);
  if (verified.size > 500) verified.delete(verified.keys().next().value);
}

// the label of the version kept before an HDL file changed outside Silinx is made again from its drawing (#5872)
const editedLabel = target => `${target} changed outside Silinx`;

// a version of the project as it is (the HDL file changed outside Silinx in it), before its drawing's HDL replaces it:
// { id } or { error } (a store with no versions: none kept)
async function keepVersion(P, name, label) {
  if (!P.saveVersion) return { error: 'no versions here' };
  try { return { id: (await P.saveVersion(name, { reason: 'before-regenerate', label, author: 'Silinx' })).version.id }; } catch (e) { return { error: e.message }; }
}

// the warning of several drawings whose HDL file is the same one (#12238)
const twiceWarning = (target, paths) => `WARNING: ${target} is made from ${paths.length} drawings, ${paths.join(', ')}: this run uses ${paths.at(-1)}. Remove from the project those you do not want, and run again.`;
// the warning of an HDL file changed outside Silinx, made again from its drawing (#5872)
function editedWarning(target, path, kept) {
  const where = kept.id ? `the changed file is kept in version ${kept.id} ("${editedLabel(target)}")` : `the changed file could not be kept in a version: ${kept.error}`;
  return `WARNING: ${target} was changed outside Silinx: made again from ${path}, the drawing being its source; ${where}.`;
}

// a drawing's code made again (its file the C or the MicroPython, or its HDL from before its node's language was C,
// or its other language's code: its node's language's instead); the node's program its user's, which calls it (no
// sketch made from the drawings since #7197)
const syncCode = async (P, name, path, link, at) => withClashes(P, name, at, await codeAgain(P, name, path, link, at));

// the result's messages followed by the pins two of the node's drawings take, one writing it, when the drawing's code was
// written (#7239: the generated sketch's warning until #7197, core/device-units.js pinClashes)
async function withClashes(P, name, at, r) {
  if (!r?.written || (at.lang !== 'c' && at.lang !== 'cpp')) return r;   // (a MicroPython node's program: no C units')
  const U = await import('./device-units.js');
  const files = U.unitSources(await P.fileTree(name), at.node.id);
  const units = U.unitsOf(Object.fromEntries(await Promise.all(files.map(async (f) => [f, await P.readFile(name, f).catch(() => '')]))));
  const warn = U.pinClashes(at.node.id, units).map((w) => `WARNING: ${w}`);
  return warn.length ? { ...r, messages: [...r.messages, ...warn] } : r;
}

async function codeAgain(P, name, path, { m, target, tree }, at) {
  const r = drawingC(path, JSON.stringify(m), { lang: at.lang, ...nodeCodeOpts(at.node) });
  const ext = f => /\.(\w+)$/.exec(f)?.[1].toLowerCase();
  const warn = r.warnings.map(w => `WARNING: ${w}`);
  if (r.errors.length) {
    const why = r.errors.map(e => e.replace(`${path}: `, '')).join('; ');
    return { target, written: null, removed: null, stale: why, messages: [`WARNING: ${target} not updated: ${path} has errors: ${why}`] };
  }
  // (its code with its silinx-sync line, as an HDL file's, #7647: a change by hand found, kept in a version)
  const dh = await drawingHash(m), want = await stampHdl(r.text, dh, at.lang);
  if (!isCodeFile(target) || ext(target) !== ext(r.target)) {
    if (taken(tree, r.target)) return { target, written: null, removed: null, stale: null, messages: [`WARNING: the ${codeName(at.lang)} of ${path} is not made: ${r.target} exists already`] };
    await P.writeFile(name, r.target, want);
    await P.deleteFile(name, target);
    await P.writeFile(name, path, JSON.stringify({ ...m, generatedFile: r.target }, null, indent(path)));
    return { target: r.target, written: r.target, removed: target, stale: null, messages: [`${path}: its device's language is ${codeName(at.lang)}: its file is now ${r.target} (${target} removed)`, ...warn] };
  }
  const had = await P.readFile(name, target).catch(() => null);
  if (had === want) return { target, written: null, removed: null, stale: null, messages: warn };
  const state = had === null ? null : await cacheState(had, m), body = had === null || readStamp(had).body !== readStamp(want).body;
  // (the drawing's layout changed, its code the same: the file left as it is, as an HDL file, #5872)
  if (!body && state === 'drawing') return { target, written: null, removed: null, stale: null, messages: warn };
  // (its text changed outside Silinx, or one of before #7647 not the drawing's: kept in a version, then the drawing's)
  const kept = had !== null && body && (state === 'edited' || state === 'unknown') ? await keepVersion(P, name, editedLabel(target)) : null;
  await P.writeFile(name, target, want);
  // (only its line new: a file of before, its text the drawing's)
  if (!body) return { target, written: target, removed: null, stale: null, stamped: target, messages: warn };
  if (state === 'edited') return { target, written: target, removed: null, stale: null, ...(kept?.id ? { kept: kept.id } : {}), messages: [editedWarning(target, path, kept), ...warn] };
  return { target, written: target, removed: null, stale: null, ...(kept?.id ? { kept: kept.id } : {}), messages: [`${target} updated from ${path}`, ...warn] };
}

// a drawing with no file in a CPU node gets its C or its MicroPython (adoptDrawing's): a schematic, a circuit, a register
// map refused, said
async function adoptCode(P, name, path, m, at) {
  const none = messages => ({ target: null, written: null, removed: null, stale: null, messages });
  const refusal = cpuDrawingRefusal(path, at.lang);
  if (refusal) return none([`WARNING: ${refusal}`]);
  const r = drawingC(path, JSON.stringify(m), { lang: at.lang, ...nodeCodeOpts(at.node) });
  if (r.notMade) return none(r.errors.map(e => `WARNING: ${e}`));   // (a PIC24's C, #5552)
  // (with errors: no code until it has none, said as an FPGA's drawing's, #7645)
  if (r.errors.length) {
    const why = r.errors.map(e => e.replace(`${path}: `, '')).join('; ');
    return { target: null, written: null, removed: null, stale: why, messages: [`WARNING: ${path} has no ${codeName(at.lang)} file yet: it has errors: ${why}`] };
  }
  if (!r.text) return null;
  if (taken(await P.fileTree(name), r.target)) return none([`WARNING: ${path} has no ${codeName(at.lang)} file: ${r.target} exists already`]);
  await P.writeFile(name, r.target, await stampHdl(r.text, await drawingHash(m), at.lang));   // (its silinx-sync line, #7647)
  await P.writeFile(name, path, JSON.stringify({ ...m, generatedFile: r.target }, null, indent(path)));
  return { target: r.target, written: r.target, removed: null, stale: null, messages: [`${r.target} generated from ${path}`, ...r.warnings.map(w => `WARNING: ${w}`)] };
}

/** A drawing with no HDL file gets it (#207, #3184), as the interface's adoptDrawnHdl gives it when the project is
 *  loaded: the HDL made from it written next to it (drawnHdlPath, which registers the module in the project) and the
 *  drawing linked to it (generatedFile). Not when it has errors (a module by itself until it has none), nor for a
 *  drawing made from its HDL: null. Nor when that file is there already or another HDL file of the project defines its
 *  module (#230: resolved from its menu): said, as the interface says it (#4693), { target: null, written: null,
 *  clash: drawnHdlClash's, messages }. { target, written, removed: null, stale: null, messages } when it gets it. A CPU
 *  node's drawing whose code was deleted gets it only when `deleted` (a flow's, its badge's, #7708). */
export async function adoptDrawing(P, name, path, { deleted = false } = {}) {
  if (!kindOf(path)) return null;
  let m;
  try { m = JSON.parse(await P.readFile(name, path)); } catch { return null; }
  if (!m || typeof m !== 'object' || m.base === 'hdl') return null;
  const tree = await P.fileTree(name);
  const at = await nodeOfDrawing(P, name, path);
  if (noHdlNode(at)) return null;   // (a node that is no device, a processor board's shield: no HDL file, #6160)
  if (ownBench(await P.readProject(name), path)) return null;   // (a project's bench: a drawing alone, #6834)
  if (isBenchDrawing(await P.readProject(name), path, { files: tree, texts: await placeTexts(tree, f => P.readFile(name, f)) })) return null;   // (a drawing of the bench: none, #8219)
  if (m.generatedFile) {
    // (its HDL file gone, never made or removed from the project, is one without it, as the interface's, #231, #5764)
    const pj = await P.readProject(name);
    // (a CPU node's code deleted (the Files view, delete_file, the disk): left so, its badge missing, unless `deleted`, a
    // flow's or its badge's, #7708)
    if (isCpuLang(at?.lang) ? tree.includes(m.generatedFile) || !deleted : tree.includes(m.generatedFile) && (isCodeFile(m.generatedFile) || (pj.files || []).some(f => f.path === m.generatedFile))) return null;
  }
  const lost = m.generatedFile || null;
  if (isCpuLang(at?.lang)) return withClashes(P, name, at, await adoptCode(P, name, path, m, at));   // (in a CPU node: its C, #5486)
  if (needsCircuitHdl(path)) await loadCircuitHdl();
  const r = viewHdl(path, JSON.stringify(m), { modules: kindOf(path) === 'sch' ? await projectModules(P, name, null, path) : {}, linked: () => false });
  if (r?.errors.length) {
    // (with errors: a module by itself until it has none, said, #5799; Check Syntax says them too)
    const why = r.errors.map(e => e.replace(`${path}: `, '')).join('; ');
    return { target: null, written: null, removed: null, stale: why, messages: [`WARNING: ${path} has no HDL file yet: ${whyNotMade(r, path)}`] };
  }
  if (!r || !r.module || !r.text) return null;
  const target = drawnHdlPath(path, r.module, r.language);
  const hdl = (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  // (another device's module of its name is that device's, #10308)
  const same = hdl.filter(s => s.path !== target && definesModule(s.text, r.module, s.path));
  const elsewhere = same.length ? (await scopesOf(P, name)).near(same, path)[0] : null;
  const text = tree.includes(target) ? (hdl.find(s => s.path === target)?.text ?? await P.readFile(name, target).catch(() => null)) : null;
  const c = drawnHdlClash({ path, module: r.module, lang: r.language, exists: p => taken(tree, p), read: p => (p === target ? text : null), definedIn: elsewhere?.path || null });
  if (c) {
    // (its module is another drawing's, that file the other drawing's HDL: not replaced, one is renamed)
    const other = c.kind === 'same' ? await drawingOfHdl(P, name, tree, c.file, path) : null;
    // (#231: that file its own HDL file, removed from the project: made again from it once the user says so)
    const clash = other ? { ...c, kind: 'drawn', other } : c.kind === 'same' && c.file === lost ? { ...c, kind: 'removed' } : c;
    return { target: null, written: null, removed: null, stale: null, clash, messages: [clashWarning(clash)] };
  }
  await P.writeFile(name, target, await stampHdl(r.text, await drawingHash(m), r.lang));
  await P.writeFile(name, path, JSON.stringify({ ...m, generatedFile: target }, null, indent(path)));
  const why = lost ? ` (its HDL file ${lost} ${tree.includes(lost) ? 'was removed from the project' : 'is no longer in the project folder'})` : '';
  return { target, written: target, removed: null, stale: null, messages: [`${target} generated from ${path}${why}`] };
}

// the drawing (other than `path`) whose HDL file is `file` (its generatedFile), or null
async function drawingOfHdl(P, name, tree, file, path) {
  for (const f of tree.filter(f => f !== path && kindOf(f))) {
    try { if (JSON.parse(await P.readFile(name, f))?.generatedFile === file) return f; } catch { /* not a drawing's JSON */ }
  }
  return null;
}

/** Why a drawing has no HDL file (adoptDrawing's clash), as the interface's console says it (drawings.js
 *  drawnHdlClashes), with the assistant's way to
 *  resolve it: the drawing written with that file as its generatedFile replaces it (#4693). */
export function clashWarning(c) {
  const own = `, or the drawing written with "generatedFile": "${c.file}",`;
  return c.kind === 'same'
    ? `WARNING: ${c.path} has no HDL file: ${c.file} exists already and defines its module ${c.module}. Generate HDL File… (its right-click menu in the Design pane)${own} replaces ${c.file} with the HDL generated from it.`
    : c.kind === 'removed'
      ? `WARNING: ${c.path} has no HDL file: its HDL file ${c.file} was removed from the project (it is still in the project folder). Generate HDL File… (its right-click menu in the Design pane) makes it again from ${c.path}; Add to Project (Files) brings it back as it is.`
    : c.kind === 'drawn'
      ? `WARNING: ${c.path} has no HDL file: its module ${c.module} is the module of ${c.other} (${c.file}). Rename one of them.`
      : `WARNING: ${c.path} has no HDL file: ${c.target} exists already and holds something else. Generate HDL File… (its right-click menu in the Design pane) writes its HDL to ${c.free}.`;
}

/** The HDL files of the project their drawing cannot make again (errors): [{ target, from, why }] (app.js's
 *  staleHdl, read by Check Syntax). */
export async function staleDrawings(P, name, hdl = null) {
  const out = [];
  let mods = null, modsAt = null;
  for (const f of (await P.fileTree(name)).filter(p => kindOf(p))) {
    const link = await linkOf(P, name, f);
    if (!link) continue;
    if (kindOf(f) === 'sch') { modsAt ||= await modulesByPath(P, name, hdl); mods = await modsAt(f); }
    let r = null;
    const at = await nodeOfDrawing(P, name, f);
    if (needsCircuitHdl(f)) await loadCircuitHdl();
    try { r = isCpuLang(at?.lang) ? drawingC(f, JSON.stringify(link.m), { lang: at.lang, ...nodeCodeOpts(at.node) }) : viewHdl(f, JSON.stringify(link.m), { modules: kindOf(f) === 'sch' ? mods : {}, linked: () => false }); } catch { /* not a drawing */ }
    if (r?.errors?.length) out.push({ target: link.target, from: f, why: whyNotMade(r, f) });
  }
  return out;
}

// a drawing in that language: the drawing written in it, its link as it is, then its HDL file made in it; the messages,
// or null when it is in that language already. The interface's hooks (web/js/drawings-lang.js, #6272: the same
// conversion as the MCP's): before(path) its editor's last edits saved first, written(path, model, text) its editor
// given the drawing in its language, sync(path) its HDL made again where the user works (syncDrawing's result)
async function drawingToLanguage(P, name, path, lang, { before = null, written = null, sync = null } = {}) {
  await before?.(path);
  let r;
  if (needsCircuitHdl(path)) await loadCircuitHdl();
  try { r = drawingInLanguage(path, await P.readFile(name, path), lang); } catch { return null; }
  if (!r || r.model.base === 'hdl') return null;
  const m = { ...r.model, generatedFile: r.from || undefined }, text = JSON.stringify(m, null, indent(path));
  await P.writeFile(name, path, text);
  await written?.(path, m, text);
  const s = r.from ? await (sync ? sync(path) : syncDrawing(P, name, path)) : null;
  return s?.messages || [];
}

/** The project's drawings in its Preferred Language `lang`, but those with a language of their own (Source Properties):
 *  { changed: [drawing], messages }. `only(path)`: those of a device alone (its folder's: #7192, a device's language
 *  changed). `hooks`: the interface's (drawingToLanguage's before, written, sync). */
export async function drawingsInLanguage(P, name, lang, { only = null, ...hooks } = {}) {
  const own = (await P.readProject(name)).sourceLanguage || {};
  const changed = [], messages = [];
  const pj = await P.readProject(name);
  const onBench = await benchDrawingsOf(P, name);
  for (const f of (await P.fileTree(name)).filter(p => kindOf(p))) {
    if (own[f] || ownBench(pj, f) || onBench(f) || (only && !only(f))) continue;   // (a project's bench: no HDL, #6834; its drawings none, #8219)
    const r = await drawingToLanguage(P, name, f, lang, hooks);
    if (r) { changed.push(f); messages.push(...r); }
  }
  return { changed, messages };
}

/** Source Properties' language of a drawing (#6801): one of LANGUAGE_IDS (its own, kept when the Preferred Language
 *  changes; a VHDL one's standard its HDL file's), or '' (the project's, following it); its HDL file made again in its
 *  HDL (`hooks`: the interface's, drawingToLanguage's): { changed, language: 'vhdl' | 'verilog', id: the language it is
 *  in now (LANGUAGE_IDS), messages }. */
export async function setSourceLanguage(P, name, drawing, choice, hooks = {}) {
  const own = parseSourceLanguage(choice) ?? '';
  await P.updateProject(name, pj => {
    const all = { ...pj.sourceLanguage };
    if (own) all[drawing] = own; else delete all[drawing];
    if (Object.keys(all).length) pj.sourceLanguage = all; else delete pj.sourceLanguage;
    return pj;
  });
  const pj = await P.readProject(name), id = sourceLanguageIn(pj, own);
  const messages = await drawingToLanguage(P, name, drawing, id, hooks);
  return { changed: !!messages, language: hdlOf(id), id, messages: messages || [] };
}

/** A new source's Language kept (New Source's and the wizards', #6801): a drawing's own language, a VHDL file's own
 *  standard; nothing for its device's or the project's (''); a VHDL-2008 or SystemVerilog drawing's model its standard. */
export async function keepSourceLanguage(P, name, path, choice) {
  if (choice) await P.updateProject(name, pj => (kindOf(path) ? { ...pj, sourceLanguage: { ...pj.sourceLanguage, [path]: choice } } : withFileChoice(pj, path, choice)));
  // (a new drawing in VHDL-2008, its own, its device's (#7727) or the project's: its model says so before its HDL is made,
  // process(all))
  const pj = await P.readProject(name);
  // (in SystemVerilog, #8034: its model's verilogStandard, its HDL SystemVerilog, .sv)
  const id = kindOf(path) ? drawingLanguageIn(pj, await devicesOf(P, name, pj), path) : null;
  if (id !== 'vhdl-2008' && id !== 'systemverilog') return;
  try {
    const m = JSON.parse(await P.readFile(name, path));
    if (id === 'vhdl-2008' && m.lang !== 'verilog') await P.writeFile(name, path, JSON.stringify({ ...m, vhdlStandard: '2008' }, null, indent(path)));
    if (id === 'systemverilog' && m.lang === 'verilog') await P.writeFile(name, path, JSON.stringify({ ...m, verilogStandard: 'sv' }, null, indent(path)));
  } catch { /* not a drawing's JSON */ }
}

/** A drawing's language now ('vhdl' or 'verilog'), and whether it can have one (a drawing made from its HDL cannot). */
export async function drawingLanguage(P, name, path) {
  let m;
  try { m = JSON.parse(await P.readFile(name, path)); } catch { return null; }
  if (!kindOf(path) || m.base === 'hdl') return null;
  return modelLanguage(m);
}
