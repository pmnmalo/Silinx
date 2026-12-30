// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Remove of used Library modules with Make Local Copies (#8231, #11672), over a project store `P` (the Design pane's,
// web/js/design-remove.js; the MCP's remove_from_project and delete_file, server/mcp-sources.js): a copy at each place that uses
// one (core/library-moves.js localCopies), the uses left on the bench removed (core/module-remove.js), the sources out of the
// project's list and, when asked, their files deleted. All of it or nothing; in a store with `commitChange`, one noted change
// (core/whole-change.js): one a stop leaves halfway is settled at the project's next opening. Isomorphic module.
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';
import { localCopies } from './library-moves.js';
import { libraryModuleOf, missingRemovedLine, removeMissing, removeUses, useRemovedLine } from './module-remove.js';
import { deletingFiles } from './file-delete.js';
import { deleteEntries, removeFromProject } from './project-entries.js';
import { BENCH_PATH } from './bench-doc.js';
import { projectWithBench, settingsPart } from './device-settings.js';
import { normalizeCircuit } from './circuit.js';
import { deviceDir } from './import-source.js';
import { systemOnBench } from './project-devices.js';
import { projectModules } from './rename-module.js';
import { usesOf } from './module-names.js';

// the project's bench (null: none) and its single device ({ id, top }, null: a multi-device project's), as the files are now
async function benchOf(P, name) {
  const text = await P.readFile(name, BENCH_PATH).catch(() => null), pj = projectWithBench(await P.readProject(name), text);
  let m = null;
  try { m = normalizeCircuit(JSON.parse(text)); } catch { /* no bench */ }
  // (its top its part's on the bench: in a change being worked out, the description still has the one of before)
  return { m, single: systemOnBench(pj) ? null : { id: deviceDir(pj), top: settingsPart(m)?.module || pj.top || null } };
}

/**
 * The used Library modules of the files `used` given their local copies, then the sources `items` ([{ file, hdl }], the used
 * ones among them) removed from the project `name`, their files deleted too with `del`, with those of `pins` (their modules'
 * constraints files). `jobs`: the uses on the bench that go with them, [module, place (null: everywhere), missing (a missing module's
 * references, #7940), file (the module's)]. Returns { copies (their lines), uses (the uses' lines), deleted (the paths), trashed
 * (where each is in the workspace's trash, when the store says it) }; an Error, nothing changed, when one of its steps cannot be made.
 */
export async function removeCopied(P, name, { used, items, jobs = [], del = false, pins = [] }) {
  const run = (p) => remove(p, name, { used, items, jobs, del, pins }), from = used.map(libraryModuleOf).join(', ');
  if (!P.commitChange) return allOrNothing(P, name, run);
  let trashed = [];
  const S = { ...P, commitChange: async (n, c) => { const r = await P.commitChange(n, c); trashed = r?.trashed ?? []; return r; } };
  return { ...await asOneChange(S, name, () => ({ op: 'remove', from, to: 'lib' }), run), trashed };
}

async function remove(P, name, { used, items, jobs, del, pins }) {
  const copies = [], uses = [], trashed = [];
  for (const f of used) copies.push(...(await localCopies(P, name, f, { single: (await benchOf(P, name)).single })).lines);
  const mods = await projectModules(P, name, { all: true });
  let { m, single } = await benchOf(P, name), changed = false, top = false;
  for (const [mod, place, missing, file] of jobs) {
    const r = (missing ? removeMissing : removeUses)(m, mod, place, { single, mine: file ? usesOf(mods, mod, file) : null });
    if (r.error) throw new Error(r.error);
    if (r.model) { m = r.model; changed = true; }
    if (r.projectTop) { top = true; single = { ...single, top: null }; }
    uses.push(...r.removed.map((u) => useRemovedLine(mod, u)), ...(missing ? [missingRemovedLine(mod)] : []));
  }
  if (changed) await P.writeFile(name, BENCH_PATH, JSON.stringify(m, null, 2));
  const paths = items.flatMap((x) => [x.file, x.hdl]).filter(Boolean), tree = await P.fileTree(name);
  const deleted = del ? [...paths, ...pins].filter((f) => tree.includes(f)) : [];
  await P.updateProject(name, (pj) => {
    if (top) pj.top = '';
    removeFromProject(pj, paths);
    if (del) for (const f of paths) deleteEntries(pj, f);
    return pj;
  });
  // (a device's program among them: none set as its top, #11753)
  const { lines } = await deletingFiles(P, name, async () => {
    for (const f of deleted) { const r = await P.deleteFile(name, f, { trash: true }); if (r?.trashed) trashed.push(r.trashed); }
  });
  return { copies, uses: [...uses, ...lines], deleted, trashed };
}
