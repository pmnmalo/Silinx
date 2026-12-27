// The isomorphic parts of git (#3195): core/github-url.js (a GitHub repository's address checked, a URL's credentials
// removed, a project's name from a repository's), which the server's git and the interface's dialogs share, and
// core/git-messages.js, the console's and the MCP server's texts of a clone, an init, a commit, a push, a pull.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkUrl, redact, nameFromRepo, URL_HINT } from '../core/github-url.js';
import { cloneText, initText, commitText, pushText, pullText, fileLines, shortCommit, changesFirst, conflictCount, someFiles, overwrittenFiles } from '../core/git-messages.js';

test('checkUrl: GitHub\'s https and ssh addresses only, with their hint; a Classroom invitation', () => {
  for (const [u, owner, repo] of [['https://github.com/pmnmalo/Silinx', 'pmnmalo', 'Silinx'], ['https://github.com/ds-2026/lab1-ana.git', 'ds-2026', 'lab1-ana'],
    [' git@github.com:a/b.c.git ', 'a', 'b.c'], ['ssh://git@github.com:22/a/b', 'a', 'b'], ['https://github.com/a/b/', 'a', 'b']]) assert.deepEqual(checkUrl(u), { url: u.trim(), owner, repo }, u);
  for (const u of ['http://github.com/a/b', 'https://github.com/a', 'https://www.github.com/a/b', 'https://github.com/a/b?x=1', 'git@github.com:a/b/c', ' ', null])
    assert.throws(() => checkUrl(u), e => /^not a GitHub repository's address: /.test(e.message) && e.hint === URL_HINT && e.status === 400, String(u));
  assert.throws(() => checkUrl('https://classroom.github.com/a/AbC'), { message: 'a GitHub Classroom invitation, not a repository' });
});

test('redact, nameFromRepo', () => {
  assert.equal(redact('fatal: https://x:y@host/a and ssh://u@h/b'), 'fatal: https://host/a and ssh://h/b');
  assert.equal(redact('git@github.com:a/b'), 'git@github.com:a/b');
  assert.equal(redact(null), '');
  assert.deepEqual(['lab1', 'lab.1', '_x', 'a'.repeat(80)].map(nameFromRepo), ['lab1', 'lab_1', 'p_x', 'a'.repeat(64)]);
});

test('#11357 the files git would not overwrite: each of its lists, the first five files and how many more', () => {
  assert.deepEqual([[], ['a'], ['a', 'b', 'c', 'd', 'e'], ['a', 'b', 'c', 'd', 'e', 'f']].map(someFiles), ['', 'a', 'a, b, c, d, e', 'a, b, c, d, e and 1 more']);
  const list = (head, files) => `error: ${head}\n${files.map(f => `\t${f}\n`).join('')}`;
  const changed = 'Your local changes to the following files would be overwritten by checkout:';
  const fresh = 'The following untracked working tree files would be overwritten by checkout:';
  // git's answer to a switch, whole (git 2.54)
  const git = `${list(changed, ['src/a b.vhd', 'src/ação.vhd'])}Please commit your changes or stash them before you switch branches.\n${list(fresh, ['n.txt'])}Please move or remove them before you switch branches.\nAborting\n`;
  assert.equal(overwrittenFiles(git), `${changed} src/a b.vhd, src/ação.vhd; ${fresh} n.txt`);
  assert.equal(overwrittenFiles(git.replace(/\n/g, '\r\n')), `${changed} src/a b.vhd, src/ação.vhd; ${fresh} n.txt`);
  assert.equal(overwrittenFiles(list(changed, [...'abcdefgh'])), `${changed} a, b, c, d, e and 3 more`);
  assert.equal(overwrittenFiles(`${list('Updating the following directories would lose untracked files in them:', ['src/x'])}\nAborting\n`),
    'Updating the following directories would lose untracked files in them: src/x');
  for (const t of ['', null, 'fatal: not a git repository\n', 'error: pathspec \'x\' did not match any file(s) known to git\n\tx\n']) assert.equal(overwrittenFiles(t), null, String(t));
});

test('the messages', () => {
  const files = [{ path: 'src/a.v', state: 'new' }, { path: 'src/b.vhd', state: 'modified' }, { path: 'c.ucf', state: 'deleted' }, { path: 'd.v', state: 'conflict' }];
  assert.deepEqual(fileLines(files), ['  src/a.v (new)', '  src/b.vhd (changed)', '  c.ucf (deleted)', '  d.v (in conflict)']);
  // (#4581: Changes… and git_status, the conflicts first, each group in git's order; none, one, all)
  const two = [...files, { path: 'a.v', state: 'conflict' }];
  assert.deepEqual(changesFirst(two).map(f => f.path), ['d.v', 'a.v', 'src/a.v', 'src/b.vhd', 'c.ucf']);
  assert.deepEqual([conflictCount(two), conflictCount(files), conflictCount([])], [2, 1, 0]);
  assert.deepEqual(changesFirst(files.slice(0, 3)), files.slice(0, 3));
  assert.deepEqual(changesFirst([]), []);
  assert.notEqual(changesFirst(files), files);   // (a new list: the status's own left in git's order)
  assert.deepEqual(files.map(f => f.path), ['src/a.v', 'src/b.vhd', 'c.ucf', 'd.v']);
  assert.equal(shortCommit('0123456789abcdef'), '0123456');
  assert.equal(cloneText({ project: 'lab1', repository: 'ds/lab1' }), 'Project \'lab1\' opened from the GitHub repository ds/lab1.');
  assert.equal(initText('p', { created: true, remote: null, gitignore: true }), 'Repository made for \'p\'; .gitignore written.');
  assert.equal(initText('p', { created: true, remote: 'https://github.com/a/b', gitignore: false }), 'Repository made for \'p\', its remote https://github.com/a/b.');
  assert.equal(initText('p', { created: false, remote: 'https://github.com/a/b' }), '\'p\': its remote is now https://github.com/a/b.');
  assert.equal(commitText({ commit: 'abcdef0123', branch: 'main', files: files.slice(0, 2) }), 'Committed abcdef0 on main: 2 file(s).\n  src/a.v (new)\n  src/b.vhd (changed)');
  assert.equal(pushText({ pushed: true, branch: 'main', remote: 'a/b' }), 'Pushed main to a/b.');
  assert.equal(pushText({ pushed: false, branch: 'main', remote: 'a/b' }), 'Nothing to push: a/b has every commit of main.');
  assert.equal(pullText({ upToDate: true, branch: 'main' }), 'Already up to date: main has every commit of GitHub\'s.');
  assert.equal(pullText({ upToDate: false, branch: 'main', files: ['x.v'] }), 'Pulled into main: 1 file(s) changed.\n  x.v');
});
