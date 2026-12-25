// The environment of the git a test runs itself: no configuration of the computer's nor of the user's, a file of the test's
// own in its place (os.devNull is \\.\nul on Windows, which git does not open: "unable to access", #9913), with git's
// automatic maintenance off (#10195): a push or a commit starts it in the background, where it packs the loose objects and
// removes them, and a clone of that repository made meanwhile fails ("failed to copy file … No such file or directory").
// In the file, not in GIT_CONFIG_COUNT: a push does not give those variables to the repository it goes to.
// A test that makes a repository of its own imports this module, for its first effect alone if nothing else: the variables
// that name another repository, a git hook's or a script's, are taken out of the process's environment, or the test's git
// init and commits would go to that one (#10549).
import fs from 'node:fs';
import path from 'node:path';

for (const k of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR']) delete process.env[k];

const NO_MAINTENANCE = '[maintenance]\n\tauto = false\n';

/** The environment for git, its global configuration (no user, no maintenance) kept in the test's scratch folder `tmp`. */
export function gitEnv(tmp) {
  const file = path.join(tmp, 'gitconfig-empty');
  fs.writeFileSync(file, NO_MAINTENANCE);
  return { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: file };
}

/** This process's git, Silinx's own in it (server/git.js, a server started from it): an author, main the first branch, no
 *  maintenance, in `tmp`/gitconfig; `more`: the test's other variables (HOME, the remotes' folder). */
export function gitAuthor(tmp, more = {}) {
  const file = path.join(tmp, 'gitconfig');
  fs.writeFileSync(file, `[user]\n\tname = Ana Aluna\n\temail = ana@example.com\n[init]\n\tdefaultBranch = main\n${NO_MAINTENANCE}`);
  Object.assign(process.env, { GIT_CONFIG_GLOBAL: file, GIT_CONFIG_NOSYSTEM: '1', ...more });
}
