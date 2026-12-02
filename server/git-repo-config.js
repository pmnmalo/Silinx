// A repository's own configuration, checked before git runs in it (#3523). Silinx turns off a repository's hooks and
// its fsmonitor (server/git.js), but a repository's .git/config can name other programs git runs during a status, a
// commit, a pull or a push: content filters, merge and diff drivers (which an attributes file only names: their
// commands are the configuration's), a signing program, a credential helper, a remote's helper; and files to include, or addresses rewritten (url.*.insteadOf). A folder that
// came with its own .git (copied into the workspace by hand) is from outside: its configuration holds only the settings
// a plain clone, Silinx and the usual tools write (ALLOWED), or git does not run in it. Some are checked by their value
// too (#6932, #6923): a branch's remote is origin's (or the repository itself), and a repository's own configuration
// signs no commit (its key, its format: the user's own configuration's only).

// section.key in lower case, the subsection (a remote's or a branch's name) as *
const ALLOWED = new Set([
  'core.repositoryformatversion', 'core.filemode', 'core.bare', 'core.logallrefupdates', 'core.ignorecase', 'core.precomposeunicode',
  'core.symlinks', 'core.sparsecheckout', 'core.sparsecheckoutcone', 'core.autocrlf', 'core.eol', 'core.safecrlf',
  'extensions.worktreeconfig', 'extensions.objectformat', 'index.sparse', 'init.defaultbranch',
  // (origin's only, #6932: Silinx adds no other remote, and checks origin's URLs before a fetch or a push)
  'remote.origin.url', 'remote.origin.pushurl', 'remote.origin.fetch', 'remote.origin.tagopt', 'remote.origin.prune', 'remote.origin.gh-resolved',
  // (a branch's: its remote, its merge ref, how it pulls, a description, an editor's note; never its merge options, #6932)
  'branch.*.remote', 'branch.*.pushremote', 'branch.*.merge', 'branch.*.rebase', 'branch.*.description', 'branch.*.vscode-merge-base',
  'user.name', 'user.email', 'commit.gpgsign', 'tag.gpgsign',
  'pull.rebase', 'pull.ff', 'push.default', 'push.autosetupremote', 'merge.ff', 'merge.conflictstyle',
  // (what server/git.js turns off whatever the repository says: its hooks' folder, its fsmonitor, git-lfs's filter)
  'core.hookspath', 'core.fsmonitor',
  'filter.lfs.clean', 'filter.lfs.smudge', 'filter.lfs.process', 'filter.lfs.required', 'lfs.repositoryformatversion',
]);
// the values allowed of those checked by their value (undefined: a key with no value, a boolean's true)
const VALUES = {
  'branch.*.remote': v => v === 'origin' || v === '.', 'branch.*.pushremote': v => v === 'origin' || v === '.',
  'commit.gpgsign': v => /^(false|no|off|0|)$/i.test(v ?? 'true'), 'tag.gpgsign': v => /^(false|no|off|0|)$/i.test(v ?? 'true'),
};
const allowed = (key, value) => ALLOWED.has(key) && (!VALUES[key] || VALUES[key](value));

// 'branch.main.merge' -> 'branch.*.merge' (the section and the key in lower case as git lists them, the subsection as it is)
function general(key) {
  const first = key.indexOf('.'), last = key.lastIndexOf('.');
  return first === last ? key : `${key.slice(0, first)}.*${key.slice(last)}`;
}

/** The first setting of a `git config --list -z` output that is not among the allowed ones (null: none). */
export function refusedSetting(listZ) {
  for (const entry of String(listZ).split('\0')) {
    const nl = entry.indexOf('\n');
    const key = (nl < 0 ? entry : entry.slice(0, nl)).trim(), value = nl < 0 ? undefined : entry.slice(nl + 1);
    if (!key) continue;
    // (a branch's section by its key; any other's subsection named as it is: origin's, git-lfs's filter)
    if (!(key.startsWith('branch.') ? allowed(general(key), value) : allowed(key, value))) return key;
  }
  return null;
}

/** The setting that stops git from running in a repository (null: none). `list(scope)` gives
 *  `git config --<scope> --no-includes --list -z`'s output ('' on a failure). */
export async function repoConfigProblem(list) {
  for (const scope of ['local', 'worktree']) {
    const setting = refusedSetting(await list(scope));
    if (setting) return setting;
  }
  return null;
}
