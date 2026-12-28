// Rename Project… on a server (#4641): the interface's route (server.js) and the MCP's rename_project (mcp-sources.js)
// through the same function, checks and messages (core/project-rename.js): refused while a process of the project runs
// (this process's jobs: an implementation, a programming), or while it is shared live (shared(name): the MCP's
// shares; a page refuses its own); then server/projects.js renameProject, and GitHub's record (SILINX_GIT=github) and the MCP's clone's (#6982) moved.
import * as P from './projects.js';
import { listJobs } from './jobs.js';
import { moveGithubMeta } from './git-github.js';
import { moveMcpClone } from './mcp-clones.js';
import { moved } from './mcp-known.js';
import { githubNotMoved, runningProblem, sharedProblem, renamedMessage } from '../core/project-rename.js';

const same = (a, b) => String(a || '').toLowerCase() === String(b || '').toLowerCase();

/** Renames the project `from` `to` -> { name, message }; an HttpError (its status, its message) when it is not. */
export async function renameProjectChecked(from, to, { shared = () => false } = {}) {
  P.projectDir(from);   // (a name that is no project's: its message first)
  if (listJobs().some(j => j.status === 'running' && same(j.meta?.project, from))) throw new P.HttpError(409, runningProblem(from));
  if (shared(from)) throw new P.HttpError(409, sharedProblem(from));
  let warning = null;
  // (what else goes by its name, while the rename is noted still: a stop before it leaves it to be done, #11407)
  const out = await P.renameProject(from, to, { after: async () => {
    warning = await moveGithubMeta(from, to).then(() => null, e => githubNotMoved(from, to, e.message));   // (#10855)
    await moveMcpClone(from, to);   // (a clone the MCP made stays one, #6982)
  } });
  moved(P.projectDir(from), P.projectDir(to));   // (its files known to the MCP's assistant still, #9426)
  return { ...out, message: renamedMessage(from, to), ...(warning && { warning }) };
}
