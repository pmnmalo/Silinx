// The teacher's run over a repository's pull requests (#10154, server/classroom-pulls.js, `silinx classroom grade --pulls`),
// on local git repositories behind a stand-in for the GitHub CLI, never GitHub:
// - which pull request counts for a student who has several, and what the teacher is told;
// - each one's own commits, the last before the deadline, cloned with no hooks and no symbolic links, nothing pushed;
// - the CSV and the JSON; a comment only when asked, a hidden test's verdict and points alone;
// - the command's arguments, and the guide's commands.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import './git-env.js';   // (git's own variables taken out, #10549)
import { makeTemplate, gradeClassroom } from '../server/classroom.js';
import { classroomCommand } from '../server/classroom-cli.js';
import { choosePulls, deadlineMs, listPulls, pullCommits, reportBody, commentPulls } from '../server/classroom-pulls.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EX = path.join(ROOT, 'exercises/counter4');
const EXERCISE = path.join(EX, 'counter4.exercise.json');
const RIGHT = fs.readFileSync(path.join(EX, 'ref/counter4.vhd'), 'utf8');
const WRONG = RIGHT.replace('count + 1', 'count + 2');
const NO_ENABLE = RIGHT.replace("elsif en = '1' then", 'else');
const isStudent = n => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(n);
let tmp;
before(() => { tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-classroom-pulls-'))); });
after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));

const pr = (number, login, state = 'OPEN', createdAt = '2026-11-20T10:00:00Z', more = {}) => ({ number, author: { login, is_bot: false }, state, createdAt, isCrossRepository: true, ...more });
const counts = r => r.students.map(s => [s.student, s.pull?.number ?? null, s.others]);

test('#10154 which pull request counts: the last opened that was not closed unmerged, by the deadline; what the teacher is told', () => {
  assert.deepEqual(choosePulls([], { isStudent }), { students: [], notes: [] });
  const one = choosePulls([pr(4, 'rui'), pr(3, 'ana')], { isStudent });
  assert.deepEqual([counts(one), one.notes], [[['ana', 3, []], ['rui', 4, []]], []]);
  const many = choosePulls([
    pr(9, 'ana'), pr(3, 'ana'),                          // two open: the last opened
    pr(4, 'bia', 'MERGED'), pr(8, 'bia', 'CLOSED'),      // the last one closed: the merged one
    pr(5, 'eva', 'CLOSED'), pr(7, 'eva', 'CLOSED'),      // all closed: the last one
    pr(6, 'gil', 'MERGED'), pr(10, 'gil'),               // an open one after a merged one: the open one
    pr(11, 'ivo'), pr(12, 'ivo', 'CLOSED')], { isStudent });   // the last one closed: the open one
  assert.deepEqual(counts(many), [['ana', 9, [3]], ['bia', 4, [8]], ['eva', 7, [5]], ['gil', 10, [6]], ['ivo', 11, [12]]]);
  assert.deepEqual(many.notes, ['ana: #9 counts, not #3', 'bia: #4 (merged) counts, not #8', 'eva: #7 (closed) counts, not #5', 'gil: #10 counts, not #6', 'ivo: #11 counts, not #12']);
  // the deadline: one opened after it never counts, whatever its commits' dates
  const late = choosePulls([pr(1, 'ana'), pr(2, 'ana', 'OPEN', '2026-12-02T00:00:00Z'), pr(3, 'rui', 'OPEN', '2026-12-02T00:00:00Z')], { deadline: Date.parse('2026-12-01T23:59:00Z'), isStudent });
  assert.deepEqual([counts(late), late.notes], [[['ana', 1, [2]], ['rui', null, [3]]], ['ana: #1 counts, not #2']]);
  // not a student's: the repository's own branch, a bot, an account that is gone or would name another folder
  const odd = choosePulls([pr(1, 'teacher', 'OPEN', undefined, { isCrossRepository: false }), pr(2, 'app/dependabot', 'OPEN', undefined, { author: { login: 'app/dependabot', is_bot: true } }), pr(3, ''), pr(4, '..'), { ...pr(5, 'x'), author: null }], { isStudent });
  assert.deepEqual(odd, { students: [], notes: ['#1 (teacher): from the repository\'s own branch, not from a fork: not graded',
    '#3: its author\'s account is not one to grade (\'\'): not graded', '#4: its author\'s account is not one to grade (\'..\'): not graded', '#5: its author\'s account is not one to grade (\'\'): not graded'] });
});

test('#10154 the deadline read: a date alone is its end, a zone kept', () => {
  assert.equal(deadlineMs('2026-12-01'), new Date(2026, 11, 1, 23, 59, 59).getTime());
  assert.equal(deadlineMs('2026-12-01 23:59'), new Date(2026, 11, 1, 23, 59).getTime());
  assert.equal(deadlineMs('2026-12-01Z'), Date.UTC(2026, 11, 1, 23, 59, 59));
  assert.equal(deadlineMs('2026-12-01T23:59+0100'), Date.UTC(2026, 11, 1, 22, 59));
  assert.ok(Number.isNaN(deadlineMs('2026-13-45')));
});

test('#10154 the lists read from GitHub: a repository\'s name only, a pull request of too many commits refused', async () => {
  const none = async () => { throw new Error('nothing run'); };
  for (const bad of ['repo', 'o/r/x', 'o/..', '-o/r', 'https://github.com/o/r', 'o/r --web']) await assert.rejects(listPulls(bad, { runner: none }), { message: `the repository of the pull requests: <owner>/<repository>, not '${bad}'` });
  const shas = n => async () => ({ stdout: `${Array.from({ length: n }, (_, i) => `c${i}`).join('\n')}\n` });
  assert.equal((await pullCommits('o/r', 3, { runner: shas(249) })).size, 249);
  await assert.rejects(pullCommits('o/r', 3, { runner: shas(250) }), { message: '#3 has 250 commits or more, and GitHub lists no more: grade it by hand' });
});

test('#10154 a student\'s own ``` cannot leave the comment\'s fence; a comment refused is told, the others made', async () => {
  const ex = { title: 'Counter', tests: [] };
  const r = n => ({ submission: n, points: 0, max: 10, verdict: 'WA', verdictName: 'Wrong Answer', design: { verdict: null, messages: [], warnings: [] },
    tests: [{ id: 'a', title: 'a', visible: true, verdict: 'WA', points: 0, max: 10, messages: ['````\n@everyone'] }] });
  const body = reportBody(r('ana'), ex);
  assert.match(body, /^Silinx's grading of Counter:\n\n`{5}\nana: 0 \/ 10 points[\s\S]*````\n@everyone\n`{5}\n$/);
  const made = [];
  const runner = async (cmd, args) => { if (args[2] === '1') throw Object.assign(new Error('x'), { stderr: 'locked\nmore' }); made.push(args[2]); return { stdout: '' }; };
  assert.deepEqual(await commentPulls('o/r', [{ r: r('ana'), pull: { number: 1 }, commit: null }, { r: r('rui'), pull: { number: 2 }, commit: null }], ex, { runner }), ['ana: no comment on #1: locked']);
  assert.deepEqual(made, ['2']);
});

// ---------------------------------------------------------------- the run
const exec = promisify(execFile);
const git = (cwd, date, ...args) => execFileSync('git', ['-c', 'user.name=Student', '-c', 'user.email=student@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'maintenance.auto=false', ...args], { cwd, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } }).trim();
/** The teacher's repository (the template on main) with its pull requests: each { …pr, commits: [{ date, files, link }] }. */
function teacherRepo(name, pulls) {
  const work = path.join(tmp, 'work', name), t0 = '2026-11-01T10:00:00Z', commits = {};
  makeTemplate(EXERCISE, path.join(EX, 'starter'), work);
  git(work, t0, 'init', '-q', '-b', 'main');
  git(work, t0, 'add', '.'); git(work, t0, 'commit', '-q', '-m', 'The starter');
  for (const p of pulls) {
    git(work, t0, 'switch', '-q', '-c', `pr${p.number}`, 'main');
    commits[p.number] = p.commits.map(c => {
      for (const [f, text] of Object.entries(c.files)) { fs.mkdirSync(path.dirname(path.join(work, f)), { recursive: true }); fs.writeFileSync(path.join(work, f), text); }
      if (c.link) fs.symlinkSync(c.link[1], path.join(work, c.link[0]));
      git(work, c.date, 'add', '.'); git(work, c.date, 'commit', '-q', '-m', c.date);
      return git(work, c.date, 'rev-parse', 'HEAD');
    });
  }
  git(work, t0, 'switch', '-q', 'main');
  const bare = path.join(tmp, `${name}.git`);
  git(tmp, t0, 'clone', '-q', '--bare', work, bare);
  for (const p of pulls) { git(bare, t0, 'update-ref', `refs/pull/${p.number}/head`, commits[p.number].at(-1)); git(bare, t0, 'branch', '-q', '-D', `pr${p.number}`); }
  return { bare, pulls, commits };
}
/** The GitHub CLI's stand-in: what is read, and the comments made; anything else (a push, an issue, a merge) fails. */
function fakeGh(repo, comments = []) {
  return async (cmd, args, opts = {}) => {
    if (cmd === 'git') { assert.ok(!args.includes('push')); assert.equal(opts.env.GIT_TERMINAL_PROMPT, '0'); return exec('git', args, opts); }
    assert.equal(cmd, 'gh');
    const [a, b] = args;
    if (a === 'pr' && b === 'list') {
      assert.deepEqual(args.slice(2), ['--repo', 'teacher/counter', '--state', 'all', '--limit', '4000', '--json', 'number,author,state,createdAt,isCrossRepository']);
      return { stdout: JSON.stringify(repo.pulls.map(({ commits: _, ...p }) => p)) };
    }
    if (a === 'api') {
      const n = /^repos\/teacher\/counter\/pulls\/(\d+)\/commits\?per_page=100$/.exec(args[2])[1];
      assert.deepEqual([args[1], args.slice(3)], ['--paginate', ['--jq', '.[].sha']]);
      return { stdout: `${repo.commits[n].join('\n')}\n` };
    }
    if (a === 'repo' && b === 'clone') {
      assert.equal(args[2], 'teacher/counter');
      for (const c of ['core.symlinks=false', 'core.fsmonitor=false', 'filter.lfs.smudge=', 'protocol.allow=never', 'core.sparseCheckout=true', '--no-recurse-submodules']) assert.ok(args.includes(c), c);
      assert.ok(args.some(x => x.startsWith('core.hooksPath=')));
      return exec('git', ['clone', ...args.slice(5), '-c', 'protocol.file.allow=always', `file://${repo.bare}`, args[3]], opts);
    }
    if (a === 'pr' && b === 'comment') { assert.deepEqual([args[3], args[4], args[5]], ['--repo', 'teacher/counter', '--body']); comments.push({ number: +args[2], body: args[6] }); return { stdout: '' }; }
    throw new Error(`unexpected gh ${args.join(' ')}`);
  };
}
const design = text => ({ 'src/counter4.vhd': text });

test('#10154 the run: one submission per student, the last commit before the deadline, comments only when asked', { timeout: 600000, skip: process.platform === 'win32' && 'symbolic links need a privilege on Windows' }, async () => {
  const flag = path.join(tmp, 'hook-ran');
  const repo = teacherRepo('counter', [
    { ...pr(1, 'ana'), commits: [{ date: '2026-11-20T10:00:00Z', files: design(WRONG) }] },
    // (ana's second: right; with a hidden file, and hooks of her own that nothing runs)
    { ...pr(4, 'ana'), commits: [{ date: '2026-11-21T10:00:00Z', files: { ...design(RIGHT), '.vscode/tasks.json': '{}\n', 'hooks/post-checkout': `#!/bin/sh\necho ran > '${flag}'\n` } }] },
    // (rui: right before the deadline, the enable lost after it)
    { ...pr(2, 'rui', 'MERGED'), commits: [{ date: '2026-11-20T10:00:00Z', files: design(RIGHT) }, { date: '2026-12-02T10:00:00Z', files: design(NO_ENABLE) }] },
    { ...pr(3, 'eva', 'CLOSED'), commits: [{ date: '2026-11-20T10:00:00Z', files: design(WRONG), link: ['src/secret.vhd', '/etc/hosts'] }] },
    // (gil: opened in time, his only commit dated after the deadline: never the starter's own commit)
    { ...pr(5, 'gil'), commits: [{ date: '2026-12-03T10:00:00Z', files: design(RIGHT) }] },
    { ...pr(6, 'zoe', 'OPEN', '2026-12-02T10:00:00Z'), commits: [{ date: '2026-11-20T10:00:00Z', files: design(RIGHT) }] },
    { ...pr(7, 'teacher', 'OPEN', undefined, { isCrossRepository: false }), commits: [{ date: '2026-11-20T10:00:00Z', files: { 'NOTES.md': 'x\n' } }] }]);
  const refs = () => git(repo.bare, '', 'for-each-ref'), was = refs();
  const comments = [], notes = [], csv = path.join(tmp, 'g.csv'), json = path.join(tmp, 'g.json');
  const NOTES = ['#7 (teacher): from the repository\'s own branch, not from a fork: not graded', 'ana: #4 counts, not #1', 'eva: #3 (closed) counts'];

  // with no deadline: each one's last commit, and nothing written on GitHub
  const r = await gradeClassroom(EXERCISE, { pulls: 'teacher/counter', outDir: path.join(tmp, 'run1'), csv, json, onNote: n => notes.push(n), runner: fakeGh(repo, comments) });
  assert.deepEqual([r.problems, notes, r.notes, comments, r.commented], [[], NOTES, NOTES, [], 0]);
  assert.deepEqual(r.results.map(x => [x.submission, x.verdict, x.points]), [['ana', 'AC', 100], ['eva', 'WA', 10], ['gil', 'AC', 100], ['rui', 'WA', 30], ['zoe', 'AC', 100]]);
  assert.deepEqual(r.pulls, [['ana', 4], ['eva', 3], ['gil', 5], ['rui', 2], ['zoe', 6]].map(([s, n]) => [s, n, repo.commits[n].at(-1)]));
  assert.equal(fs.readFileSync(csv, 'utf8').split('\n')[0], 'submission,points,max,verdict,count,count points,random,random points,bench,bench points,impl,impl points');
  assert.deepEqual(JSON.parse(fs.readFileSync(json, 'utf8')).map(x => [x.submission, x.points]), [['ana', 100], ['eva', 10], ['gil', 100], ['rui', 30], ['zoe', 100]]);
  assert.deepEqual([fs.existsSync(path.join(tmp, 'run1/ana/.vscode')), fs.existsSync(flag)], [false, false]);
  assert.equal(fs.lstatSync(path.join(tmp, 'run1/eva/src/secret.vhd')).isSymbolicLink(), false);
  assert.equal(fs.readFileSync(path.join(tmp, 'run1/eva/src/secret.vhd'), 'utf8'), '/etc/hosts');

  // the deadline, and the comments asked
  const late = await gradeClassroom(EXERCISE, { pulls: 'teacher/counter', outDir: path.join(tmp, 'run2'), before: '2026-12-01T23:59:00Z', comments: true, similar: { starter: path.join(EX, 'starter') }, runner: fakeGh(repo, comments) });
  assert.deepEqual([late.problems, late.notes, late.commented], [[], NOTES, 4]);
  assert.deepEqual(late.results.map(x => [x.submission, x.verdict, x.points, x.design.messages]), [['ana', 'AC', 100, []], ['eva', 'WA', 10, []], ['gil', 'CE', 0, ['no commit before the deadline']],
    ['rui', 'AC', 100, []], ['zoe', 'CE', 0, ['no pull request opened before the deadline']]]);
  assert.equal(late.pulls.find(p => p[0] === 'rui')[2], repo.commits[2][0]);
  assert.deepEqual(comments.map(c => c.number), [4, 3, 5, 2]);
  const eva = comments[1].body;
  assert.ok(eva.startsWith(`Silinx's grading of 4-bit counter with enable (commit ${repo.commits[3][0].slice(0, 7)}, the last commit before 2026-12-01T23:59:00Z):\n\n\`\`\`\neva: 10 / 100 points (Wrong Answer)\n`), eva);
  // (a hidden test: its verdict and points alone; the visible one's difference; nothing of the comparison)
  assert.match(eva, / {2}- random \(Random inputs against the reference\): WA Wrong Answer, 0 \/ 40 \[hidden\]\n {2}- bench \(The wrap and the reset while counting\): WA Wrong Answer, 0 \/ 20 \[hidden\]\n/);
  assert.match(eva, /cycle 1 \(vectors line 4\): q is 0010, expected 0001/);
  for (const c of comments) assert.doesNotMatch(c.body, /after 5 counts|vectors line 2\)|tb_counter4|[Ss]imilar/);
  assert.equal(refs(), was, 'nothing pushed');
});

test('#10154 one that cannot be cloned: said in the teacher\'s results, no comment; no pull request; a wrong deadline', { timeout: 120000 }, async () => {
  const comments = [], repo = { pulls: [pr(1, 'ana')], commits: { 1: ['x'] }, bare: path.join(tmp, 'none.git') };
  const r = await gradeClassroom(EXERCISE, { pulls: 'teacher/counter', outDir: path.join(tmp, 'run3'), comments: true, runner: fakeGh(repo, comments) });
  assert.deepEqual([r.results.map(x => [x.submission, x.verdict]), comments, r.commented], [[['ana', 'CE']], [], 0]);
  assert.match(r.results[0].design.messages[0], /^the pull request could not be cloned: /);
  const run = (n, more, pulls = []) => gradeClassroom(EXERCISE, { pulls: 'teacher/counter', outDir: path.join(tmp, n), runner: fakeGh({ pulls }), ...more });
  assert.deepEqual((await run('run4')).problems, ['teacher/counter has no pull request from a student\'s fork']);
  assert.deepEqual((await run('run5', { before: '2026-13-45' })).problems, ['--before: a date, or a date and time (2026-12-01T23:59), not \'2026-13-45\'']);
});

test('#10154 the command: its arguments, what it prints; the guide\'s commands', { timeout: 300000 }, async () => {
  const run = async (a, runner) => { let out = '', err = ''; const code = await classroomCommand(a, { out: t => { out += t; }, err: t => { err += t; }, runner }); return { code, out, err }; };
  const P = ['grade', EXERCISE, '--pulls', 'teacher/counter'];
  assert.deepEqual(await run(P), { code: 1, out: '', err: 'silinx classroom grade: give the exercise and --out\n' });
  for (const more of [['--org', 'o'], ['--assignment', 'a'], ['--issues']]) assert.deepEqual(await run([...P, '--out', 'x', ...more]), { code: 1, out: '', err: 'silinx classroom grade: --pulls takes the place of --org and --assignment, and --comments of --issues\n' });
  assert.deepEqual(await run(['grade', EXERCISE, '--org', 'o', '--assignment', 'a', '--out', 'x', '--comments']), { code: 1, out: '', err: 'silinx classroom grade: --comments goes with --pulls\n' });
  assert.deepEqual(await run(['grade', EXERCISE, '--pulls', 'nothing', '--out', path.join(tmp, 'c0')]), { code: 1, out: '', err: 'silinx classroom grade: the repository of the pull requests: <owner>/<repository>, not \'nothing\'\n' });
  const comments = [], repo = teacherRepo('cli', [{ ...pr(1, 'ana', 'CLOSED'), commits: [{ date: '2026-11-20T10:00:00Z', files: design(RIGHT) }] }]);
  assert.deepEqual(await run([...P, '--out', path.join(tmp, 'c1'), '--quiet'], fakeGh(repo, comments)), { code: 0, out: 'ana: #1 (closed) counts\n1 of 1 student(s) Accepted\n', err: '' });
  assert.equal(comments.length, 0);
  assert.deepEqual(await run([...P, '--out', path.join(tmp, 'c2'), '--quiet', '--comments'], fakeGh(repo, comments)), { code: 0, out: 'ana: #1 (closed) counts\n1 of 1 student(s) Accepted; 1 comment(s) on the pull requests\n', err: '' });
  assert.equal(comments.length, 1);
  const doc = fs.readFileSync(path.join(ROOT, 'docs/user/en/classroom.md'), 'utf8');
  const commands = [...doc.matchAll(/^silinx classroom grade (.+--pulls .+)$/gm)].map(m => m[1].split(' ').filter(a => a.startsWith('--')));
  assert.deepEqual(commands, [['--pulls', '--out', '--before', '--csv'], ['--pulls', '--out', '--before', '--comments', '--quiet']]);
});
