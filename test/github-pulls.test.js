// A project handed in as a pull request (#9241, core/github-pulls.js) against the stand-in for GitHub: the state of a fork's
// branch, what is missing before it, the submission made once and never twice, GitHub's own page where the sign-in cannot
// make it, GitHub's refusals, and a fork's checks with those its pull request ran in the teacher's repository.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { githubClient } from '../core/github-api.js';
import { checksLines } from '../core/github-checks.js';
import { pullState, submitPull, pullChecks, submitText, pullStateText } from '../core/github-pulls.js';
import { fakeGitHub } from './fake-github.mjs';

const BASE = 'teacher/lab1', FORK = 'student/lab1';
let gh;
const client = (token = gh.token) => githubClient({ fetch: gh.fetch, token: () => token });
const status = (o = {}) => ({ project: 'lab1', repository: true, remote: FORK, branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0, files: [], ...o });
const posts = () => gh.requests.filter(r => r.method !== 'GET');
const refused = (p, message, hint) => assert.rejects(p, e => { assert.equal(e.message, message); if (hint !== undefined) assert.equal(e.hint, hint); return true; });
beforeEach(() => {
  gh = fakeGitHub();
  gh.seed(BASE, { 'a.vhd': '-- a\n' }, { writers: ['teacher'] });
  gh.fork(BASE, FORK);
  gh.commitFiles(FORK, { 'a.vhd': '-- mine\n' });
});

test('a fork\'s state: where it goes, none open yet, nothing missing; nothing written', async () => {
  const p = await pullState(client(), status());
  assert.deepEqual(p, { project: 'lab1', head: FORK, branch: 'main', base: BASE, baseBranch: 'main', basePrivate: false, fork: true, open: null, missing: null });
  assert.equal(pullStateText(p), 'lab1: no pull request open, from student/lab1 (main) to teacher/lab1 (main).\nteacher/lab1 is public: anyone can read its pull requests, the other students too.');
  assert.deepEqual(posts(), []);
});

test('submitted once: made with its title and message, then the one open is said, a push updating it', async () => {
  const asked = [], opts = { title: ' Lab 1 ', body: 'Done.\n', allow: b => asked.push(b) };
  const r = await submitPull(client(), status(), opts);
  assert.equal(r.done, 'created');
  assert.deepEqual(r.pull, { number: 1, title: 'Lab 1', url: 'https://github.com/teacher/lab1/pull/1' });
  assert.equal(submitText(r), 'Pull request #1 made, from student/lab1 (main) to teacher/lab1 (main): https://github.com/teacher/lab1/pull/1\nteacher/lab1 is public: anyone can read its pull requests, the other students too.');
  assert.deepEqual(gh.pulls(BASE), [{ number: 1, state: 'open', title: 'Lab 1', body: 'Done.', head: { full: FORK, branch: 'main' }, base: 'main' }]);
  gh.commitFiles(FORK, { 'a.vhd': '-- better\n' });
  const again = await submitPull(client(), status(), opts);
  assert.equal(again.done, 'open');
  assert.equal(submitText(again), 'Pull request #1 is open already, and has every commit pushed: https://github.com/teacher/lab1/pull/1\nteacher/lab1 is public: anyone can read its pull requests, the other students too.');
  assert.equal(posts().length, 1);
  assert.deepEqual(asked, [BASE]);
  assert.match(pullStateText(await pullState(client(), status())), /^lab1: pull request #1 open, from /);
  // (closed by the teacher: a new one)
  gh.pulls(BASE)[0].state = 'closed';
  assert.equal((await submitPull(client(), status(), opts)).pull.number, 2);
  assert.ok(gh.requests.every(q => !q.url.includes(gh.token)));
});

test('a private repository: who can read its pull requests said in the state and in every answer of a submission', async () => {
  gh.seed('teacher/secret', { 'a.vhd': '-- a\n' }, { private: true, writers: ['teacher'] });
  gh.fork('teacher/secret', 'student/secret');
  gh.commitFiles('student/secret', { 'a.vhd': '-- mine\n' });
  const s = status({ remote: 'student/secret' }), READERS = 'teacher/secret is private: everyone who can read it can read its pull requests, the other students too, where they have access.';
  const p = await pullState(client(), s);
  assert.equal(p.basePrivate, true);
  assert.equal(pullStateText(p).split('\n')[1], READERS);
  gh.fineGrained({});
  const page = await submitPull(client(), s, { title: 'x' });
  gh.fineGrained(null);
  const made = await submitPull(client(), s, { title: 'x' }), open = await submitPull(client(), s, { title: 'x' });
  assert.deepEqual([page, made, open].map(r => [r.done, submitText(r).split('\n')[1]]), [['page', READERS], ['created', READERS], ['open', READERS]]);
});

test('what is missing: not committed, not pushed, never pushed; on the default branch of a repository that is no fork', async () => {
  const cases = [
    [{ files: [{ path: 'a.vhd' }], ahead: 1 }, 'the project has 1 change(s) not committed'],
    [{ upstream: null, branch: 'work' }, 'the branch \'work\' is not on GitHub yet'],
    [{ ahead: 2 }, 'the project has 2 commit(s) not pushed'],
  ];
  gh.seed('student/own', { 'a.vhd': '-- a\n' });
  cases.push([{ remote: 'student/own' }, 'the project is on \'main\', the branch a pull request goes to']);
  for (const [o, message] of cases) {
    const p = await pullState(client(), status(o));
    assert.equal(p.missing.message, message);
    assert.equal(pullStateText(p).split('\n')[2], `Not ready to submit: ${message}. ${p.missing.hint}`);
    await refused(submitPull(client(), status(o), { title: 'x' }), message, p.missing.hint);
  }
  assert.deepEqual(posts(), []);
});

test('a branch of a repository that is no fork: to its default branch', async () => {
  gh.seed('student/own', { 'a.vhd': '-- a\n' });
  gh.repos.get('student/own').refs.set('work', gh.head('student/own'));
  gh.commitFiles('student/own', { 'b.vhd': '-- b\n' }, { branch: 'work' });
  const r = await submitPull(client(), status({ remote: 'student/own', branch: 'work', upstream: 'origin/work' }), { title: 'Work' });
  assert.deepEqual([r.done, r.base, r.fork, gh.pulls('student/own')[0].head.branch], ['created', 'student/own', false, 'work']);
});

test('a fork in the teacher\'s own account: its repository named, not the teacher\'s branch of that name', async () => {
  gh.seed('student/base', { 'a.vhd': '-- a\n' });
  gh.fork('student/base', 'student/copy');
  gh.commitFiles('student/copy', { 'a.vhd': '-- copy\n' });
  const s = status({ remote: 'student/copy' });
  assert.equal((await submitPull(client(), s, { title: 'Copy' })).done, 'created');
  assert.equal(gh.pulls('student/base')[0].head.full, 'student/copy');
  // (another fork's branch of the same name is not this one's pull request)
  gh.fork('student/base', 'student/copy2');
  assert.equal((await pullState(client(), status({ remote: 'student/copy2' }))).open, null);
});

test('no sign-in, or a token that may not: GitHub\'s own page, filled in, nothing made; the caller\'s word asked first', async () => {
  const page = 'https://github.com/teacher/lab1/compare/main...student:lab1:main?expand=1&title=Lab%201%20%26%20more&body=a%0Ab';
  const o = { title: 'Lab 1 & more', body: 'a\nb' };
  const r = await submitPull(client(null), status(), o);
  assert.deepEqual([r.done, r.pull, r.page], ['page', null, page]);
  assert.equal(submitText(r), `Silinx cannot make the pull request with this sign-in: make it on GitHub's page, from student/lab1 (main) to teacher/lab1 (main): ${page}\nteacher/lab1 is public: anyone can read its pull requests, the other students too.`);
  assert.deepEqual(posts(), []);
  gh.fineGrained({});
  assert.equal((await submitPull(client(), status(), o)).page, page);
  gh.fineGrained(null);
  // (a long message is not put in the address)
  assert.doesNotMatch((await submitPull(client(null), status(), { title: 'x', body: 'y'.repeat(2000) })).page, /body=/);
  await refused(submitPull(client(), status(), { ...o, allow: b => { throw new Error(`not ${b}`); } }), 'not teacher/lab1');
  assert.deepEqual(gh.pulls(BASE), []);
});

test('GitHub\'s refusals: nothing new to hand in, one made meanwhile, another reason; a parent that cannot be seen', async () => {
  gh.repos.delete(FORK);
  gh.fork(BASE, 'student/same');
  await refused(submitPull(client(), status({ remote: 'student/same' }), { title: 'x' }), 'nothing to hand in: student/same\'s branch \'main\' has no commit that teacher/lab1 has not', 'Commit and Push your work first.');
  gh.repos.delete('student/same');
  gh.fork(BASE, FORK);
  gh.commitFiles(FORK, { 'a.vhd': '-- mine\n' });
  // (made in another window between the look and the submission)
  const raced = await submitPull(client(), status(), { title: 'Mine', allow: () => gh.handle('POST', `/repos/${BASE}/pulls`, { authorization: `Bearer ${gh.token}` }, JSON.stringify({ title: 'Other', head: 'student:main', base: 'main' })) });
  assert.deepEqual([raced.done, raced.pull.title, gh.pulls(BASE).length], ['open', 'Other', 1]);
  await refused(submitPull(client(), status({ branch: 'gone', upstream: 'origin/gone' }), { title: 'x' }), 'GitHub refused the pull request (Validation Failed)');
  gh.fork(BASE, 'student/hidden', { seen: false });
  await refused(pullState(client(), status({ remote: 'student/hidden' })), 'student/hidden is a fork, and the repository it was forked from cannot be seen');
});

test('the title and the message checked; a project with no repository, no origin or no branch', async () => {
  await refused(submitPull(client(), status(), { title: '  ' }), 'a pull request needs a title');
  await refused(submitPull(client(), status(), { title: 'a\nb' }), 'a pull request\'s title is one line of at most 256 characters');
  await refused(submitPull(client(), status(), { title: 'x'.repeat(257) }), 'a pull request\'s title is one line of at most 256 characters');
  await refused(submitPull(client(), status(), { title: 'x', body: 'y'.repeat(10_001) }), 'the pull request\'s message is too long (at most 10000 characters)');
  await refused(pullState(client(), { project: 'p', repository: false }), 'the project \'p\' is not in a git repository');
  await refused(pullState(client(), status({ remote: null })), 'the repository has no remote (origin)');
  await refused(pullState(client(), status({ branch: null })), 'the project is on no branch (a detached HEAD)');
  assert.deepEqual(gh.requests, []);
});

test('the checks: a fork\'s commit with those of its pull request, run in the teacher\'s repository; no pull request, its own only', async () => {
  const ref = gh.head(FORK), at = { owner: 'student', repo: 'lab1', branch: 'main', ref };
  gh.setChecks(BASE, ref, [{ name: 'grade', status: 'completed', conclusion: 'failure', annotations: [{ level: 'failure', title: 'counts', message: 'Wrong Answer' }] }]);
  const none = await pullChecks(client(), at);
  assert.deepEqual([none.state, none.pull], ['none', undefined]);
  await submitPull(client(), status(), { title: 'Lab 1' });
  const c = await pullChecks(client(), at);
  assert.deepEqual([c.state, c.conclusion, c.pull.number, c.pull.base], ['completed', 'failure', 1, BASE]);
  const lines = checksLines(c);
  assert.deepEqual(lines[0], { level: 'info', text: 'Pull request #1 to teacher/lab1: https://github.com/teacher/lab1/pull/1' });
  assert.ok(lines.some(l => l.level === 'error' && /Wrong Answer/.test(l.text)));
  // (none yet: the first run of a new contributor waits for the teacher)
  gh.setChecks(BASE, ref, []);
  assert.deepEqual(checksLines(await pullChecks(client(), at)).slice(1), [{ level: 'info', text: `No check on GitHub for commit ${ref.slice(0, 7)}: the repository has no workflow, or it has not started yet (the teacher approves the first run of a new contributor, on GitHub).` }]);
});

test('the checks: a pull request that cannot be read is a warning, the commit\'s own kept; a skipped run beside its own is not said', async () => {
  gh.fork(BASE, 'student/hidden', { seen: false });
  const ref = gh.head('student/hidden');
  gh.setChecks('student/hidden', ref, [{ name: 'grade', status: 'completed', conclusion: 'success' }, { name: 'grade', status: 'completed', conclusion: 'skipped' }, { name: 'other', status: 'completed', conclusion: 'skipped' }]);
  const c = await pullChecks(client(), { owner: 'student', repo: 'hidden', branch: 'main', ref });
  assert.equal(c.conclusion, 'success');
  const lines = checksLines(c);
  assert.deepEqual(lines[0], { level: 'warning', text: 'the checks of its pull request could not be read: student/hidden is a fork, and the repository it was forked from cannot be seen' });
  assert.deepEqual([lines.filter(l => /^grade/.test(l.text)).length, lines.filter(l => /^other/.test(l.text)).length], [1, 1]);
});
