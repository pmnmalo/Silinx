// A check test's patterns (core/labs-check.js: a file's contains, the warnings, the simulation's messages, a drawing's
// warnings) and a test bench's end message (core/grade-sim.js) that backtrack without end (#9856): the page tries them in a
// Worker (core/pattern-worker.js firstInWorker, here on Node's threads) through core/grade.js's `first`: Time Limit
// Exceeded, the next test graded; the same verdicts as in place on patterns that end; a plain text not asked.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { gradeTests } from '../core/grade.js';
import { firstInWorker } from '../core/pattern-worker.js';
import { PageWorker } from './page-worker.mjs';

const WORKER = globalThis.Worker;
after(() => { globalThis.Worker = WORKER; });

const NO_END = '/^(a+)+$/', LINE = 'aaaaa!';
const project = { name: 'm', version: 2, top: 'm', files: [{ path: 'm.v', lang: 'verilog', role: 'design' }, { path: 'tb.v', lang: 'verilog', role: 'sim' }], simTop: 'tb' };
const ports = [{ name: 'a', dir: 'in', width: 1 }, { name: 'y', dir: 'out', width: 1 }];
const tb = line => `module tb;\nreg a = 0; wire y;\nm u(.a(a), .y(y));\ninitial begin #10 $display("${line}"); $finish; end\nendmodule\n`;
const MISSPELT = 'Input <b> is never used';
const grade = async (tests, { line = LINE, first } = {}) => {
  const files = { 'silinx.json': JSON.stringify(project), 'm.v': `// ${line}\nmodule m(input a, output y);\nassign y = a;\nendmodule\n`, 'tb.v': tb(line) };
  const r = await gradeTests({ silinxExercise: 1, id: 'm', title: 'M', top: 'm', ports, tests: tests.map((t, k) => ({ id: `t${k}`, visible: true, points: 1, limits: { seconds: 2 }, ...t })) },
    { name: 's', project, files: new Map(Object.entries(files)) }, { first });
  assert.deepEqual([r.design.verdict, r.design.messages, r.design.warnings], [null, [], []]);
  return r.tests.map(t => [t.verdict, ...t.messages]);
};
const check = (...checks) => ({ kind: 'check', checks });
const bench = done => ({ kind: 'testbench', top: 'tb', done, files: [{ path: 'bench.v', text: tb(LINE) }] });
const file = (...contains) => ({ check: 'file', path: 'm.v', contains });
const LATE = ['TLE', 'the test took more than 2 s'];

test('#9856 a pattern whose time is over, in each place: Time Limit Exceeded, the next test graded', async () => {
  const asked = [];
  const first = async (re, texts, ms) => { asked.push([String(re), texts.length, ms > 0 && ms <= 2000]); return String(re) === NO_END ? null : texts.findIndex(t => re.test(t)); };
  assert.deepEqual(await grade([check(file(NO_END)), check({ check: 'simulate', messages: [NO_END] }), bench(NO_END), check(file('/a!/'))], { first }), [LATE, LATE, LATE, ['AC']]);
  assert.deepEqual(asked, [[NO_END, 1, true], [NO_END, asked[1][1], true], [NO_END, asked[2][1], true], ['/a!/', 1, true]]);
});

test('#9856 patterns that end: the same verdicts and reasons tried in a Worker as in place; a plain text not asked', async () => {
  globalThis.Worker = PageWorker;
  const tests = [check(file('/a!\\n/', 'MODULE M')), check(file('/b!/', 'nothing')), check({ check: 'simulate', messages: ['/^a+!$/'] }), check({ check: 'simulate', messages: ['/^b/'] }),
    check({ check: 'syntax' }), check({ check: 'syntax', warnings: [`/${MISSPELT}/`] }), bench('/^a+!$/'), bench('/^b/'), bench('aaa!')];
  const here = await grade(tests);
  assert.deepEqual(here, [['AC'], ['WA', 'm.v has nothing like \'/b!/\'', 'm.v has nothing like \'nothing\''], ['AC'], ['WA', 'the simulation printed nothing like \'/^b/\''],
    ['AC'], ['WA', `no warning of Check Syntax like '/${MISSPELT}/'`], ['AC'], ['WA', 'the test bench did not reach its end (\'/^b/\') in 1000000 ns'], ['AC']]);
  assert.deepEqual(await grade(tests, { first: firstInWorker }), here);
  const asked = [];
  await grade([check(file('module m')), bench('aaa!')], { first: async re => { asked.push(re); return 0; } });
  assert.deepEqual(asked, []);
  assert.deepEqual([await firstInWorker(/b/, ['a', 'ab', 'b'], 30000), await firstInWorker(/c/, ['a', 'b'], 30000)], [1, -1]);
});

test('#9856 a pattern without end in a Worker: stopped at the test\'s time, the thread that asked free meanwhile', { timeout: 60000 }, async () => {
  globalThis.Worker = PageWorker;
  let ticks = 0;
  const beat = setInterval(() => ticks++, 20);
  try { assert.deepEqual(await grade([check(file('/ (a+)+$/')), check(file('/a!/'))], { line: `${'a'.repeat(40)}!`, first: firstInWorker }), [LATE, ['AC']]); } finally { clearInterval(beat); }
  assert.ok(ticks > 5, `${ticks} ticks`);
});
