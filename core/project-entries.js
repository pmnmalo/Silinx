// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project's list of files (silinx.json's files, excluded and constraints) as Add to Project, Remove from Project and a
// file written change it, and the top modules a removal leaves missing (#4733): the interface (web/js/app.js,
// web/js/design.js), the MCP server (server/mcp-sources.js), the stores (server/projects.js, web/js/project-store.js)
// and the live share (core/collab-files.js) all go through these. Isomorphic module (browser + Node).

import { hdlLangOf, roleOfPath, isConstraintsFile } from './file-kinds.js';
import { systemOnBench } from './project-devices.js';
import { stimuliMoved, stimuliWithout } from './stimuli-place.js';
import { VIEW_RE as DRAWING_RE } from './drawing-kinds.js';

/** An HDL source's entry as Add to Project makes it ({ path, lang, role }); null for another file. */
export function fileEntry(path) {
  const lang = hdlLangOf(path);
  return lang ? { path, lang, role: roleOfPath(path) } : null;
}

/** Add to Project of `path` (a file of the project folder), on `pj` (changed, and returned): no longer excluded, an HDL
 *  source listed, a constraints file (any family's format) the project's constraints when it has none. `hdl`: a drawing's
 *  HDL file (drawnHdlOf), back in the project with it, as Remove from Project took them both (#7530). */
export function addToProject(pj, path, { hdl = null } = {}) {
  pj.files ||= [];
  for (const p of [path, hdl].filter(Boolean)) {
    pj.excluded = (pj.excluded || []).filter(f => f !== p);
    const entry = fileEntry(p);
    if (entry && !pj.files.some(f => f.path === p)) pj.files.push(entry);
    if (isConstraintsFile(p) && !pj.constraints) pj.constraints = p;
  }
  return pj;
}

// a drawing's file (core/view-hdl.js VIEW_RE's kinds: not imported, the stores load this module)
/** The HDL file a drawing `path` (its JSON `text`) is linked to, when it is one of `disk` (the project folder's paths) and
 *  out of the project (`pj`'s files): the one Add to Project brings back with it (#7530); else null. */
export function drawnHdlOf(pj, path, text, disk) {
  if (!DRAWING_RE.test(String(path))) return null;
  let link;
  try { link = JSON.parse(text)?.generatedFile; } catch { return null; }
  if (typeof link !== 'string' || !link || link === path || !disk.includes(link) || !fileEntry(link)) return null;
  return (pj.files || []).some(f => f.path === link) ? null : link;
}

/** The line an Add to Project says (the interface's and the MCP's add_to_project): `file`, with `hdl` its drawing's HDL
 *  file added with it (null: none, or not named: a design project's, #3891). */
export const addedMessage = (file, hdl = null) => (hdl ? `${file} and its HDL file ${hdl} added to the project.` : `${file} added to the project.`);

/** Whether Add to Project of `path` would change `pj` (false: it is in the project already). */
export const addsToProject = (pj, path) => (pj.excluded || []).includes(path) || (!!fileEntry(path) && !(pj.files || []).some(f => f.path === path))
  || (isConstraintsFile(path) && !pj.constraints);

/** Remove from Project of `paths` on `pj` (changed, and returned): an HDL source leaves the list, another file is
 *  excluded; the constraints file removed leaves the project with none. The files stay in the project folder. */
export function removeFromProject(pj, paths) {
  pj.files ||= [];
  for (const f of paths.filter(Boolean)) {
    const listed = pj.files.some(x => x.path === f);
    if (listed) pj.files = pj.files.filter(x => x.path !== f);
    if (pj.constraints === f) pj.constraints = '';
    if (!listed) pj.excluded = [...new Set([...(pj.excluded || []), f])];
  }
  return pj;
}

/** Whether the HDL file `hdl` stays in the project as the files `removed` leave it (#12238): another drawing of the project (`texts`: the
 *  drawings' paths -> their JSON) is its source too. */
export function hdlStays(pj, hdl, removed, texts) {
  return Object.entries(texts).some(([f, text]) => {
    if (!DRAWING_RE.test(f) || removed.includes(f) || (pj.excluded || []).includes(f)) return false;
    try { return JSON.parse(text)?.generatedFile === hdl; } catch { return false; }
  });
}

/** The line a Remove from Project says of one source (#5720, the interface's and the MCP's remove_from_project): `file`,
 *  with `hdl` its drawing's HDL file removed with it (null: none, or not named: a design project's); `deleted`: the files
 *  deleted too (`trash`: moved to the workspace's .trash folder), else kept in the project folder. */
export function removedMessage({ file, hdl = null, deleted = false, trash = true }) {
  const what = hdl ? `${file} and its HDL file ${hdl}` : file;
  if (!deleted) return `Removed ${what} from the project (${hdl ? 'the files are' : 'the file is'} kept in the project folder).`;
  return `Removed ${what} from the project and deleted ${hdl ? 'them' : 'it'}${trash ? ' (moved to the workspace\'s .trash folder)' : ''}.`;
}

/** A file written (`path`) on `pj` (changed): back in the project if it was excluded, an HDL source listed (not build/'s
 *  generated files). True when `pj` changed. */
export function registerWritten(pj, path) {
  let changed = false;
  if ((pj.excluded || []).includes(path)) { pj.excluded = pj.excluded.filter(f => f !== path); changed = true; }
  const entry = /^build\//.test(path) ? null : fileEntry(path);
  if (entry && !(pj.files ||= []).some(f => f.path === path)) { pj.files.push(entry); changed = true; }
  return changed;
}

/** A file or a folder of the project renamed (or moved) from `from` to `to` (paths of the project), on `pj` (changed, and
 *  returned; #4766, one for the server and the browser): a file's path maps exactly, a folder's every path under it; a
 *  listed source's language follows its new name when that is an HDL one (`.vh` too), else it is kept; the constraints
 *  path, the files removed from the project (#1228), the sources' languages, the breakpoints' files, the stimulus file and the
 *  stimuli drawn on a device's modules follow; a lone device's settings too, its name its folder's (#9826: renameDeviceSettings; a device's of a bench of
 *  several where its part is renamed, its folder's name not what names it). */
export function renameEntries(pj, from, to) {
  const remap = p => (p === from ? to : typeof p === 'string' && p.startsWith(`${from}/`) ? to + p.slice(from.length) : null);
  pj.files = (pj.files || []).map(f => {
    const np = remap(f.path);
    return np === null ? f : { ...f, path: np, lang: hdlLangOf(np) || f.lang };
  });
  if (pj.constraints) pj.constraints = remap(pj.constraints) ?? pj.constraints;
  if (pj.ps) pj.ps = remap(pj.ps) ?? pj.ps;   // (a Zynq's PS program, #7529)
  if (pj.excluded) pj.excluded = pj.excluded.map(p => remap(p) ?? p);
  if (pj.sourceLanguage) pj.sourceLanguage = Object.fromEntries(Object.entries(pj.sourceLanguage).map(([p, l]) => [remap(p) ?? p, l]));
  if (pj.stimuli) pj.stimuli = stimuliMoved(pj.stimuli, from, to);   // (#11308)
  const sim = pj.system?.simulate;
  if (sim?.stimulus) sim.stimulus = remap(sim.stimulus) ?? sim.stimulus;
  if (Array.isArray(sim?.breakpoints)) sim.breakpoints = sim.breakpoints.map(b => (remap(b?.file) ? { ...b, file: remap(b.file) } : b));
  if (pj.system && !systemOnBench(pj)) pj.system = renameDeviceSettings(pj, [{ from, to }]).system;
  return pj;
}

/** The devices of a bench renamed (`renames`: [{ from, to }], their names on it) in what the project `pj` keeps by their
 *  names (#9826; silinx.json's `system`): Try it Properties' ticks and models, the Simulation Properties' ticks, real
 *  boards and triggers (a pin's, uno.D13; a wire's, serial_uno, of the bench's cables `cables`: their ids). A copy; `pj`
 *  itself when it keeps nothing by them. */
export function renameDeviceSettings(pj, renames, cables = []) {
  const { emulate, simulate } = pj?.system ?? {}, now = new Map(renames.map(r => [r.from, r.to]));
  const id = x => now.get(x) ?? x, ids = l => (Array.isArray(l) ? l.map(id) : l);
  const on = x => {
    if (typeof x !== 'string') return x;
    const dot = x.indexOf('.');
    if (dot > 0) return id(x.slice(0, dot)) + x.slice(dot);
    const c = cables.find(k => x.startsWith(`${k}_`) && now.has(x.slice(k.length + 1)));
    return c ? `${c}_${id(x.slice(c.length + 1))}` : x;
  };
  const system = { ...pj?.system };
  if (emulate) system.emulate = { ...emulate, ...(emulate.nodes ? { nodes: ids(emulate.nodes) } : {}),
    ...(emulate.models ? { models: Object.fromEntries(Object.entries(emulate.models).map(([k, m]) => [id(k), m])) } : {}) };
  if (simulate) system.simulate = { ...simulate, ...(simulate.nodes ? { nodes: ids(simulate.nodes) } : {}), ...(simulate.real ? { real: ids(simulate.real) } : {}),
    ...(Array.isArray(simulate.triggers) ? { triggers: simulate.triggers.map(x => (x && on(x.on) !== x.on ? { ...x, on: on(x.on) } : x)) } : {}) };
  return JSON.stringify(system) === JSON.stringify(pj?.system ?? {}) ? pj : { ...pj, system };
}

/** renameDeviceSettings on the project `name` of the store `P` (the server's or the page's), and its stimulus files, which
 *  name them too (#10016: core/bench-stimulus-rename.js), written when they change, all or none; `bench`: its bench (its
 *  cables). The stimulus files written: [paths]. */
export async function renameSettingsIn(P, name, renames, bench) {
  const cables = (bench?.cables ?? []).map(c => c.id), change = pj => renameDeviceSettings(pj, renames, cables);
  const { stimuliRenamed } = await import('./bench-stimulus-rename.js');
  const { allOrNothing } = await import('./take-back.js');
  const pj = await P.readProject(name), stimuli = await stimuliRenamed(await P.fileTree(name), f => P.readFile(name, f), renames);
  await allOrNothing(P, name, async W => {
    if (change(pj) !== pj) await W.updateProject(name, change);
    for (const s of stimuli) await W.writeFile(name, s.path, s.text);
  });
  return stimuli.map(s => s.path);
}

/** A file or a folder of the project deleted (`path`), on `pj` (changed): what was in it leaves the list, the excluded
 *  files and the constraints (none when it was there, #1230; #4766, one for the server and the browser). True when
 *  `pj` changed. */
export function deleteEntries(pj, path) {
  const gone = p => p === path || (typeof p === 'string' && p.startsWith(`${path}/`));
  const before = JSON.stringify(pj);
  pj.files = (pj.files || []).filter(f => !gone(f.path));
  if (pj.constraints && gone(pj.constraints)) pj.constraints = null;
  if (pj.excluded) pj.excluded = pj.excluded.filter(p => !gone(p));
  if (pj.stimuli) pj.stimuli = stimuliWithout(pj.stimuli, path);   // (a device's folder: its modules', #11308)
  return JSON.stringify(pj) !== before;
}

/** Set as Top's one rule (#4733, the interface's): any module of the view can be the top, even one with errors; a name
 *  no source of the view declares (`has(name)` false) is refused, with this message (null: set). */
export const topRefusal = (mod, sim, has) => (has(mod) ? null : `no entity or module '${mod}' in the project's ${sim ? 'simulation' : 'design'} sources`);

// an HDL text without its comments (a module named in a comment declares nothing)
const uncommented = text => String(text || '').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(--|\/\/).*$/gm, ' ');

/** Whether a source's `text` declares the entity or module `name` (case-insensitive, outside comments). */
export function declares(text, name) {
  const word = String(name).replace(/[^\w$]/g, '');
  return !!word && new RegExp(`\\b(entity|module)\\s+${word}\\b`, 'i').test(uncommented(text));
}

/**
 * The tops (top, simTop) of project `pj` it no longer has, after a removal (#253): each becomes the one root of its view
 * left, else none. `has(name, sim)`: the module is still the project's (a source declares it, a C source's or a
 * drawing's module not made for now, #2995); `roots(sim)`: the roots of the view. `how`: the words naming Set as Top
 * where it is ({ another, set }). Returns { set: { top?, simTop? }, messages: [{ level: 'info' | 'warn', text }] }.
 */
export function missingTops(pj, { has, roots }, how = { another: 'Set as Top Module', set: 'a module\'s right-click menu: Set as Top Module' }) {
  const set = {}, messages = [];
  for (const sim of [false, true]) {
    const key = sim ? 'simTop' : 'top';
    const old = pj[key];
    if (!old || has(old, sim)) continue;
    const left = roots(sim) || [];
    set[key] = left.length === 1 ? left[0] : '';
    const what = `The top-level ${sim ? 'simulation ' : ''}module '${old}' is no longer in the project`;
    if (set[key]) messages.push({ level: 'info', text: `${what}: the top is now '${set[key]}' (another one: ${how.another}).` });
    else if (left.length) messages.push({ level: 'warn', text: `${what}: set the top module (${how.set}).` });
    else messages.push({ level: 'info', text: `${what}, nor any other module.` });
  }
  return { set, messages };
}
