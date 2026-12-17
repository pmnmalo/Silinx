// Open from GitHub Repository… in the server editions and the MCP's git_clone (#4618): a clone onto a project of the same
// name opens it, replaces it or keeps both, as ifExists says (core/git-clone-exists.js), through the back end in use
// (the system's git, or GitHub's API: SILINX_GIT=github); a project replaced goes to the workspace's .trash folder.
import fs from 'node:fs';
import * as Git from './git.js';
import * as GH from './git-github.js';
import * as P from './projects.js';
import { cloneOrChoose } from '../core/git-clone-exists.js';
import { recordMcpClone, forgetMcpClone } from './mcp-clones.js';

// the names a remote's repository goes by: GitHub's, and the tests' local repository it is cloned from (GIT_TESTING)
function names(remote) {
  const out = [`${remote.owner}/${remote.repo}`];
  const local = Git.GIT_TESTING.remoteOf?.(remote);
  if (local) { const r = Git.checkUrl(local); out.push(`${r.owner}/${r.repo}`); }
  return out.map(n => n.toLowerCase());
}

/** Clone a GitHub repository as a project: { url, name, ifExists ('error' | 'open' | 'replace' | 'rename'),
 *  discardChanges, madeBy, hold } -> the result of cloneOrChoose. hold(name) -> Promise<release>: the project replaced
 *  or removed held while this server writes it (the project watcher's acquire, #6403: its files, the old project's gone
 *  and the clone's come, this server's own, not told to the page that asked as changed outside Silinx). A project the MCP
 *  server cloned is recorded as one (#6982, mcp-clones.js: git_push sends it only to mcp.remotes), one the interface
 *  cloned is not. */
export async function gitCloneChoosing({ url, name = null, ifExists = 'error', discardChanges = false, madeBy = null, hold = async () => () => {} }) {
  const B = GH.githubBackend() ? GH : Git;
  const held = async (n, fn) => { const release = await hold(n); try { return await fn(); } finally { release(); } };
  const r = await cloneOrChoose({
    GitError: Git.GitError, checkUrl: Git.checkUrl, nameFromRepo: Git.nameFromRepo,
    exists: async n => fs.existsSync(P.projectDir(n)),
    status: n => B.gitStatus(n),
    remove: n => held(n, async () => { await P.deleteProject(n); return true; }),
    // (a replace: held from the clone's start to the new folder in place, the old one's removal within it)
    clone: ({ url: u, name: n, replace }) => (replace ? held(n, () => B.gitClone({ url: u, name: n, madeBy, replace })) : B.gitClone({ url: u, name: n, madeBy, replace })),
    sameRepository: (have, remote) => !!have && names(remote).includes(String(have).toLowerCase()),
  }, { url, name, ifExists, discardChanges });
  if (!r.opened && madeBy !== 'mcp') await forgetMcpClone(r.project);
  // (a clone of the MCP's that cannot be recorded as one is removed, never left to push anywhere, #8714)
  if (!r.opened && madeBy === 'mcp') {
    try { await recordMcpClone(r.project, r.repository); } catch (e) {
      await held(r.project, () => P.deleteProject(r.project)).catch(() => {});
      throw new Git.GitError(`the clone of ${r.repository} was removed: Silinx could not record it as the MCP server's (${e.code || e.message}), and git_push limits only a clone it records to mcp.remotes`,
        'Check that Silinx\'s configuration folder can be written, then clone again.', 500);
    }
  }
  return r;
}
