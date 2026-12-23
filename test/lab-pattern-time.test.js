// A guided lab's regular expressions that backtrack without end (#9874, core/labs.js checkStep): the patterns of one check
// have 5 seconds together, tried by `io.firstIn`, the page's in a Worker (core/pattern-worker.js, here on Node's threads),
// the MCP server's in a thread (server/pattern-thread.js): past them the step is not done, its reason the lab's to correct
// (as the lab writes the pattern, in English and in Portuguese), the step's other checks made; patterns that end give the same results as in place.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { checkLines, checkStep } from '../core/labs.js';
import { firstInWorker } from '../core/pattern-worker.js';
import { firstInThread } from '../server/pattern-thread.js';
import { halfAdder } from './circuit-helpers.mjs';
import { PageWorker } from './page-worker.mjs';

const WORKER = globalThis.Worker;
after(() => { globalThis.Worker = WORKER; });

const NO_END = '/ (a+)+$/';
const late = p => `the pattern '${p}' took more than 5 s: it is the lab's to correct, not the project's`;
const src = line => `// ${line}\nmodule m(input a, output y);\nassign y = a;\nendmodule\n`;
const tb = 'module tb;\nreg a = 0; wire y;\nm u(.a(a), .y(y));\ninitial begin #10 $display("aaaaa!"); $finish; end\nendmodule\n';
const FSM = JSON.stringify({ name: 'f', states: [], transitions: [] });
const io = (firstIn, line = 'aaaaa!') => {
  const design = { path: 'm.v', lang: 'verilog', role: 'design', text: src(line) }, bench = { path: 'tb.v', lang: 'verilog', role: 'sim', text: tb };
  const texts = { 'm.v': design.text, 'tb.v': tb, 'f.fsm.json': FSM };
  return { project: async () => ({ name: 'm', version: 2, top: 'm', simTop: 'tb', files: [design, bench] }), files: async () => Object.keys(texts), read: async p => texts[p],
    sources: async sim => (sim ? [design, bench] : [design]), ...(firstIn && { firstIn }) };
};
const run = async (checks, ...a) => (await checkStep({ checks }, io(...a))).results.map(r => [r.check, r.ok, ...r.reasons]);
const file = (...contains) => ({ check: 'file', path: 'm.v', contains });

test('#9874 a pattern whose time is over: the step not done, its reason the lab\'s, the other checks made', async () => {
  const firstIn = async (re, texts) => (String(re) === NO_END ? null : texts.findIndex(t => re.test(t)));
  const r = await checkStep({ checks: [file(NO_END), { check: 'simulate', messages: [NO_END] }, file('/a!/')] }, io(firstIn));
  assert.deepEqual(r, { ok: false, results: [{ check: 'file', ok: false, reasons: [late(NO_END)] }, { check: 'simulate', ok: false, reasons: [late(NO_END)] }, { check: 'file', ok: true, reasons: [] }] });
});

test('#9874 the patterns of one check have 5 seconds together, those of the next check 5 again', async () => {
  const given = [];
  const firstIn = async (re, texts, ms) => { given.push(ms); await new Promise(f => setTimeout(f, 60)); return 0; };
  assert.deepEqual(await run([file('/a/', '/b/', '/c/'), file('/d/')], firstIn), [['file', true], ['file', true]]);
  assert.equal(given.length, 4);
  assert.deepEqual([given[0], given[3]], [5000, 5000]);
  assert.ok(given[1] <= 4950 && given[2] <= given[1] - 50, String(given));
});

test('#9874 patterns that end: the same results in a Worker, in a thread and in place; a plain text not asked', async () => {
  globalThis.Worker = PageWorker;
  const checks = [file('/a!\\n/', 'MODULE M'), file('/b!/', 'nothing'), { check: 'simulate', messages: ['/^a+!$/'] }, { check: 'simulate', messages: ['/^b/'] }, { check: 'syntax', warnings: ['/never/'] }];
  const here = await run(checks);
  assert.deepEqual(here, [['file', true], ['file', false, 'm.v has nothing like \'/b!/\'', 'm.v has nothing like \'nothing\''], ['simulate', true],
    ['simulate', false, 'the simulation printed nothing like \'/^b/\''], ['syntax', false, 'no warning of Check Syntax like \'/never/\'']]);
  assert.deepEqual(await run(checks, firstInWorker), here);
  assert.deepEqual(await run(checks, firstInThread), here);
  assert.deepEqual(await run([file('module m')], () => assert.fail('a plain text asked')), [['file', true]]);
  assert.deepEqual([await firstInThread(/b/, ['a', 'ab', 'b'], 30000), await firstInThread(/c/, ['a', 'b'], 30000)], [1, -1]);
});

for (const [name, firstIn] of [['a Worker', firstInWorker], ['a thread', firstInThread]]) {
  test(`#9874 a pattern without end in ${name}: stopped after 5 s, the thread that asked free meanwhile`, { timeout: 60000 }, async () => {
    globalThis.Worker = PageWorker;
    let ticks = 0;
    const beat = setInterval(() => ticks++, 20), from = performance.now();
    try { assert.deepEqual(await run([file(NO_END)], firstIn, `${'a'.repeat(40)}!`), [['file', false, late(NO_END)]]); } finally { clearInterval(beat); }
    assert.ok(performance.now() - from >= 4990);
    assert.ok(ticks > 20, `${ticks} ticks`);
  });
}

test('#9874 a pattern whose time is over in the expected warnings of Check Syntax and of a drawing', async () => {
  const firstIn = async re => (String(re) === NO_END ? null : 0);
  const two = { path: 'm.v', lang: 'verilog', role: 'design', text: 'module m(input a, input b, output y);\nassign y = a;\nendmodule\n' };
  const m = halfAdder(), open = JSON.stringify({ ...m, wires: m.wires.filter(w => w.id !== 'wb2') });
  const its = { ...io(firstIn), files: async () => ['m.v', 'h.circ.json'], read: async p => (p === 'm.v' ? two.text : open), sources: async () => [two] };
  const reasons = async (...warnings) => (await checkStep({ checks: [{ check: 'syntax', warnings }, { check: 'drawing', path: 'h.circ.json', warnings }] }, its)).results.map(r => r.reasons);
  assert.deepEqual(await reasons(NO_END), [[late(NO_END)], [late(NO_END)]]);
  assert.deepEqual(await reasons('/./'), [[], []]);
});

test('#9874 the reason quotes the pattern as the lab writes it, in English and in Portuguese; the other reasons as they are', async () => {
  const slash = '/a/b(c+)+$/', step = { id: 's', title: 'S', checks: [file(slash), file('nothing')] }, lab = { title: 'L', steps: [step] };
  const r = await checkStep(step, io(async () => null));
  const head = 'Lab "L", step 1 of 1: S', none = 'WARNING: m.v has nothing like \'nothing\'', end = 'Not done yet (2 problem(s)).';
  assert.deepEqual(checkLines(lab, step, r), [head, `WARNING: ${late(slash)}`, none, end]);
  assert.deepEqual(checkLines(lab, step, r, 'pt'), [head, `WARNING: o padrão '${slash}' demorou mais de 5 s: é o laboratório que tem de ser corrigido, não o projeto`, none, end]);
});
