// The renaming (a move is one) and the deleting of a project's files and folders, once for every place a project is kept in
// (#9761), as core/project-write.js writes them: the local server's disk (server/projects.js), the browser's storage and the
// folder the user picks (web/js/project-store.js projectOps). What is refused, in which order, and what the project's
// description says after it is said here; how a file or a folder is moved, what a place does when that fails half-way, its
// trash, the project's lock, the paths as the place has them and what a place alone checks stay in the place. Isomorphic
// module (browser + Node).
//
// A place is given as `at`, made for one rename or delete of one project, under its lock, and dropped with it:
//   fail(status, message)   throws the place's refusal
//   hiddenInside(path)      the first hidden file or folder that the folder `path` holds, a Mac's .DS_Store apart, or null
//   project()               the project as it is after the change, to be changed and saved
// and, for a rename (renameIn):
//   kind(path)              'file', 'folder', or null: not there
//   names(folder)           the names in a folder of the project ('' its root), or a promise of them
//   move(from, to)          the file, or the folder and all in it, moved, all of it or none; back too, its description not saved
//   save(project)           its description saved; what it returns is the rename's answer
// or, for a delete (deleteIn):
//   there(path), text(path) whether there is a file or a folder; the file's text
//   remove(path, { trash }) it and all in it removed, all of it or none: its path in the trash when it goes there
//   save(project, changed)  its description saved (`changed`: whether it did)
//   putBack()               what was removed there again, as it was: its description was not saved (#9369)
//   deletesHidden           (optional) a hidden file, or a folder that holds one, may be deleted: the browser's storage, where one of before could not be
//                           removed otherwise, and which has no repository's .git (#9761)
//   removed()               (optional) all done: what the place held aside to put back, let go
import { hiddenRefusal, normalizePath } from './import-gate.js';
import { sameNameIn } from './fold-name.js';
import { BENCH_PATH } from './bench-doc.js';
import { deleteEntries, renameEntries } from './project-entries.js';
import { refuseInFile } from './project-write.js';
import { takenBack } from './take-back.js';

/** Why nothing is renamed to `to`, said as it was asked for (`asked`), or null: a name's rules, the import gate's (#2973). */
export function newNameRefusal(to, asked = to) {
  const { reason } = normalizePath(to);
  return reason ? `'${asked}': not renamed: ${reason}` : null;
}

// (a hidden file is no part of the project, wherever it is kept, #9761, difference 10; the server's links: the place's)
const refuseHidden = (at, path, verb, asked) => { const hidden = hiddenRefusal(path, verb, asked); if (hidden) at.fail(400, hidden); };

// (nor is a folder that holds one: a clone's .git, with its trust mark, #2830, would go with it; difference 11)
const refuseHiddenInside = async (at, path, verb, asked) => {
  const found = await at.hiddenInside(path);
  if (found) at.fail(400, `'${asked}': not ${verb}: the folder holds a hidden file or folder ('${found}')`);
};

/** The file or the folder `from` of the project renamed `to`, both the place's paths, checked; `asked`: as they were asked
 *  for, for the messages. The entries, the constraints path, the files removed from the project (#1228) and the sources'
 *  languages follow (core/project-entries.js renameEntries). Returns what the place's save does. */
export async function renameIn(at, from, to, asked = { from, to }) {
  refuseHidden(at, from, 'renamed', asked.from);
  const kind = await at.kind(from);
  if (!kind) at.fail(404, `file '${asked.from}' not found`);
  if (kind === 'folder') {
    await refuseHiddenInside(at, from, 'renamed', asked.from);
    if (to.startsWith(`${from}/`)) at.fail(400, `cannot move '${asked.from}' into itself`);
  }
  // (a name the folder has in another case is taken too, but the file's own: a rename of its case, #3536)
  const cut = to.lastIndexOf('/'), folder = to.slice(0, Math.max(cut, 0));
  const taken = sameNameIn(to.slice(cut + 1), await at.names(folder));
  if (taken && (folder ? `${folder}/${taken}` : taken) !== from) at.fail(409, `'${asked.to}' already exists`);
  await refuseInFile(at, to);
  // (its description not saved: moved back, #9761)
  return takenBack(async undo => {
    await at.move(from, to);
    undo(`${to} → ${from}`, () => at.move(to, from));
    return at.save(renameEntries(await at.project(), from, to));
  });
}

/** The file or the folder `path` of the project `name` deleted, its entries with it (core/project-entries.js deleteEntries:
 *  the constraints file deleted, none). `trash`: to the place's trash, where it keeps one (#3364); `mustExist`: nothing
 *  there is a 404 (#3537), else nothing to do. Returns its path in the trash, or null. */
export async function deleteIn(at, name, path, { trash = false, mustExist = false, asked = path } = {}) {
  if (!at.deletesHidden) {
    refuseHidden(at, path, 'deleted', asked);
    await refuseHiddenInside(at, path, 'deleted', asked);
  }
  if (mustExist && !await at.there(path)) at.fail(404, `no file or folder '${path}' in the project '${name}'`);
  // (the bench whose part holds the project's device: not deleted, #7923)
  if (path === BENCH_PATH && await at.there(path)) {
    const refused = (await import('./device-settings.js')).benchDeleteRefusal(await at.text(path));
    if (refused) at.fail(409, refused);
  }
  // (its description not saved: put back, for good or to the trash, #9369, #9761)
  return takenBack(async undo => {
    const trashed = await at.remove(path, { trash }) || null;
    undo(path, () => at.putBack());
    const pj = await at.project(), changed = deleteEntries(pj, path);
    await at.save(pj, changed);
    await at.removed?.();
    return trashed;
  });
}
