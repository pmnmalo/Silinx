// external-reports.yml (#9616): what somebody outside opens is labelled external and assigned to the owner. Its
// condition is evaluated on events as GitHub sends them, its script run with a gh that records its calls.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { jobsOf, stepsOf, jobPermissions } from './workflows-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const YML = fs.readFileSync(path.join(ROOT, '.github/workflows/external-reports.yml'), 'utf8');
const CODE = YML.replace(/^\s*#.*\n/gm, '');
const JOB = jobsOf(CODE).assign;
const OWNER = 'the-owner';

/** GitHub's expression, evaluated: == and != ignore case, a missing property is null, x.*.y the list of the y's. */
function evaluate(expr, github) {
  const get = p => p.split('.').slice(1).reduce((o, k) => (k === '*' ? o ?? [] : Array.isArray(o) ? o.map(x => x[k]) : o?.[k] ?? null), github);
  const low = v => (typeof v === 'string' ? v.toLowerCase() : v);
  const js = expr.replace(/'[^']*'|github(?:\.(?:\w+|\*))+|contains|==|!=/g, t =>
    t[0] === "'" ? `low(${JSON.stringify(t.slice(1, -1))})` : t.startsWith('github') ? `low(get(${JSON.stringify(t)}))` : { contains: 'contains', '==': '===', '!=': '!==' }[t]);
  return new Function('get', 'low', 'contains', `return ${js}`)(get, low, (list, x) => list.some(v => low(v) === x));
}
const IF = /\n {4}if: >-\n((?: {6}.*\n)+)/.exec('\n' + JOB)[1].replace(/\s+/g, ' ').trim();
const runs = (event_name, event) => evaluate(IF, { event_name, event, repository_owner: OWNER });

const owner = { login: OWNER, type: 'User' }, outside = { login: 'somebody', type: 'User' };
const bots = [{ login: 'github-actions[bot]', type: 'Bot' }, { login: 'dependabot[bot]', type: 'Bot' }];

test('external-reports: an issue or a pull request of somebody outside, a contributor too; not the owner\'s nor a bot\'s', () => {
  for (const [name, key] of [['issues', 'issue'], ['pull_request_target', 'pull_request']]) {
    const by = (user, more) => runs(name, { [key]: { number: 7, user, assignees: [], ...more } });
    for (const author_association of ['NONE', 'FIRST_TIME_CONTRIBUTOR', 'CONTRIBUTOR', 'COLLABORATOR'])
      assert.equal(by(outside, { author_association }), true, `${name} ${author_association}`);
    assert.equal(by(owner), false, `${name}: the owner`);
    assert.equal(by({ login: 'The-Owner', type: 'User' }), false, `${name}: the owner, in another case`);
    for (const b of bots) assert.equal(by(b), false, `${name}: ${b.login}`);
  }
});

test('external-reports: a comment of somebody outside, only while the owner is not assigned', () => {
  const by = (user, assignees = [], author = owner) => runs('issue_comment', { comment: { user }, issue: { number: 7, user: author, assignees } });
  assert.equal(by(outside), true, 'on the owner\'s issue (a session\'s)');
  assert.equal(by(outside, [], bots[0]), true, 'on a workflow\'s issue');
  assert.equal(by(outside, [{ login: 'another' }]), true, 'assigned to another');
  assert.equal(by(outside, [{ login: 'another' }, { login: OWNER }]), false, 'assigned already');
  // the comment's author counts, not the issue's
  assert.equal(by(owner, [], outside), false, 'the owner\'s reply');
  for (const b of bots) assert.equal(by(b, [], outside), false, b.login);
});

test('external-reports: its events, and by hand', () => {
  const on = /\non:\n((?: {2}.*\n)+)/.exec(CODE)[1];
  assert.deepEqual([...on.matchAll(/^ {2}(\w+):\n(?: {4}types: (.*)\n)?/gm)].map(m => [m[1], m[2]]),
    [['issues', '[opened, reopened]'], ['pull_request_target', '[opened, reopened]'], ['issue_comment', '[created]'], ['workflow_dispatch', undefined]]);
  assert.equal(runs('workflow_dispatch', {}), true);
});

test('external-reports: the least permissions, no action, no checkout, no text of the event but its number', () => {
  assert.deepEqual(Object.keys(jobsOf(CODE)), ['assign']);
  assert.deepEqual(jobPermissions(CODE, JOB), { issues: 'write', 'pull-requests': 'write' });
  assert.doesNotMatch(CODE, /\buses:|git (clone|fetch|checkout)|secrets\.|gh pr checkout/);
  const steps = stepsOf(JOB);
  assert.equal(steps.length, 1);
  assert.doesNotMatch(steps[0].slice(0, steps[0].indexOf('\n        env:')), /\$\{\{/, 'no expression in the script');
  // every expression of the workflow (the condition is not one: it has no ${{ }})
  assert.deepEqual([...CODE.matchAll(/^ *(\w+): \$\{\{ (.*?) \}\}$/gm)].map(m => [m[1], m[2]]),
    [['GH_TOKEN', 'github.token'], ['NUMBER', 'inputs.number || github.event.issue.number || github.event.pull_request.number']]);
  assert.equal(CODE.match(/\$\{\{/g).length, 2);
  // the condition reads who wrote it, never what
  assert.doesNotMatch(IF, /title|body|head|ref/);
});

/** The step's script run as GitHub does (bash -e), gh a stand-in: { status, calls, out }; assigned: whom GitHub answers. */
function script(env, assigned = OWNER) {
  const text = /- run: \|\n((?: {10}.*\n)+)/.exec(JOB)[1].replace(/^ {10}/gm, '');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'external-reports-'));
  try {
    const log = path.join(dir, 'log');
    fs.writeFileSync(log, '');
    fs.writeFileSync(path.join(dir, 'gh'), '#!/bin/bash\necho "$*" >> "$GH_LOG"\ncase "$*" in *--jq*) echo "$ASSIGNED";; esac\n', { mode: 0o755 });
    const r = spawnSync('bash', ['-e', '-c', text], { cwd: dir, encoding: 'utf8',
      env: { PATH: `${dir}${path.delimiter}${process.env.PATH}`, GH_LOG: log, ASSIGNED: assigned, GITHUB_REPOSITORY: `${OWNER}/repo`, GITHUB_REPOSITORY_OWNER: OWNER, ...env } });
    return { status: r.status, out: r.stdout + r.stderr, calls: fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean) };
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const POSIX = { skip: process.platform === 'win32' && 'the script runs on Linux' };
const ASSIGN = `api repos/${OWNER}/repo/issues/12/assignees -f assignees[]=${OWNER} --jq .assignees[].login`;
const LABEL = `api repos/${OWNER}/repo/issues/12/labels -f labels[]=external --silent`;

test('external-reports: the script assigns, then labels; by hand it unassigns first', POSIX, () => {
  for (const GITHUB_EVENT_NAME of ['issues', 'pull_request_target', 'issue_comment'])
    assert.deepEqual(script({ GITHUB_EVENT_NAME, NUMBER: '12' }), { status: 0, out: '', calls: [ASSIGN, LABEL] });
  assert.deepEqual(script({ GITHUB_EVENT_NAME: 'workflow_dispatch', NUMBER: '12' }), { status: 0, out: '',
    calls: [`api -X DELETE repos/${OWNER}/repo/issues/12/assignees -f assignees[]=${OWNER} --silent`, ASSIGN, LABEL] });
});

test('external-reports: an assignment GitHub ignored fails the run; what is not a number calls nothing', POSIX, () => {
  const ignored = script({ GITHUB_EVENT_NAME: 'issues', NUMBER: '12' }, 'another');
  assert.deepEqual([ignored.status, ignored.out], [1, 'Not assigned.\n']);
  for (const NUMBER of ['', '0', 'abc', '12/../3', '12 3', '-1', '$(id)', '12\n3'])
    assert.deepEqual(script({ GITHUB_EVENT_NAME: 'workflow_dispatch', NUMBER }), { status: 1, out: "Not an issue's number.\n", calls: [] }, JSON.stringify(NUMBER));
});
