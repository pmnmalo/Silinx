// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Whether a module's name is free where it goes (#9242): a name is unique in its place, a device's folder or the bench, so
// two devices may each have a `counter`; a Library module's is every place's: no device's nor the bench's module takes it,
// and a new Library module takes no name a place has. The one rule of New Source, the wizards, Rename, Duplicate, Import
// Source, the moves and copies, and their MCP tools; a project that has such a clash already opens and builds as before.
// Isomorphic module.
import { inLibrary } from './bench-layout.js';
import { BENCH, LIBRARY, devicesOf, moduleOwner, placeOfFile, placeText } from './module-places.js';
import { BENCH_PATH } from './bench-doc.js';
import { normalizeCircuit } from './circuit.js';

const lc = (s) => String(s ?? '').toLowerCase();

/** The module of `mods` ([{ name, file, part }], every file that declares one: core/rename-module.js projectModules' `all`;
 *  `part`: a circuit's IC's, #4216, taken everywhere) that takes `name` for a module in the file `path`, or null; those of
 *  the files `own` (the one replaced or renamed, its drawing) take nothing. `devices`: the project's devices' ids (null: every
 *  folder one's): a folder of no device is read by them all, so its names are every place's too. */
export function nameTaken(mods, name, path, own = [], devices = null) {
  const ids = devices && new Set(devices.map(lc)), at = (f) => { const p = lc(placeOfFile(f)); return p === LIBRARY || p === BENCH || !ids || ids.has(p) ? p : null; };
  const to = at(path), mine = new Set([path, ...own]);
  const same = mods.filter((m) => lc(m.name) === lc(name) && !mine.has(m.file));
  return same.find((m) => inLibrary(m.file)) ?? same.find((m) => m.part || to === LIBRARY || to === null || at(m.file) === null || at(m.file) === to) ?? null;
}

/** What nameTaken asks of the project `name` of the store `P`: { mods, devices, taken(name, path, own) }. */
export async function projectNames(P, name) {
  const { projectModules } = await import('./rename-module.js');
  const [mods, pj, bench] = await Promise.all([projectModules(P, name, { parts: true, all: true }), P.readProject(name), P.readFile(name, BENCH_PATH).then((t) => normalizeCircuit(JSON.parse(t))).catch(() => null)]);
  const devices = devicesOf(pj, bench).map((d) => d.id);
  return { mods, devices, taken: (n, path, own = []) => nameTaken(mods, n, path, own, devices) };
}

/** The refusal of `name` for a new or renamed module in the file `path`, taken by the module `m` (nameTaken's): its place said. */
export const takenMessage = (name, m, path = null) => (inLibrary(m?.file)
  ? `'${name}' is a Library module (${m.file}): ${path && inLibrary(path) ? 'the Library has one of that name already' : "a device's or the bench's module cannot have its name"}. Choose another name.`
  : m?.part || !m?.file ? `A module named '${name}' already exists.`
    : `A module named '${name}' already exists in ${placeText(placeOfFile(m.file))}${path && inLibrary(path) ? ": a Library module's name is every device's" : ''}. Choose another name.`);

/** The module named `module` of the place `at` (a device's id, BENCH, LIBRARY; case aside) among `mods` (projectModules' `all`), or
 *  null; with no `at`, its only place's: several refused, `ask` naming them (the MCP's; the interface's row says it). */
export function moduleOf(mods, module, at = null, ask = 'node') {
  const named = mods.filter((m) => lc(m.name) === lc(module) && m.kind !== 'package'), places = [...new Set(named.map((m) => placeOfFile(m.file)))];
  if (at == null && places.length > 1) throw Object.assign(new Error(`'${named[0].name}' is a module of ${places.map(placeText).join(' and of ')}: say whose (${ask}: ${places.join(' or ')})`), { rename: true });
  const m = at == null ? named[0] : named.find((x) => lc(placeOfFile(x.file)) === lc(at));
  if (named.length && !m) throw Object.assign(new Error(`no module '${named[0].name}' in ${placeText(at)}: it is in ${places.map(placeText).join(' and in ')}`), { rename: true });
  return m ?? null;
}

/** Whether a use is of the module in `file` (or its drawing's) named `module`, several places having one of that name (#9242): a
 *  function of a use ({ kind: 'top' | 'listed' | 'chip' | 'instance', place, in }: core/module-remove.js's), its device's
 *  own first, else the Library's; null when it is the only one of its name (every use is its). */
export function usesOf(mods, module, file) {
  const files = mods.filter((m) => lc(m.name) === lc(module) && m.kind !== 'package').map((m) => m.file), home = lc(placeOfFile(file));
  if (new Set([home, ...files.map((f) => lc(placeOfFile(f)))]).size < 2) return null;
  const owner = moduleOwner([file, ...files], files[0] ?? file);
  return (u) => (u.kind === 'listed' ? home === LIBRARY : owner(u.kind === 'top' ? u.place : u.kind === 'chip' ? BENCH : placeOfFile(u.in)) === home);
}

/** The constraints files of the modules the files `removed` declare, among `pins` (core/top-constraints.js
 *  moduleConstraintsFiles's, by their names): not another place's module of one of those names (#9242). */
export function ownConstraints(mods, removed, pins) {
  const gone = new Set(removed), base = (f) => lc(f.split('/').pop().replace(/\.[^.]*$/, ''));
  return pins.filter((f) => {
    const files = mods.filter((m) => lc(m.name) === base(f) && m.kind !== 'package').map((m) => m.file);
    if (!files.length) return true;
    const at = moduleOwner(files, files[0])(placeOfFile(f));
    return files.some((x) => lc(placeOfFile(x)) === at && gone.has(x));
  });
}
