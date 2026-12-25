// What a grading process killed at a test's time limit counts against (#10670; server/grade.js gradeSubmission): the test it was
// killed for and no other, whatever the order its last lines are read in. The process is a stand-in that says what the test
// gives it, so that nothing depends on the machine's speed; server/grade-run.js itself is test/grade-server.test.js'.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import cp from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { EventEmitter } from 'node:events';
import { counterExercise, COUNTER_V } from './grade-fixtures.mjs';

const spawn = cp.spawn;
let play = null, jobs = [];
cp.spawn = () => {
  const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: new EventEmitter() });
  const say = (...ms) => child.stdout.emit('data', ms.map(m => `${JSON.stringify(m)}\n`).join('')), end = code => child.emit('close', code);
  let script;
  child.stdin.end = text => { const job = JSON.parse(text); jobs.push(job.from); script = play(jobs.length, job); queueMicrotask(() => script.start(say, end)); };   // (before any timer: no limit passes first, however slow the machine)
  child.kill = () => { setImmediate(() => { script.killed?.(say); end(null); }); };
  return child;
};
syncBuiltinESMExports();
after(() => { cp.spawn = spawn; syncBuiltinESMExports(); });
const { gradeSubmission } = await import('../server/grade.js');

const DESIGN = { type: 'design', design: { verdict: null, messages: [], warnings: [] } }, start = k => ({ type: 'start', k });
const IDS = ['a', 'b', 'c'], given = (k, verdict, messages = []) => ({ type: 'test', k, result: { id: IDS[k], verdict, messages, points: verdict === 'AC' ? 1 : 0, max: 1 } });
const SHORT = { seconds: 0.03 }, LONG = { seconds: 30 };
// the counter's exercise with a vectors test for each of `limits` (`own`: the exercise's), graded by the processes `script(n, job)` plays
async function graded(limits, script, own = LONG) {
  const base = counterExercise(), vectors = base.tests.find(t => t.kind === 'vectors');
  play = script; jobs = [];
  const files = new Map([['src/counter4.v', COUNTER_V]]), project = { top: 'counter4', files: [{ path: 'src/counter4.v', lang: 'verilog', role: 'design' }] };
  const r = await gradeSubmission({ ...base, limits: own, tests: limits.map((l, k) => ({ ...vectors, id: IDS[k], limits: l })) }, { name: 's', project, files });
  return [r.design.verdict && [r.design.verdict, ...r.design.messages], r.tests.map(t => [t.id, t.verdict, ...t.messages]), jobs];
}
// (a process that runs the tests from its first one to the last, each Accepted)
const accepts = (from, n) => ({ start: (say, end) => { say(DESIGN, ...IDS.slice(from, n).flatMap((_, i) => [start(from + i), given(from + i, 'AC')])); end(0); } });

test('#10670 the stopped test\'s result and the next one\'s start read after the kill: the next one is not blamed, it runs in a new process', async () => {
  const LATE = 'the test took more than 0.03 s: by then 1 ms';
  assert.deepEqual(await graded([SHORT, LONG, LONG], (n, job) => (n === 1 ? { start: say => say(DESIGN, start(0)), killed: say => say(given(0, 'TLE', [LATE]), start(1)) } : accepts(job.from, 3))),
    [null, [['a', 'TLE', LATE], ['b', 'AC'], ['c', 'AC']], [0, 1]]);
  // (the last test's result as it is killed: nothing left to run)
  assert.deepEqual(await graded([SHORT], () => ({ start: say => say(DESIGN, start(0)), killed: say => say(given(0, 'AC')) })), [null, [['a', 'AC']], [0]]);
});

test('#10670 a process killed with nothing more to say: Time Limit Exceeded is the running test\'s, the next ones in a new process', async () => {
  assert.deepEqual(await graded([LONG, SHORT, LONG], (n, job) => (n === 1 ? { start: say => say(DESIGN, start(0), given(0, 'AC'), start(1)) } : accepts(job.from, 3))),
    [null, [['a', 'AC'], ['b', 'TLE', 'the test took more than 0.03 s'], ['c', 'AC']], [0, 2]]);
});

test('#10670 a process that ends badly between two tests: neither is blamed; during one, that one is', async () => {
  assert.deepEqual(await graded([LONG, LONG], (n, job) => (n === 1 ? { start: (say, end) => { say(DESIGN, start(0), given(0, 'AC')); end(1); } } : accepts(job.from, 2))),
    [null, [['a', 'AC'], ['b', 'AC']], [0, 1]]);
  assert.deepEqual(await graded([LONG, LONG], (n, job) => (n === 1 ? { start: (say, end) => { say(DESIGN, start(0)); end(1); } } : accepts(job.from, 2))),
    [null, [['a', 'RE', 'the grading stopped: exit 1'], ['b', 'AC']], [0, 1]]);
});

test('#10670 the submission made ready again in a new process is no test\'s time: a test of a short limit runs; one that never ends is a Grading Error, the tests left with it', async () => {
  const stopped = { start: say => say(DESIGN, start(0)) };
  // (ready again after twice the next test's limit)
  const slow = { start: (say, end) => { setTimeout(() => { say(DESIGN, start(1), given(1, 'AC')); end(0); }, 60); } };
  assert.deepEqual(await graded([SHORT, SHORT], n => (n === 1 ? stopped : slow)), [null, [['a', 'TLE', 'the test took more than 0.03 s'], ['b', 'AC']], [0, 1]]);
  const why = 'making the submission ready again took more than 0.06 s';
  assert.deepEqual(await graded([SHORT, SHORT, SHORT], n => (n === 1 ? stopped : { start: () => {} }), SHORT), [null, [['a', 'TLE', 'the test took more than 0.03 s'], ['b', 'GE', why], ['c', 'GE', why]], [0, 1]]);
});

test('#10670 making the submission ready the first time has the exercise\'s limit, not its first test\'s own shorter one; past it, the design is Time Limit Exceeded', async () => {
  const slow = { start: (say, end) => { setTimeout(() => { say(DESIGN, start(0), given(0, 'AC'), start(1), given(1, 'AC')); end(0); }, 60); } };
  assert.deepEqual(await graded([SHORT, LONG], () => slow), [null, [['a', 'AC'], ['b', 'AC']], [0]]);
  assert.deepEqual(await graded([SHORT, SHORT], () => ({ start: () => {} }), SHORT), [['TLE', 'compiling the design took more than 0.03 s'], [['a', 'TLE'], ['b', 'TLE']], [0]]);
  // (ready as it was killed: not the design's fault nor the first test's, run once more)
  assert.deepEqual(await graded([SHORT, SHORT], (n, job) => (n === 1 ? { start: () => {}, killed: say => say(DESIGN, start(0)) } : accepts(job.from, 2)), SHORT), [null, [['a', 'AC'], ['b', 'AC']], [0, 0]]);
});
