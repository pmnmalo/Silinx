// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Renaming a module over a project store `P` (#2674; in core since #4731: the interface's page store, the server's
// projects.js), as the interface's Rename of a module does (web/js/rename.js renameDialog's
// checks, renameSource): the module in every HDL source (its declaration, its instances, core/rename.js), the
// schematics' symbols of it and the drawing it is generated from (its name; the drawing, named after it, renamed
// with it), its symbol file (<module>.sym.json, #3829: renamed with it, beside its file), its constraints files (each
// device's <folder>/constraints/<module>.<ext>, #8302), the project's top and test bench, its stimuli; optionally its file (the drawings' links follow), and the
// drawings changed make their HDL again (core/drawing-sync.js). All or nothing: a rename that fails
// halfway is taken back (core/take-back.js, #9367); in a store with `commitChange` it is worked out first, then noted and
// written as one change, so that one a stop leaves halfway is settled at the project's next opening (#11544,
// core/whole-change.js). Isomorphic module (browser + Node).
import { applyChange, fitsNote, plannedChange } from './whole-change.js';
import { compileForList } from './uvm-outline.js';
import { projectModulesOf } from './circuit-modules.js';
import { renameModuleInSource, renameModuleInSchematic, renameModuleInCircuit } from './rename.js';
import { reservedError } from './reserved.js';
import { syncDrawing } from './drawing-sync.js';
import { isName } from './ident.js';
import { isSymbolFile, renameSymbolFile } from './symbol-layout.js';
import { projectNames, takenMessage } from './module-names.js';
import { sourcesWithDrawn } from './drawn-sources.js';
import { moduleConstraintsFiles } from './top-constraints.js';
import { allOrNothing } from './take-back.js';
import { stimuliFollow } from './stimuli-place.js';
import { BENCH, LIBRARY, moduleOwner, placeOfFile } from './module-places.js';
import { deviceDir } from './import-source.js';
import { VIEW_RE as VIEW, drawingText } from './drawing-kinds.js';

const extOf = p => (VIEW.exec(p) || /\.[^./]+$/.exec(p) || [''])[0];
const dirOf = p => (p.includes('/') ? p.replace(/\/[^/]*$/, '/') : '');
const baseOf = p => p.slice(dirOf(p).length, p.length - extOf(p).length);
const eq = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

/** The project's modules declared in its HDL files, and its drawings' with none (a bench's, #8219: their HDL made in
 *  memory, their file the drawing): [{ name, file, lang, kind }] (with `parts`, its circuits' ICs' modules too, #4216:
 *  names taken, not modules of the project; with `all`, every file that declares one, two devices' modules of one name,
 *  #10308). */
export async function projectModules(P, name, { parts = false, all = false } = {}) {
  const srcs = P.fileTree ? await sourcesWithDrawn(P, name) : await P.readSources(name);
  const hdl = srcs.filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'));
  let lib;
  try { lib = compileForList(hdl); } catch { return []; }
  // (a circuit's ICs' modules are the circuit's, #4216)
  const own = projectModulesOf(lib, hdl), kept = new Set(own);
  const mods = (parts ? [...lib.modules.values()] : own).map(m => ({ name: m.name, file: m.file, lang: m.lang, kind: m.kind, ...(parts && !kept.has(m) && m.kind !== 'package' ? { part: true } : {}) }));
  if (!all) return mods;
  // (the library keeps one module a name: the other files that declare it, #10308)
  const { declaredNames } = await import('./device-sources.js');
  const names = hdl.map(s => [s, declaredNames(s)]);
  return mods.flatMap(m => [m, ...names.filter(([s, n]) => s.path !== m.file && n.has(m.name.toLowerCase())).map(([s]) => ({ ...m, file: s.path, lang: s.lang }))]);
}

/** The file a module is renamed with by default (Rename's "File name follows the module name"): its file with the new
 *  name when the file is named after the module, else none. */
export const followingFile = (file, oldName, newName) => (eq(baseOf(file), oldName) ? dirOf(file) + newName + extOf(file) : null);

/**
 * Rename the module `oldName` to `newName`, and its file to `to` (null: kept). `before({ changed, moved })`: called once
 * the checks passed, before a file moves (the interface closes their editors, #4731). `file`: the module's file, or its
 * drawing, when several places of the project have one of that name (#9242): what uses that one alone is renamed, its own
 * place's, and the Library's for the devices with none of their own; none: the one a library keeps. Errors: Error with `rename: true`
 * (the dialog's messages). Returns { module: newName, was: its name before, file, changed: [paths written], moved: [[from, to]], message, hdl }.
 */
export async function renameModule(P, name, oldName, newName, opts) {
  if (!P.commitChange) return allOrNothing(P, name, p => rename(p, name, oldName, newName, opts));
  const { result, change } = await plannedChange(P, name, { op: 'module', from: oldName, to: newName }, p => rename(p, name, oldName, newName, opts));
  change.from = result.was;   // (as it is declared: Verilog's names have their case)
  if (![change.moves, change.writes, change.removes, Object.keys(change.settings)].some(l => l.length)) return result;
  await (fitsNote(change) ? P.commitChange(name, change) : applyChange(P, name, change));
  return result;
}
async function rename(P, name, oldName, newName, { to = null, before = null, file = null } = {}) {
  const fail = message => Object.assign(new Error(message), { rename: true });
  const named = (await projectModules(P, name, { all: true })).filter(m => eq(m.name, oldName) && m.kind !== 'package');
  const mod = named.find(m => m.file === file) ?? (file && named.find(m => placeOfFile(m.file) === placeOfFile(file))) ?? named[0];
  if (!mod) throw fail(`no module '${oldName}' in the project's HDL files`);
  oldName = mod.name;
  const from = mod.file;
  // (whether what is at a place uses this one, #9242)
  const ownerAt = moduleOwner(named.map(m => m.file), named[0].file), home = placeOfFile(from).toLowerCase();
  const usedAt = place => ownerAt(place) === home, uses = f => usedAt(placeOfFile(f));
  const twins = new Set(named.map(m => placeOfFile(m.file).toLowerCase())).size > 1, unsure = [];
  const tree = await P.fileTree(name);
  // the dialog's checks
  if (!isName(newName)) throw fail('The module name must start with a letter and contain only letters, digits and _.');
  if (!eq(newName, oldName)) {
    const r = reservedError(newName);
    if (r) throw fail(`${r}: choose another name.`);
    const taken = (await projectNames(P, name)).taken(newName, dirOf(to || from), [from]);
    if (taken) throw fail(takenMessage(newName, taken, dirOf(to || from)));
  }
  if (to) {
    if (to.startsWith('/') || to.split('/').includes('..')) throw fail('Enter a file path inside the project.');
    if (to !== from && tree.some(f => eq(f, to)) && !eq(to, from)) throw fail(`${to} already exists.`);
  }
  const pj = await P.readProject(name);
  const changed = new Map();                      // path -> new text
  const moved = new Map();                        // old path -> new path
  const views = {};
  for (const f of tree.filter(f => VIEW.test(f))) {
    try { views[f] = JSON.parse(await P.readFile(name, f)); } catch { /* skip */ }
  }
  const settings = { top: pj.top, simTop: pj.simTop };
  if (newName !== oldName) {
    // (a drawing with no HDL file, #8219: renamed as a drawing, below)
    for (const src of (await P.readSources(name)).filter(s => !s.missing && (s.lang === 'vhdl' || s.lang === 'verilog'))) {
      const t = renameModuleInSource(src.text, src.lang, oldName, newName);
      if (t === src.text) continue;
      if (uses(src.path)) changed.set(src.path, t); else if (ownerAt(placeOfFile(src.path)) === null) unsure.push(src.path);
    }
    for (const [f, d] of Object.entries(views)) {
      const linked = d.generatedFile === from || f === from;   // (its HDL file's drawing, or the drawing itself, #8219)
      let ch = false;
      if (!linked && !/\.circ\.json$/i.test(f) && !uses(f)) continue;
      if (/\.sch\.json$/i.test(f)) ch = renameModuleInSchematic(d, oldName, newName, { linked });
      // (a circuit's chips of it, the bench's devices' tops and listings, #7941)
      else if (/\.circ\.json$/i.test(f) && !linked) ch = renameModuleInCircuit(d, oldName, newName, { chips: uses(f), topOf: p => usedAt(p.label || p.id), listed: !twins || home === LIBRARY });
      else if (linked && eq(d.name, oldName)) { d.name = newName; ch = true; }
      if (ch) changed.set(f, drawingText(f, d));
      // a synchronized view named after the module follows it
      if (linked && eq(baseOf(f), oldName)) moved.set(f, dirOf(f) + newName + extOf(f));
    }
    // its constraints files (each device's <folder>/constraints/<module>.<ext>, #8302) named after it with it, the bench's
    // parts and the project's description that name them following
    const pins = new Map(moduleConstraintsFiles([oldName], tree).filter(uses).map(f => [f, dirOf(f) + newName + extOf(f)]));
    for (const [a, b] of pins) moved.set(a, b);
    for (const [f, d] of Object.entries(views).filter(([f, d]) => pins.size && /\.circ\.json$/i.test(f) && Array.isArray(d.parts))) {
      let ch = false;
      for (const x of d.parts) if (x.constraints && pins.has(x.constraints)) { x.constraints = pins.get(x.constraints); ch = true; }
      if (ch) changed.set(f, JSON.stringify(d, null, 2));
    }
    if (pins.has(pj.constraints)) settings.constraints = pins.get(pj.constraints);
    const own = usedAt(deviceDir(pj) ?? BENCH);
    if (own && eq(settings.top, oldName)) settings.top = newName;
    if (own && eq(settings.simTop, oldName)) settings.simTop = newName;
  }
  if (to && to !== from) {
    moved.set(from, to);
    for (const [f, d] of Object.entries(views)) {
      if (d.generatedFile === from) { d.generatedFile = to; changed.set(f, drawingText(f, d)); }
    }
  }
  // its symbol (#3829): the module's name in it, the file named after the module following it and its file
  const syms = {};
  for (const f of tree.filter(f => isSymbolFile(f) && uses(f))) { try { syms[f] = await P.readFile(name, f); } catch { /* skip */ } }
  const sym = newName !== oldName || moved.has(from) ? renameSymbolFile(syms, moved.get(from) || from, oldName, newName) : null;
  if (sym) {
    if (sym.text !== syms[sym.from]) changed.set(sym.from, sym.text);
    if (sym.to !== sym.from) moved.set(sym.from, sym.to);
  }
  for (const [a, b] of moved) if (a !== b && tree.some(f => eq(f, b)) && !eq(a, b)) throw fail(`${b} already exists.`);
  if (before) await before({ changed: [...changed.keys()], moved: [...moved] });
  // 1. the files moved (a failure here or later: what was done taken back, and said, core/take-back.js, #2973, #4760)
  try { for (const [a, b] of moved) await P.renameFile(name, a, b); } catch (e) {
    throw fail(`could not rename ${[...moved].map(([a, b]) => `${a} → ${b}`).join(', ')}: ${e.message}`);
  }
  // 2. the updated contents, at their new paths
  for (const [p, text] of changed) await P.writeFile(name, moved.get(p) || p, text);
  // 3. the project's settings on the file list the moves made; the stimuli drawn on it, its place's (#11308)
  const follow = cur => stimuliFollow(cur, { module: oldName, file: from }, { module: newName, file: moved.get(from) || from }, { shared: twins });
  await P.updateProject(name, cur => ({ ...cur, top: settings.top, simTop: settings.simTop, ...(cur.stimuli ? { stimuli: follow(cur) } : {}), ...(settings.constraints ? { constraints: settings.constraints } : {}) }));
  // the drawings renamed: their HDL made again, its header's names with them
  const hdl = unsure.map(f => `WARNING: ${f} instantiates ${oldName}, which several devices have, each its own: left as it is.`);
  if (newName !== oldName) {
    for (const f of Object.keys(views).filter(f => changed.has(f) && views[f].generatedFile)) {
      const r = await syncDrawing(P, name, moved.get(f) || f, null, { own: true });   // (its HDL renamed here: not an edit of the user's, #5872)
      if (r?.messages.length) hdl.push(...r.messages);
    }
  }
  const parts = [];
  if (newName !== oldName) parts.push(`module '${oldName}' renamed to '${newName}' (${changed.size} file(s) updated)`);
  for (const [a, b] of moved) parts.push(`${a} → ${b}`);
  return { module: newName, was: oldName, file: moved.get(from) || from, changed: [...changed.keys()].map(p => moved.get(p) || p), moved: [...moved], message: parts.length ? `Rename: ${parts.join('; ')}.` : 'Rename: nothing to rename.', hdl };
}
