// What a Git command of a page's (Pull from GitHub, Switch Branch…, Merge Branch…) wrote in the project, told apart from
// what another program wrote meanwhile (#9544): the watcher (server/project-watch.js command) asks it once the command
// ended and the folder was read. Git's are the files it tracks, before the command or after it, that are as the last
// commit has them now (a failed command's too: put back as they were); a file it does not track, or not as committed,
// is another program's.
import { ok, needRepo, gitStatus } from './git.js';

// the files git tracks in the project's folder, by their paths in it
const tracked = async dir => (await ok('ls-files', ['ls-files', '-z', '--', '.'], { cwd: dir })).split('\0').filter(Boolean);

/** Before a Git command of the project `name`: mine(changes) -> Promise<those of the changes that are the command's>;
 *  null for a project in no repository (or git not there): nothing to tell apart. */
export async function gitWrites(name) {
  let repo, before;
  try { repo = await needRepo(name); before = await tracked(repo.dir); } catch { return null; }
  return async changes => {
    if (!changes.length) return [];
    const known = new Set([...before, ...await tracked(repo.dir)]);
    const other = new Set((await gitStatus(name)).files.map(f => f.path));
    return changes.filter(c => known.has(c.path) && !other.has(c.path));
  };
}
