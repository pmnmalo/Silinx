// A repository's own configuration (#3523, server/git-repo-config.js): the settings a clone, Silinx and the usual tools
// write are allowed (some by their value too); any other (a program git runs, an included file, a rewritten address,
// another remote, a branch's merge options, a signing key) is named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { refusedSetting, repoConfigProblem } from '../server/git-repo-config.js';

const list = pairs => pairs.map(([k, v]) => (v === undefined ? k : `${k}\n${v}`)).join('\0') + '\0';

test('the allowed settings, and the first refused one named as git lists it', async () => {
  const plain = [['core.repositoryformatversion', '0'], ['core.filemode', 'true'], ['core.bare', 'false'], ['core.logallrefupdates', 'true'], ['core.ignorecase', 'true'],
    ['core.precomposeunicode', 'true'], ['core.sparsecheckout', 'true'], ['core.sparsecheckoutcone', 'false'], ['remote.origin.url', 'https://github.com/a/b'],
    ['remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], ['remote.origin.pushurl', 'x'], ['branch.main.remote', 'origin'], ['branch.feature/a.b.merge', 'refs/heads/x'],
    ['branch.dev.remote', '.'], ['branch.dev.pushremote', 'origin'], ['branch.main.rebase', 'false'], ['branch.main.description', 'x'], ['branch.main.vscode-merge-base', 'origin/main'],
    ['commit.gpgsign', 'false'], ['tag.gpgsign', 'no'], ['user.name', 'Ana'], ['core.hookspath', '/x'], ['core.fsmonitor', 'x'], ['filter.lfs.clean', 'git-lfs clean -- %f']];
  assert.equal(refusedSetting(list(plain)), null);
  assert.equal(refusedSetting(''), null);
  for (const key of ['filter.x.clean', 'filter.lfs.other', 'merge.x.driver', 'diff.x.textconv', 'gpg.program', 'credential.helper', 'credential.https://github.com.helper', 'core.sshcommand',
    'core.pager', 'include.path', 'includeif.gitdir:/.path', 'url.https://x/.insteadof', 'remote.origin.vcs', 'remote.origin.uploadpack', 'alias.st', 'branch.main', 'remote.url', 'unknown.key',
    // (#6932: a branch's merge options, any key of a branch's not listed, another remote's; #6923: a signing key, its format)
    'branch.main.mergeoptions', 'branch.feature/a.b.mergeoptions', 'branch.main.other', 'remote.up.url', 'remote.up.stream.pushurl', 'remote.Origin.fetch',
    'user.signingkey', 'gpg.format'])
    assert.equal(refusedSetting(list([...plain, [key, 'v'], ['gpg.program', 'later']])), key, key);
  // some by their value too (#6932, #6923): a branch's remote origin or the repository itself; no commit nor tag signed
  // (a key with no value: a boolean's true)
  for (const [key, value] of [['branch.main.remote', 'up'], ['branch.main.remote', 'Origin'], ['branch.main.pushremote', 'up'], ['branch.main.remote', undefined],
    ['commit.gpgsign', 'true'], ['commit.gpgsign', undefined], ['tag.gpgsign', 'yes'], ['tag.gpgsign', '1']])
    assert.equal(refusedSetting(list([...plain, [key, value]])), key, `${key} ${value}`);
  // (a value over several lines is its key's)
  assert.equal(refusedSetting(list([['user.name', 'a\nfilter.x.clean\nb']])), null);
  // both scopes read, the local one first
  const scopes = [];
  assert.equal(await repoConfigProblem(async s => { scopes.push(s); return s === 'worktree' ? list([['core.editor', 'x']]) : list(plain); }), 'core.editor');
  assert.deepEqual(scopes, ['local', 'worktree']);
  assert.equal(await repoConfigProblem(async () => ''), null);
});
