// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Whose the stimuli drawn on a module are (#11308; silinx.json's `stimuli`, core/stimuli.js's models): with several devices on
// the bench, or two places with a module of one name, each place's module has its own, kept as `<place>/<module>` (its device's folder, 'bench', 'lib':
// core/module-places.js); else, and in a project of before, by the module's name alone. A module with none of its own reads
// those kept by its name, which every place's of that name shared: once one place's are drawn, they are the others' still.
// Here, their reading, their writing, and what a rename, a move, a copy or a removal makes of them. Isomorphic module.
import { placeOfFile } from './module-places.js';
import { severalDevices } from './project-devices.js';

const has = (o, k) => Object.hasOwn(o ?? {}, k);
const without = (st, ...keys) => Object.fromEntries(Object.entries(st).filter(([k]) => !keys.includes(k)));
const keyAt = (file, module) => `${placeOfFile(file)}/${module}`;

/** The key the stimuli of the module `module` of the file `file` are read by in the project `pj`: its place's, else its name's
 *  (whether it has any or not); no file: its name's. */
const keyRead = (pj, module, file) => (file && has(pj?.stimuli, keyAt(file, module)) ? keyAt(file, module) : module);

/** The stimuli drawn on the module `module` of the file `file`, or null. */
export const stimuliOf = (pj, module, file) => (has(pj?.stimuli, keyRead(pj, module, file)) ? pj.stimuli[keyRead(pj, module, file)] : null) || null;

/** The project's `stimuli` with the module's now `model` (null: none); `shared`: another place has a module of its name, which
 *  keeps those kept by the name. */
export function stimuliWith(pj, module, file, model, { shared = false } = {}) {
  const read = keyRead(pj, module, file), key = file && (shared || severalDevices(pj)) ? keyAt(file, module) : read;
  const rest = without(pj?.stimuli ?? {}, key, ...(shared ? [] : [module]));
  return model ? { ...rest, [key]: model } : rest;
}

/** The project's `stimuli` with those of the module `from` ({ module, file }) now `to`'s (renamed, moved, or both), or `copy`:
 *  `to`'s too; `shared` as stimuliWith's. `pj.stimuli` itself when it has none. */
export function stimuliFollow(pj, from, to, { shared = false, copy = false } = {}) {
  const own = keyRead(pj, from.module, from.file), st = stimuliOf(pj, from.module, from.file);
  if (!st || (from.module === to.module && placeOfFile(from.file) === placeOfFile(to.file))) return pj?.stimuli;
  // (its file's move carried them already, stimuliMoved: the ones kept by the name are not its)
  if (own === from.module && from.module === to.module && has(pj.stimuli, keyAt(to.file, to.module))) return pj.stimuli;
  const key = shared || severalDevices(pj) || (own !== from.module && !copy) ? keyAt(to.file, to.module) : to.module;
  const kept = copy || (own === from.module && shared) ? pj.stimuli : without(pj.stimuli, own);
  return { ...kept, [key]: copy ? structuredClone(st) : st };
}

/** The project's `stimuli` once a file or a folder is renamed or moved from `from` to `to`: a device's folder renamed, its
 *  modules' with it; a file moved to another place, those of the module it is named after. */
export function stimuliMoved(stimuli, from, to) {
  if (!stimuli || typeof stimuli !== 'object' || Array.isArray(stimuli)) return stimuli;
  const at = `${from}/`;
  if (!/[/.]/.test(from) && !to.includes('/')) return Object.fromEntries(Object.entries(stimuli).map(([k, v]) => [k.startsWith(at) ? `${to}/${k.slice(at.length)}` : k, v]));
  const module = to.replace(/^.*\//, '').replace(/\..*$/, ''), was = keyAt(from, module), now = keyAt(to, module);
  return was !== now && has(stimuli, was) ? { ...without(stimuli, was), [now]: stimuli[was] } : stimuli;
}

/** The project's `stimuli` without those of the modules of the device folder `path` (removed with its files). */
export const stimuliWithout = (stimuli, path) => (!stimuli || typeof stimuli !== 'object' || Array.isArray(stimuli) || path.includes('/') ? stimuli
  : without(stimuli, ...Object.keys(stimuli).filter((k) => k.startsWith(`${path}/`))));
