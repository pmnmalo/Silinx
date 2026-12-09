// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// remove_from_project's Library module (#7625, core/module-remove.js, as the Design pane's Remove): its use at one place
// removed (`place`: a device's listing dropped, a chip deleted, a device's top unset), or, removed from the project, each of
// its uses on the bench removed with it, every use named in its warning first.
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { isSystemProject } from '../core/project-kind.js';
import { deviceDir } from '../core/import-source.js';
import { BENCH_PATH } from '../core/system-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { leavingUses, libraryModuleOf, missingRemovedLine, removeMissing, removeUses, usesWarning, useRemovedLine } from '../core/module-remove.js';

// the project's bench (null: none) and its single device ({ id, top }, null: a multi-device project's)
async function benchOf(name) {
  const pj = await P.readProject(name);
  const single = isSystemProject(pj) ? null : { id: deviceDir(pj), top: pj.top || null };
  if (!(await P.fileTree(name)).includes(BENCH_PATH)) return { m: null, single };
  try { return { m: normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))), single }; } catch { return { m: null, single }; }
}

// the uses of `module` at `place` (null: everywhere) removed: the bench written, a single device's top unset; its lines
async function removeAt(name, module, place) {
  const { m, single } = await benchOf(name);
  const r = removeUses(m, module, place, { single });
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
  const uses = leavingUses(file, await (await import('./mcp-projects.js')).moduleUsesOf(name, module), m, { single });   // (a bench module's: its chips', #7942)
  return { warning: usesWarning(module, uses), lines: await removeAt(name, module, null) };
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
