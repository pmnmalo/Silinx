// The renaming (a move is one) and the deleting of a project's files and folders, once for every place a project is kept in
// (#9761), as core/project-write.js writes them: the local server's disk (server/projects.js), the browser's storage and the
// folder the user picks (web/js/project-store.js projectOps). What is refused, in which order, and what the project's
// description says after it is said here; how a file or a folder is moved, what a place does when that fails half-way, its
// trash, the project's lock, the paths as the place has them and what a place alone checks stay in the place. Isomorphic
// module (browser + Node).
//
// A place is given as `at`, made for one rename or delete of one project, under its lock, and dropped with it:
//   fail(status, message)   throws the place's refusal
//   inside(path)            (optional) the place's own check of what the folder `path` holds: the server's hidden files
//   project()               the project as it is after the change, to be changed and saved
// and, for a rename (renameIn):
//   kind(path)              'file', 'folder', or null: not there
//   names(folder)           the names in a folder of the project ('' its root), or a promise of them
//   move(from, to)          the file, or the folder and all in it, moved
//   save(project)           its description saved; what it returns is the rename's answer
// or, for a delete (deleteIn):
//   there(path), text(path) whether there is a file or a folder; the file's text
//   remove(path, { trash }) it and all in it removed: its path in the trash when it went there
//   save(project, changed)  its description saved (`changed`: whether it did)
//   putBack(trashed)        (optional) what went to the trash back from it, its description not saved (#9369)
import { normalizePath } from './import-gate.js';
import { sameNameIn } from './fold-name.js';
import { BENCH_PATH } from './bench-doc.js';
import { deleteEntries, renameEntries } from './project-entries.js';

/** Why nothing is renamed to `to`, said as it was asked for (`asked`), or null: a name's rules, the import gate's (#2973). */
export function newNameRefusal(to, asked = to) {
  const { reason } = normalizePath(to);
  return reason ? `'${asked}': not renamed: ${reason}` : null;
}

/** The file or the folder `from` of the project renamed `to`, both the place's paths, checked; `asked`: as they were asked
 *  for, for the messages. The entries, the constraints path, the files removed from the project (#1228) and the sources'
 *  languages follow (core/project-entries.js renameEntries). Returns what the place's save does. */
export async function renameIn(at, from, to, asked = { from, to }) {
  const kind = await at.kind(from);
  if (!kind) at.fail(404, `file '${asked.from}' not found`);
  if (kind === 'folder') {
    await at.inside?.(from);
    if (to.startsWith(`${from}/`)) at.fail(400, `cannot move '${asked.from}' into itself`);
  }
  // (a name the folder has in another case is taken too, but the file's own: a rename of its case, #3536)
  const cut = to.lastIndexOf('/'), folder = to.slice(0, Math.max(cut, 0));
  const taken = sameNameIn(to.slice(cut + 1), await at.names(folder));
  if (taken && (folder ? `${folder}/${taken}` : taken) !== from) at.fail(409, `'${asked.to}' already exists`);
  await at.move(from, to);
  return at.save(renameEntries(await at.project(), from, to));
}

/** The file or the folder `path` of the project `name` deleted, its entries with it (core/project-entries.js deleteEntries:
 *  the constraints file deleted, none). `trash`: to the place's trash, where it keeps one (#3364); `mustExist`: nothing
 *  there is a 404 (#3537), else nothing to do. Returns its path in the trash, or null. */
export async function deleteIn(at, name, path, { trash = false, mustExist = false } = {}) {
  await at.inside?.(path);
  if (mustExist && !await at.there(path)) at.fail(404, `no file or folder '${path}' in the project '${name}'`);
  // (the bench whose part holds the project's device: not deleted, #7923)
  if (path === BENCH_PATH && await at.there(path)) {
    const refused = (await import('./device-settings.js')).benchDeleteRefusal(await at.text(path));
    if (refused) at.fail(409, refused);
  }
  const trashed = await at.remove(path, { trash }) || null;
  const pj = await at.project(), changed = deleteEntries(pj, path);
  try { await at.save(pj, changed); } catch (e) { if (trashed) await at.putBack?.(trashed); throw e; }
  return trashed;
}
