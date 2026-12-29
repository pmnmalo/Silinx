// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// remove_from_project's Library module (#7625, core/module-remove.js, as the Design pane's Remove): its use at one place
// removed (`place`: a device's listing dropped, a chip deleted, a device's top unset), or, removed from the project, each of
// its uses on the bench removed with it, every use named in its warning first.
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { systemOnBench } from '../core/project-devices.js';
import { deviceDir } from '../core/import-source.js';
import { BENCH_PATH } from '../core/bench-doc.js';
import { inBench, inLibrary } from '../core/bench-layout.js';
import { normalizeCircuit } from '../core/circuit.js';
import { usesOf } from '../core/module-names.js';
import { projectModules } from '../core/rename-module.js';
import { leavingUses, libraryModuleOf, missingRemovedLine, removeMissing, removeUses, usesWarning, useRemovedLine } from '../core/module-remove.js';

// the project's bench (null: none) and its single device ({ id, top }, null: a multi-device project's)
async function benchOf(name) {
  const pj = await P.readProject(name);
  const single = systemOnBench(pj) ? null : { id: deviceDir(pj), top: pj.top || null };
  if (!(await P.fileTree(name)).includes(BENCH_PATH)) return { m: null, single };
  try { return { m: normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))), single }; } catch { return { m: null, single }; }
}

// which uses are of the module of `file`, other places having one of its name (#9242)
const mineOf = async (name, module, file) => usesOf(await projectModules(P, name, { all: true }), module, file);

// the uses of `module` at `place` (null: everywhere) removed: the bench written, a single device's top unset; its lines
async function removeAt(name, module, place, mine = null) {
  const { m, single } = await benchOf(name);
  const r = removeUses(m, module, place, { single, mine });
  if (r.error) throw toolError(r.error);
  if (r.model) await P.writeFile(name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  if (r.projectTop) await P.updateProject(name, (pj) => ({ ...pj, top: '' }));
  return r.removed.map((u) => useRemovedLine(module, u));
}

/** The Library module of `file` removed from `place` only (a device's id, a chip's label): { text, data }. */
export async function removeLibraryUse(name, file, place) {
  const module = libraryModuleOf(file);
  const lines = await removeAt(name, module, place);
  return { text: lines.join('\n'), data: { project: name, module, place, removed: [], deleted: [], uses: lines } };
}

/** The Library module of `file` about to leave the project: its uses on the bench removed; its warning ('' when unused)
 *  and the removals' lines. */
export async function removeLibraryUses(name, file) {
  const module = libraryModuleOf(file);
  const { m, single } = await benchOf(name);
  const mine = await mineOf(name, module, file), uses = leavingUses(file, await (await import('./mcp-projects.js')).moduleUsesOf(name, module), m, { single, mine });   // (a bench module's: its chips', #7942)
  return { warning: usesWarning(module, uses), lines: await removeAt(name, module, null, mine) };
}

/** A Library module of `file` about to leave the project (#8231): its uses' warning ('' when it has none, or when it is no
 *  Library module: a bench module's chips are not asked about). */
async function libraryWarning(name, file) {
  if (!/^lib\//i.test(String(file))) return '';
  const module = libraryModuleOf(file);
  const { m, single } = await benchOf(name);
  return usesWarning(module, leavingUses(file, await (await import('./mcp-projects.js')).moduleUsesOf(name, module), m, { single, mine: await mineOf(name, module, file) }));
}

/** The used Library modules of `files` asked about (#8231): `inUse` 'remove' (as before: its uses removed, its instances
 *  missing) or 'copy' (a local copy at each place using it, core/remove-copied.js); none refused, their uses named. Returns
 *  the files to copy so ([]: none). */
export async function inUseChoice(name, files, inUse) {
  if (inUse != null && !['remove', 'copy'].includes(inUse)) throw toolError('in_use: one of remove, copy');
  const { inUseQuestion } = await import('../core/library-moves.js');
  const used = [];
  for (const f of files) { const w = await libraryWarning(name, f); if (w) used.push([f, w]); }
  if (used.length && inUse == null) throw toolError(`${used.map(([f, w]) => inUseQuestion(libraryModuleOf(f), w)).join('\n')} (in_use remove or copy)`);
  return inUse === 'copy' ? used.map(([f]) => f) : [];
}

/** The sources `items` ([{ file, hdl }]) removed, the used Library modules `used` among them given their local copies first
 *  (#8231), as one noted change (#11672): core/remove-copied.js removeCopied's. `del`: their files deleted, with those of `pins`. */
export async function removeWithCopies(name, used, items, { del = false, pins = [] } = {}) {
  const { removeCopied } = await import('../core/remove-copied.js');
  const { noted } = await import('./mcp-library-moves.js');
  const jobs = items.filter((x) => inLibrary(x.file) || inBench(x.file)).map((x) => [libraryModuleOf(x.file), null, false, x.file]);
  let r;
  try { r = await removeCopied(await noted(), name, { used, items, jobs, del, pins }); } catch (e) { throw toolError(e.message); }
  // (the uses that no copy took, its instances in another Library module, missing now: named, as Remove does)
  const warnings = [];
  for (const [module, , , file] of jobs) {
    const { m, single } = await benchOf(name);
    warnings.push(usesWarning(module, leavingUses(file, await (await import('./mcp-projects.js')).moduleUsesOf(name, module), m, { single, mine: await mineOf(name, module, file) })));
  }
  return { ...r, warning: warnings.filter(Boolean).join('\n') };
}

/** The references of the missing module `module` (#7940: its source gone) removed, at `place` (a device's id, a chip's
 *  label) or everywhere: { text, data }. */
export async function removeMissingModule(name, module, place = null) {
  const { projectModules } = await import('../core/rename-module.js');
  const have = (await projectModules(P, name, { parts: true })).find((x) => String(x.name).toLowerCase() === String(module).toLowerCase() && x.kind !== 'package');
  if (have) throw toolError(`module: ${have.name} is in the project (its file ${have.file}): remove its file (path)`);
  const { m, single } = await benchOf(name);
  const r = removeMissing(m, String(module), place == null ? null : String(place), { single });
  if (r.error) throw toolError(r.error);
  if (r.model) await P.writeFile(name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  if (r.projectTop) await P.updateProject(name, (pj) => ({ ...pj, top: '' }));
  const lines = [...r.removed.map((u) => useRemovedLine(module, u)), missingRemovedLine(module)];
  return { text: lines.join('\n'), data: { project: name, module: String(module), place: place ?? null, removed: [], deleted: [], uses: lines.slice(0, -1) } };
}
