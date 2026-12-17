// The settings with which Silinx runs git on a repository it did not make (#8713): none of its hooks runs (an empty folder of
// Silinx's), nor its fsmonitor, nor git-lfs's filter (a .lfsconfig cannot send it anywhere); no symbolic link nor
// submodule; https and ssh only; no prompt. Its hidden files (.vscode's tasks, .envrc, .github, .lfsconfig: other tools act
// on them) are left in the repository, out of the folder, by a sparse checkout (#3359). server/git.js's own, for the
// teacher's clones of the students' repositories (server/classroom.js).
import fs from 'node:fs';
import path from 'node:path';
import { configDir } from './toolchain.js';

/** git's -c arguments for a repository of someone else's. */
export function untrustedGitConfig() {
  const hooks = path.join(configDir(), 'git-no-hooks');
  fs.mkdirSync(hooks, { recursive: true });
  return ['-c', `core.hooksPath=${hooks}`, '-c', 'core.fsmonitor=false', '-c', 'core.symlinks=false',
    '-c', 'submodule.recurse=false', '-c', 'fetch.recurseSubmodules=false',
    '-c', 'filter.lfs.smudge=', '-c', 'filter.lfs.clean=', '-c', 'filter.lfs.process=', '-c', 'filter.lfs.required=false',
    '-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always', '-c', 'protocol.ssh.allow=always'];
}

/** The environment of git (and of the GitHub CLI that runs it) on such a repository: no prompt, nothing pointing git at
 *  another repository, never one above `top`. */
export function untrustedGitEnv(top) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
  for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_NAMESPACE', 'GIT_OBJECT_DIRECTORY', 'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG_PARAMETERS']) delete env[k];
  env.GIT_CEILING_DIRECTORIES = path.resolve(top);
  if (!env.GIT_SSH_COMMAND) env.GIT_SSH_COMMAND = 'ssh -o BatchMode=yes';
  return env;
}

/** The sparse checkout's pattern: every file but the hidden ones. */
export const SPARSE_NO_HIDDEN = '/*\n!.*\n';
