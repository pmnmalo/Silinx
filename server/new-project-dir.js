// Silinx server - a new project's folder made whole or not at all: in a hidden folder of the workspace, then moved into
// place by one rename, so that a server stopped on the way leaves no part of a project, its name free (#11405); the hidden
// folder removed when the command fails, and one that a stop left goes to the .trash (server/projects.js emptyTrash).
//
//   intoNewProjectDir(dir, fill, place) -> fill's result: the clones (#4772, server/git.js gitClone and
//   server/git-github.js's REST clone)
//     fill(tmp):  writes the project into tmp (which does not exist yet: `git clone` makes it), may throw
//     place():    run just before the move (the last checks; a project of the name removed), may throw
//   madeAside(name, make, { place, unplace }) -> make's result: New Project and the imports, which write the project by its
//   name (server/projects.js projectDir: the hidden folder while they run, server/project-making.js)
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { takenName } from '../core/project-create.js';
import { sayTakenBack } from '../core/take-back.js';
import { HttpError, exists, lockProject, projectPlace, settleRenames, tellChanged, whileMoving, workspaceDir } from './projects.js';
import { flushTree, moveFlushed } from './flushed.js';
import { making, whileMaking } from './project-making.js';

/** The project folder `dir` filled by fill(tmp) in a folder of its own, then moved into place after place(). */
export async function intoNewProjectDir(dir, fill, place = async () => {}) {
  const ws = workspaceDir();
  await settleRenames().catch(() => {});   // (a rename left halfway: its old name is not taken over, #11407)
  await fsp.mkdir(ws, { recursive: true });
  const tmp = path.join(ws, `.silinx-clone-${crypto.randomBytes(6).toString('hex')}`);
  try {
    const result = await fill(tmp);
    await flushTree(tmp);   // (git flushes no file it checks out, #11552)
    await place();
    await moveFlushed(tmp, dir);
    return result;
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}

// a hidden folder of the workspace for the project `name`, made here: .new-<name>-<time>
async function hiddenFolder(name) {
  await fsp.mkdir(workspaceDir(), { recursive: true });
  for (let t = Date.now(); ; t++) {
    const tmp = path.join(workspaceDir(), `.new-${name}-${t}`);
    try { await fsp.mkdir(tmp); return tmp; } catch (e) { if (e.code !== 'EEXIST') { sayTakenBack(e, []); throw e; } }
  }
}

/** The project `name` made by make(), under its lock, in a hidden folder, then moved into place: place() just before the
 *  move (the user's own project recorded as trusted), unplace() when that move fails. One made inside another's command (an
 *  import's, that makes an empty project first) is part of it. A folder of its name made meanwhile by another program
 *  stays as it is: a 409. */
export async function madeAside(name, make, { place = async () => {}, unplace = async () => {} } = {}) {
  if (making(name)) return make();
  const dir = projectPlace(name);   // (no project's name: refused, no lock)
  await settleRenames().catch(() => {});   // (as above, before the lock: it takes two)
  return lockProject(name, async () => {
    const taken = () => new HttpError(409, takenName(name, [], true));
    const tmp = await hiddenFolder(name);
    let made;
    try {
      made = await whileMaking(name, tmp, make);
      await flushTree(tmp, { files: false });   // (its files flushed as they were written, #11552)
      if (await exists(dir)) throw taken();
      await whileMoving(async () => {
        try { await place(); await moveFlushed(tmp, dir); } catch (e) {
          const left = await unplace().then(() => [], x => [`${name}'s trust record (${x.message})`]);
          if (['ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(e.code)) throw taken();
          sayTakenBack(e, left);
          throw e;
        }
      });
    } catch (e) { await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {}); throw e; }
    if (made.told) tellChanged(name);
    return made.result;
  });
}
