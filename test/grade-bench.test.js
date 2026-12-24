// Automatic grading of a bench of several devices (#7894, phase 3; core/grade-bench.js, core/grade-bench-format.js): the
// uart-avr example (an Arduino Uno's program sends a text to a Basys2's UART, which echoes it back) as an exercise and as
// its submission, right and wrong, in a grading process of its own (server/grade.js); its wiring the exercise's or the
// submission's; what is refused; the student's copy; a run test filled from the teacher's bench; the format's problems.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exerciseProblems, newBenchExercise, visibleCopy } from '../core/grade-format.js';
import { projectBench } from '../core/grade-bench-format.js';
import { entryLines, readEntries } from '../core/grade-program-format.js';
import { CONSOLE_PT_PATTERNS } from '../web/js/i18n-console.js';
import { gradeTests, summarize } from '../core/grade.js';
import { benchExpected } from '../core/grade-bench.js';
import { firstInWorker } from '../core/pattern-worker.js';
import { hostSystemRun } from '../core/bench-host.js';
import { askBenchTest } from '../core/grade-bench-ask.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { starterHasHdl, starterProject, starterText, templateFiles } from '../core/grade-package.js';
import { keptFolders } from '../core/classroom-template.js';
import { starterFiles } from '../core/processor-board.js';
import { readSubmission, gradeSubmission, expectedOf } from '../server/grade.js';
import { PageWorker } from './page-worker.mjs';

const WORKER = globalThis.Worker;
after(() => { globalThis.Worker = WORKER; });

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = async (example) => { const s = await readSubmission(path.join(ROOT, 'examples', example)); assert.equal(s.error, undefined); return s; };
const UART = await load('uart-avr'), BENCH = 'bench/bench.circ.json', circuit = () => JSON.parse(UART.files.get(BENCH));
const run = (id, more) => ({ id, visible: true, points: 10, kind: 'run', ms: 40, ...more });
const exercise = (tests, more = {}, bench = {}) => ({ silinxExercise: 1, id: 'uart', title: 'UART', bench: { circuit: circuit(), ...bench }, tests, ...more });
// the submission: the example's with some files changed (null: without it)
const but = (changes, from = UART) => { const files = new Map(from.files); for (const [p, t] of Object.entries(changes)) if (t === null) files.delete(p); else files.set(p, t); return { ...from, files }; };
const withBench = f => { const c = circuit(); f(c); return but({ [BENCH]: JSON.stringify(c) }); };
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];
const graded = async (ex, sub = UART, more) => { assert.deepEqual(exerciseProblems(ex, 'x'), []); return said(await gradeSubmission(ex, sub, more)); };
// the last byte the Uno has received (the LF, 0x0a) on its D8..D13, and the FPGA's LEDs: the byte it received
const ECHO = [{ node: 'uno', pin: 'D9', value: 1 }, { node: 'uno', pin: 'D11', value: 1 }, { node: 'uno', pin: 'D13', value: 0 }, { node: 'fpga', pin: 'LED1', value: 1 }, { node: 'fpga', pin: 'led3', value: 1 }, { node: 'fpga', pin: 'JA2', value: 1, at_ms: 39.5 }];

test('#7894 a bench of an FPGA and an Arduino graded whole: right, wrong (the time, the device and its pin), a pin no port is on; no warning', { timeout: 180000 }, async () => {
  const ex = exercise([run('right', { expect: ECHO }), run('wrong', { expect: [{ node: 'uno', pin: 'D9', value: 1 }, { node: 'fpga', pin: 'LED1', value: 0, at_ms: 38 }] }), run('open', { expect: [{ node: 'fpga', pin: 'JB1', value: 'z' }] })]);
  assert.deepEqual(await graded(ex), ['WA', [], [], [['AC'], ['WA', 'at 38 ms: fpga.LED1 is 1, expected 0'], ['AC']]]);
});

test('#9996 a bench with a Pico on CircuitPython: right, wrong, its program on MicroPython refused; its starter\'s program code.py', { timeout: 300000 }, async () => {
  const pico = await load('uart-fpga-pico'), text = pico.files.get(BENCH), given = { circuit: JSON.parse(text) };
  const ex = exercise([run('hello', { ms: 480, expect: [{ terminal: 'pico.repl', text: 'echo: Hello from the Pico!' }, { node: 'pico', pin: 'GP25', value: 1 }] }), run('wrong', { ms: 300, expect: [{ node: 'pico', pin: 'GP25', value: 1 }] })], {}, given);
  assert.deepEqual(await graded(ex, pico), ['WA', [], [], [['AC'], ['WA', 'at 300 ms: pico.GP25 is z, expected 1']]]);
  const c = JSON.parse(text);
  Object.assign(c.parts.find(p => p.label === 'pico'), { runtime: undefined, firmware: 'pico/main.py' });
  assert.deepEqual((await graded(ex, but({ [BENCH]: JSON.stringify(c), 'pico/main.py': 'print("a")\n' }, pico))).slice(0, 3), ['IE', ['the submission\'s program is MicroPython\'s: this exercise grades CircuitPython'], []]);
  const files = starterProject(ex), node = JSON.parse(files.get('bench.circ.json')).parts.find(p => p.label === 'pico');
  assert.deepEqual([node.runtime, node.firmware, files.has('pico/code.py'), files.has('pico/main.py')], ['circuitpython', 'pico/code.py', true, false]);
});

test('#7894 a bench whose wiring is the submission\'s: graded as it is wired, a wrong cable a wrong answer; the exercise\'s wiring else, the submission\'s not looked at', { timeout: 180000 }, async () => {
  const tests = [run('echo', { expect: ECHO })], cut = withBench((c) => { c.cables = []; });
  assert.deepEqual(await graded(exercise(tests, {}, { wiring: 'graded' })), ['AC', [], [], [['AC']]]);
  assert.deepEqual(await graded(exercise(tests), cut), ['AC', [], [], [['AC']]]);
  const [verdict, messages, , [[first, said1]]] = await graded(exercise(tests, {}, { wiring: 'graded' }), cut);
  assert.deepEqual([verdict, messages, first], ['WA', [], 'WA']);
  assert.match(said1, /^at 40 ms: uno\.D9 is [0z], expected 1$/);
});

test('#7894 what a submission\'s bench must be: a bench, the exercise\'s devices on their boards and no other; a device\'s program or design that does not compile', { timeout: 180000 }, async () => {
  const ex = exercise([run('echo', { expect: ECHO })]), one = async s => (await graded(ex, s)).slice(0, 3);
  assert.deepEqual(await one(but({ [BENCH]: null })), ['IE', ['the submission has no bench'], []]);
  assert.deepEqual(await one(withBench((c) => { c.parts = c.parts.filter(p => p.label !== 'fpga'); c.cables = []; })), ['IE', ['the submission\'s bench has no device fpga (Digilent Basys2)'], []]);
  assert.deepEqual(await one(withBench((c) => { c.parts.push({ ...c.parts[0], id: 'M2', label: 'extra', interfaces: [] }); })), ['IE', ['the submission\'s bench has a device the exercise has not: extra (Arduino Uno)'], []]);
  assert.deepEqual(await one(withBench((c) => { c.parts[0].type = 'arduino-nano'; })), ['IE', ['the submission\'s device uno is on the Arduino Nano: this exercise\'s is on the Arduino Uno'], []]);
  // both devices' errors, not the first one's alone
  const [verdict, messages] = await one(but({ 'uno/hello.asm': '  nosuch r1\n', 'fpga/uart.vhd': UART.files.get('fpga/uart.vhd').replace(/\bbegin\b/i, 'begin nosuch <= \'1\';') }));
  assert.equal(verdict, 'CE');
  assert.ok(messages.some(m => /hello\.asm/.test(m)) && messages.some(m => /uart\.vhd/.test(m) && /nosuch/.test(m)), messages.join('\n'));
  assert.deepEqual((await graded(exercise([run('echo', { expect: ECHO })], { allow: { languages: ['vhdl', 'c'] } })))[0], 'IE');
});

test('#7894 a bench\'s device in its own VHDL standard, not the project\'s: an out port read is right in VHDL-2008, a Compile Error in VHDL-93 (#9742)', { timeout: 180000 }, async () => {
  const ex = exercise([run('echo', { expect: ECHO })]), path = 'fpga/uart_tx.vhd', text = UART.files.get(path).replace("when sending = '1' else", "when busy = '1' else");
  const line = text.split('\n').findIndex(l => l.includes("when busy = '1' else")) + 1;
  const sub = (project, device) => { const c = circuit(); c.parts.find(p => p.label === 'fpga').vhdlStandard = device; return { ...but({ [path]: text, [BENCH]: JSON.stringify(c) }), project: { ...UART.project, vhdlStandard: project } }; };
  assert.ok(line > 0);
  assert.deepEqual((await graded(ex, sub('93', '2008'))).slice(0, 3), ['AC', [], []]);
  assert.deepEqual((await graded(ex, sub('2008', '93'))).slice(0, 3), ['CE', [`"${path}" Line ${line}: Object <busy> of mode OUT can not be read.`], []]);
});

test('#7894 a design with no port on a pin a cable or a control uses: an Interface Error, the submission\'s, not the exercise\'s; a button pressed that has one', { timeout: 180000 }, async () => {
  const press = run('press', { ms: 5, controls: [{ node: 'fpga', control: 'btn0', value: 1, at_ms: 1 }], expect: [{ node: 'fpga', pin: 'LED7', value: 0 }] });
  const ucf = UART.files.get('fpga/uart.ucf'), without = re => but({ 'fpga/uart.ucf': ucf.split('\n').filter(l => !re.test(l)).join('\n') });
  const tx = 'fpga: its uart\'s tx on JA2 (A3): no port of its module is there (its constraints file)';
  assert.deepEqual((await graded(exercise([run('echo', { expect: ECHO })]), without(/"?A3"?/)))[3], [['IE', 'the bench cannot run: fpga: no port \'JA2\'', tx]]);
  assert.deepEqual((await graded(exercise([press])))[0], 'AC');
  const [[verdict, message]] = (await graded(exercise([press]), without(/"?G12"?/)))[3];
  assert.equal(verdict, 'IE');
  assert.match(message, /^the test cannot run on the bench: controls\[0\]: no switch or button 'btn0' of fpga's board linked to its module/);
});

// the example with a terminal in the Uno's place, on the FPGA's UART
const PC = { id: 'T1', type: 'terminal', x: 0, y: 0, label: 'pc' };
const terminalBench = (c) => { c.parts = [PC, ...c.parts.filter(p => p.label === 'fpga')]; c.cables = [{ id: 'serial', a: 'pc.serial', b: 'fpga.uart' }]; };

test('#7894 a bench\'s terminal: the text sent to it, the text it receives', { timeout: 180000 }, async () => {
  const sub = withBench(terminalBench), c = JSON.parse(sub.files.get(BENCH));
  const ex = exercise([run('echo', { type: [{ terminal: 'pc', text: 'ok', at_ms: 1 }], expect: [{ terminal: 'pc', text: 'ok' }] }),
    run('wrong', { type: [{ terminal: 'pc', text: 'ok', at_ms: 1 }], expect: [{ terminal: 'pc', text: 'no', at_ms: 20 }] })], {}, { circuit: c });
  assert.deepEqual(await graded(ex, sub), ['WA', [], [], [['AC'], ['WA', 'at 20 ms: the terminal pc has not received "no" (it has received "ok")']]]);
});

test('#7894 a pattern of a bench\'s terminal whose time is over: Time Limit Exceeded, the next test graded; Expected from the Reference fills nothing and says so (#9764)', { timeout: 180000 }, async () => {
  const sub = withBench(terminalBench), c = JSON.parse(sub.files.get(BENCH)), type = [{ terminal: 'pc', text: 'ok', at_ms: 1 }], NO_END = '/^(o+)+$/', asked = [];
  const slow = run('slow', { type, limits: { seconds: 30 }, expect: [{ terminal: 'pc', text: NO_END }] });
  const ex = exercise([slow, run('met', { type, expect: [{ terminal: 'pc', text: '/^OK/i' }] }), run('not', { type, expect: [{ terminal: 'pc', text: '/no/' }] }), run('plain', { type, expect: [{ terminal: 'pc', text: 'ok' }] })], {}, { circuit: c });
  assert.deepEqual(exerciseProblems(ex, 'x'), []);
  const matches = async (re, text, ms) => { asked.push([String(re), text, ms > 0]); return re.source === '^(o+)+$' ? null : re.test(text); };
  const r = summarize(ex, 's', await gradeTests(ex, sub, { yosys: yosysNode, matches })), LATE = 'the test took more than 30 s';
  assert.deepEqual(said(r), ['TLE', [], [], [['TLE', LATE], ['AC'], ['WA', 'at 40 ms: the terminal pc has not received anything like /no/ (it has received "ok")'], ['AC']]]);
  assert.deepEqual(asked, [[NO_END, 'ok', true], ['/^OK/i', 'ok', true], ['/no/', 'ok', true]]);
  assert.deepEqual(await benchExpected(ex, slow, sub, { yosys: yosysNode, seconds: 30, matches: async () => null }), { expect: null, pins: 0, unmet: [], problems: [LATE] });
});

test('#7894 a bench\'s check tests, their patterns tried in the page\'s Worker: one met, one not, one whose time is over a Time Limit Exceeded; the bench\'s run test after it graded (#9856)', { timeout: 180000 }, async () => {
  globalThis.Worker = PageWorker;
  const path = 'fpga/uart.vhd', sub = but({ [path]: `-- ${'a'.repeat(40)}!\n${UART.files.get(path)}` }), asked = [];
  const check = (id, contains, more) => ({ id, visible: true, points: 10, kind: 'check', checks: [{ check: 'file', path, contains: [contains] }], ...more });
  const ex = exercise([check('met', '/a!\\n/'), check('not', '/b!\\n/'), check('slow', '/ (a+)+$/', { limits: { seconds: 2 } }), run('echo', { expect: ECHO })]);
  assert.deepEqual(exerciseProblems(ex, 'x'), []);
  const first = (re, texts, ms) => { asked.push([String(re), texts.length]); return firstInWorker(re, texts, ms); };
  const r = summarize(ex, 's', await gradeTests(ex, sub, { yosys: yosysNode, first }));
  assert.deepEqual(said(r), ['WA', [], [], [['AC'], ['WA', `${path} has nothing like '/b!\\n/'`], ['TLE', 'the test took more than 2 s'], ['AC']]]);
  assert.deepEqual(asked, [['/a!\\n/', 1], ['/b!\\n/', 1], ['/ (a+)+$/', 1]]);
});

test('#7894 a bench\'s run tests in the page: asked by message of the bench\'s worker, which may make the compiled engine\'s code; the same results as here, a run that fails a Grading Error', { timeout: 180000 }, async () => {
  globalThis.Worker = PageWorker;
  const asked = [];
  // (the host on a port, as in the bench's worker)
  const worker = () => { const { port1, port2 } = new MessageChannel(); hostSystemRun(port2); const w = { postMessage: m => port1.postMessage(m), terminate: () => port1.close() }; port1.onmessage = e => w.onmessage(e); return w; };
  const runs = (request) => { asked.push([request.test.id, request.graded, !!request.fill]); return askBenchTest(worker(), request); };
  const sub = withBench((c) => { c.parts.push(PC); c.cables = [{ id: 'serial', a: 'pc.serial', b: 'fpga.uart' }]; }), c = JSON.parse(sub.files.get(BENCH)), type = [{ terminal: 'pc', text: 'ok', at_ms: 1 }];
  const ex = exercise([run('right', { type, expect: [{ terminal: 'pc', text: '/^OK/i' }, { node: 'fpga', pin: 'LED0', value: 1 }] }), run('wrong', { type, expect: [{ terminal: 'pc', text: 'no', at_ms: 20 }] })], {}, { circuit: c });
  assert.deepEqual(exerciseProblems(ex, 'x'), []);
  const here = summarize(ex, 's', await gradeTests(ex, sub, { yosys: yosysNode }));
  assert.deepEqual(said(here), ['WA', [], [], [['AC'], ['WA', 'at 20 ms: the terminal pc has not received "no" (it has received "ok")']]]);
  assert.deepEqual(summarize(ex, 's', await gradeTests(ex, sub, { yosys: yosysNode, runs })), here);
  const blank = { ...ex.tests[0], expect: [{ node: 'fpga', pin: 'LED0', value: 0 }, { terminal: 'pc', text: 'no' }] };
  const filled = await benchExpected(ex, blank, sub, { yosys: yosysNode, seconds: 30, runs });
  assert.deepEqual(filled, { expect: [{ node: 'fpga', pin: 'LED0', value: 1 }, { terminal: 'pc', text: 'no' }], pins: 1, unmet: ['at 40 ms: the terminal pc has not received "no" (it has received "ok")'], problems: [] });
  assert.deepEqual(await benchExpected(ex, blank, sub, { yosys: yosysNode, seconds: 30 }), filled);
  assert.deepEqual(asked, [['right', false, false], ['wrong', false, false], ['right', false, true]]);
  const failed = await gradeTests(ex, sub, { yosys: yosysNode, runs: async () => { throw new Error('the worker stopped'); } });
  assert.deepEqual(failed.tests.map(t => [t.verdict, ...t.messages]), [['GE', 'the bench could not be run: the worker stopped'], ['GE', 'the bench could not be run: the worker stopped']]);
});

test('#7894 the page\'s side of a bench\'s run test: a worker that gives no answer ended after the test\'s time, Time Limit Exceeded; its error a failure; ended with each answer', async () => {
  const worker = (answer) => ({ ended: 0, terminate() { this.ended++; }, postMessage(m) { this.asked = m; queueMicrotask(() => answer?.(this)); } });
  const mute = worker(), broken = worker(w => w.onerror({ message: 'no engine' })), refused = worker(w => w.onmessage({ data: { type: 'error', id: 1, message: 'why' } }));
  const good = worker(w => w.onmessage({ data: { type: 'graded', id: 1, result: { wrong: null, warnings: [] } } }));
  assert.deepEqual(await askBenchTest(mute, { seconds: 0.05 }, { grace: 20, bases: { wasm: 'w/' } }), { refused: { verdict: 'TLE', messages: ['the test took more than 0.05 s'] } });
  assert.deepEqual(mute.asked, { type: 'grade', id: 1, request: { seconds: 0.05 }, wasm: 'w/' });
  await assert.rejects(askBenchTest(broken, { seconds: 1 }), { message: 'no engine' });
  await assert.rejects(askBenchTest(refused, { seconds: 1 }), { message: 'why' });
  assert.deepEqual(await askBenchTest(good, { seconds: 1 }), { wrong: null, warnings: [] });
  assert.deepEqual([mute, broken, refused, good].map(w => w.ended), [1, 1, 1, 1]);
});

test('#7894 a bench\'s run test filled from the teacher\'s own bench: the levels of its pins, the texts it does not receive said', { timeout: 180000 }, async () => {
  const t = run('r', { expect: ECHO.map(e => ({ ...e, value: e.value ? 0 : 1 })) });
  const r = await expectedOf(exercise([t]), t, UART);
  assert.deepEqual(r, { expect: ECHO, pins: 6, unmet: [], problems: [] });
  assert.deepEqual((await expectedOf(exercise([t]), t, but({ [BENCH]: null }))).problems, ['the submission has no bench']);
});

test('#7894 the student\'s copy of a bench\'s exercise: the teacher\'s wiring when it is given, none of it when it is graded', () => {
  const tests = [run('seen', { expect: ECHO }), run('hidden', { visible: false, expect: ECHO })], given = exercise(tests), own = exercise(tests, {}, { wiring: 'graded' });
  assert.deepEqual(visibleCopy(given).bench, given.bench);
  const copy = visibleCopy(own);
  assert.deepEqual(copy.tests.map(t => t.id), ['seen']);
  assert.deepEqual([copy.bench.wiring, copy.bench.circuit.wires, copy.bench.circuit.cables, copy.bench.circuit.parts.map(p => [p.label, p.interfaces])], ['graded', [], [], [['uno', undefined], ['fpga', undefined]]]);
  assert.doesNotMatch(JSON.stringify(copy), /JA2"?,"rx/);
  assert.deepEqual(exerciseProblems(copy, 'x'), []);
});

test('#7894 a new exercise of a project\'s bench: its devices and wiring; none for a bench of fewer than two', () => {
  const b = projectBench(UART.files), ex = newBenchExercise('Uart Avr', b);
  assert.deepEqual([ex.id, b.devices.map(n => n.id), ex.bench.circuit.cables, ex.tests.map(t => t.kind)], ['uart_avr', ['uno', 'fpga'], circuit().cables, ['run']]);
  assert.deepEqual(exerciseProblems(ex, 'x'), ['x: test 1: "expect": what the run must show, a list of { "node", "pin", "value", "at_ms" } or { "terminal", "text", "at_ms" }']);
  assert.equal(projectBench(new Map()), null);
  assert.equal(projectBench(withBench((c) => { c.parts.pop(); c.cables = []; }).files), null);
});

test('#7894 the format of a bench\'s exercise: its problems said', () => {
  const of = (t, more, bench) => exerciseProblems(exercise([run('r', { expect: ECHO, ...t })], more, bench), 'x');
  assert.deepEqual(of({}), []);
  assert.deepEqual(of({ controls: [{ node: 'nobody', control: 'btn0', on: true }] }), ['x: test 1: controls 1: "node": no device \'nobody\' on the bench (uno, fpga, bench)']);
  assert.deepEqual(of({ controls: [{ node: 'fpga', control: 'btn9', on: true }] }), ['x: test 1: controls 1: "control": no button or switch \'btn9\' on the Digilent Basys2']);
  assert.deepEqual(of({ expect: [{ node: 'fpga', pin: 'LED9', value: 1 }] }), ['x: test 1: expect 1: "pin": no pin \'LED9\' of the Digilent Basys2']);
  assert.deepEqual(of({ expect: [{ terminal: 'pc', text: 'a' }] }), ['x: test 1: expect 1: "terminal": no terminal \'pc\' on the bench (uno.usb)']);
  assert.deepEqual(of({}, { top: 'uart' }), ['x: "top": an exercise of a bench ("bench") has none']);
  assert.deepEqual(of({}, { bench: {} }), ['x: "bench": { "circuit" }, a bench as its file bench.circ.json has it']);
  assert.deepEqual(of({}, {}, { wiring: 'mine' }), ['x: "bench.wiring": "given" (the exercise\'s) or "graded" (the submission\'s)']);
  assert.deepEqual(of({}, { allow: { languages: ['vhdl', 'micropython'] } }).length, 1);
});

test('#7894 a bench\'s lists as the lines of the Exercise document: with their device or terminal, and back', () => {
  const lists = { controls: [{ node: 'fpga', control: 'btn0', value: 1, at_ms: 200 }, { node: 'lab', control: 'R1', value: 2.5 }], type: [{ terminal: 'pc', text: 'a\n', at_ms: 1 }], expect: [{ node: 'uno', pin: 'D13', value: 'z', at_ms: 3 }, { terminal: 'uno.usb', text: 'ON' }] };
  assert.equal(entryLines(lists.expect), '3 uno.D13 z\n- uno.usb "ON"');
  for (const [name, list] of Object.entries(lists)) assert.deepEqual(readEntries(name, entryLines(list), { bench: true }), { entries: list, problems: [] });
  assert.deepEqual(readEntries('expect', '3 D13 1', { bench: true }).problems, ['expect line 1: \'3 D13 1\' is not <ms> <device>.<pin> <0, 1 or z>, nor <ms> <terminal> "<text>"']);
});

test('#7894 the console\'s lines of a bench\'s exercise in Portuguese', () => {
  const pt = (line) => { const [re, to] = CONSOLE_PT_PATTERNS.find(([r]) => r.test(line)) ?? []; return re && line.replace(re, to); };
  assert.equal(pt('bench.exercise.json: a new exercise of the project\'s bench (uno (arduino-uno), fpga (basys2)), a first visible test to fill in.'),
    'bench.exercise.json: um novo exercício da bancada do projeto (uno (arduino-uno), fpga (basys2)), um primeiro teste visível por preencher.');
  assert.equal(pt('bench.exercise.json: the bench of the project, uno (arduino-uno), fpga (basys2).'), 'bench.exercise.json: a bancada do projeto, uno (arduino-uno), fpga (basys2).');
  assert.equal(pt('bench.exercise.json: test run, the expected levels of its 2 pin check(s) from the project\'s bench.'), 'bench.exercise.json: teste run, os níveis esperados das suas 2 verificação(ões) de pinos tirados da bancada do projeto.');
  assert.equal(pt('test run: the project\'s bench: at 20 ms: the terminal pc has not received "ON" (it has received nothing)'), 'teste run: a bancada do projeto: aos 20 ms: o terminal pc não recebeu "ON" (não recebeu nada)');
  for (const line of ['no bench taken: the project has no bench of several devices.', 'the project has no bench of several devices', 'zybo: a function of its program in the PL is not graded', 'dev: a device on no board is not graded (an exercise of its top module, with its "ports", needs no board)']) assert.ok(pt(line), line);
});

test('#7894 a bench\'s starter project: its devices\' empty programs and tops, in VHDL and in Verilog, its wiring the exercise\'s or none; graded with no error, never Accepted', { timeout: 180000 }, async () => {
  const tests = [run('r', { ms: 5, expect: [{ node: 'fpga', pin: 'LED1', value: 1 }] })], allow = { languages: ['vhdl', 'verilog', 'asm'] };
  const lack = ['tx on JA2 (A3)', 'rx on JA3 (J3)'].map(w => `fpga: its uart's ${w}: no port of its module is there (its constraints file)`);
  for (const [lang, ext] of [['vhdl', 'vhd'], ['verilog', 'v']]) {
    for (const wiring of ['given', 'graded']) {
      const ex = exercise(tests, { allow }, { wiring }), files = starterProject(ex, { lang });
      assert.deepEqual([...files.keys()], ['silinx.json', 'bench.circ.json', 'uno/uno.asm', `fpga/uart.${ext}`, 'fpga/uart.ucf']);
      const project = JSON.parse(files.get('silinx.json')), bench = JSON.parse(files.get('bench.circ.json'));
      assert.deepEqual([project.files, project.preferredLanguage], [[{ path: `fpga/uart.${ext}`, lang, role: 'design' }], lang]);
      assert.deepEqual([bench.cables.length, bench.parts.map(p => p.firmware ?? p.lang)], [wiring === 'given' ? 1 : 0, ['uno/build/uno.hex', lang]]);
      const r = await graded(ex, { name: 's', project, files });
      assert.deepEqual(r, wiring === 'given' ? ['IE', [], lack, [['IE', 'the bench cannot run: fpga: no port \'JA2\'', ...lack]]] : ['WA', [], [], [['WA', 'at 5 ms: fpga.LED1 is z, expected 1']]]);
    }
  }
  // (an HDL the exercise does not allow: the one it does)
  assert.ok(starterProject(exercise(tests, { allow: { languages: ['verilog', 'asm'] } }), { lang: 'vhdl' }).has('fpga/uart.v'));
});

test('#7894 a bench\'s Classroom template: its files, its README\'s devices and whose the wiring is, its boards\' compilers kept between the pushes', () => {
  const tests = [run('seen', { expect: ECHO }), run('hidden', { visible: false, expect: ECHO })];
  const of = (wiring, allow) => { const ex = exercise(tests, allow ? { allow } : {}, { wiring }); return { ex, files: templateFiles(ex, ex, { starter: starterProject(ex), beside: () => '' }) }; };
  const { ex, files } = of('graded', null);
  assert.deepEqual([starterText(ex, 'vhdl'), starterHasHdl(ex), keptFolders(ex)], ['for the bench of uno, fpga', true, ['avr-gcc']]);
  assert.deepEqual([...files.keys()], ['silinx.json', 'bench.circ.json', 'uno/uno.ino', 'fpga/uart.vhd', 'fpga/uart.ucf', 'uart.exercise.json', 'README.md', '.gitignore', '.github/workflows/silinx-grade.yml']);
  const copy = JSON.parse(files.get('uart.exercise.json'));
  assert.deepEqual([copy.tests.map(t => t.id), copy.bench.circuit.cables, exerciseProblems(copy, 'x')], [['seen'], [], []]);
  assert.match(files.get('README.md'), /The bench has the devices `uno` \(Arduino Uno\), `fpga` \(Digilent Basys2\), each with its folder in the project\. Their wiring is yours to make, and is graded\./);
  assert.match(files.get('README.md'), /A bancada tem os dispositivos .*As ligações entre eles são suas e são avaliadas\./);
  assert.match(files.get('.github/workflows/silinx-grade.yml'), /~\/\.silinx\/avr-gcc\n {10}key: silinx-\$\{\{ env\.SILINX_VERSION \}\}-arduino-uno\n/);
  const given = of('given', { languages: ['vhdl', 'asm'] });
  assert.match(given.files.get('README.md'), /each with its folder in the project, already wired\./);
  assert.deepEqual(keptFolders(given.ex), []);
  assert.doesNotMatch(given.files.get('.github/workflows/silinx-grade.yml'), /actions\/cache/);
});

test('#9232 #7894 a bench with an ESP32-C3 in C: its starter built with no warning, never Accepted; a program of its own right; clang for the RISC-V kept between the pushes', { timeout: 180000 }, async () => {
  const c = circuit();
  c.parts = [{ id: 'M1', type: 'esp32-c3-devkitm', x: 0, y: 0, label: 'c3', firmware: 'c3/build/c3.hex', lang: 'c' }, { ...c.parts[1], interfaces: [] }];
  c.cables = [];
  const at = (at_ms, value) => ({ node: 'c3', pin: 'GPIO2', value, at_ms });
  const ex = exercise([run('r', { ms: 800, expect: [at(250, 1), at(750, 0)] })], { allow: { languages: ['vhdl', 'c'] } }, { circuit: c }), files = starterProject(ex);
  assert.deepEqual([...files.keys()], ['silinx.json', 'bench.circ.json', 'c3/main.c', 'fpga/uart.vhd', 'fpga/uart.ucf']);
  assert.deepEqual(keptFolders(ex), ['clang-riscv']);
  const sub = { name: 's', project: JSON.parse(files.get('silinx.json')), files };
  assert.deepEqual(await graded(ex, sub), ['WA', [], [], [['WA', 'at 250 ms: c3.GPIO2 is z, expected 1']]]);
  const blink = starterFiles('esp32-c3-devkitm', 'c3', null, 'c').files.find(f => /main\.c$/.test(f.path));
  assert.deepEqual(await graded(ex, but({ 'c3/main.c': blink.text }, sub)), ['AC', [], [], [['AC']]]);
});

test('#10308 a bench of two FPGAs, each with its own top, one\'s own module against the Library\'s: each graded on its own code; no warning', { timeout: 180000 }, async () => {
  // (fa: its own `level`, low; fb: the Library's, high, and its clock another input's name)
  const level = (on) => `module level(output q);\n  assign q = 1'b${on};\nendmodule\n`;
  const top = (clk) => `module top(input ${clk}, output led);\n  wire q;\n  reg r = 0;\n  level u (.q(q));\n  always @(posedge ${clk}) r <= q;\n  assign led = r;\nendmodule\n`;
  const ucf = (clk) => `NET "${clk}" LOC = "B8";\nNET "led" LOC = "M5";\n`;
  const c = { ...circuit(), cables: [], wires: [], parts: ['fa', 'fb'].map((label, i) => ({ id: `N${i + 1}`, type: 'fpga-basys2', x: i * 500, y: 0, label, module: 'top', constraints: `${label}/constraints/top.ucf` })) };
  const files = new Map([[BENCH, JSON.stringify(c)], ['fa/top.v', top('clk')], ['fb/top.v', top('mclk')], ['fa/level.v', level(0)], ['lib/level.v', level(1)],
    ['fa/constraints/top.ucf', ucf('clk')], ['fb/constraints/top.ucf', ucf('mclk')]]);
  const sub = { ...UART, name: 'two', files, project: { ...UART.project, name: 'two', files: [...files.keys()].filter(f => f.endsWith('.v')).map(p => ({ path: p, lang: 'verilog', role: 'design' })) } };
  const ex = { ...exercise([run('own', { ms: 1, expect: [{ node: 'fa', pin: 'LED0', value: 0 }, { node: 'fb', pin: 'LED0', value: 1 }] })]), bench: { circuit: c } };
  assert.deepEqual(await graded(ex, sub), ['AC', [], [], [['AC']]]);
});
