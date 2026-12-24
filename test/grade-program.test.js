// Automatic grading of a microcontroller's program (#7894): the exercise's format (core/grade-program-format.js: its
// board, its run tests' controls, texts and expectations, their lines in the Exercise document) and its problems; a
// submission found on its bench, built and run (core/grade-program.js), graded in a process of its own (server/grade.js):
// a right one and wrong ones, each verdict with its exact messages and warnings. The assembly programs are assembled by
// Silinx, the sketches built by its avr-gcc.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exerciseProblems, visibleCopy, limitsOf, newProgramExercise, kindsOf } from '../core/grade-format.js';
import { GRADE_BOARDS, entryLines, readEntries, projectProgram, runProblems, textPattern } from '../core/grade-program-format.js';
import { gradeTests, summarize } from '../core/grade.js';
import { gradeSubmission } from '../server/grade.js';
import { serverAvrGcc } from '../server/avr-gcc.js';
import { textReport } from '../core/grade-report.js';
import { readmeText } from '../core/classroom-template.js';
import { starterProject, templateFiles } from '../core/grade-package.js';

const exercise = (tests, extra = {}) => ({ silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: 'arduino-uno' }, tests, ...extra });
const run = (more = {}) => ({ id: 'run', visible: true, points: 10, kind: 'run', ms: 100, expect: [{ pin: 'D13', value: 1 }], ...more });
const board = (label, type = 'arduino-uno', more = {}) => ({ id: label.toUpperCase(), type, x: 0, y: 0, label, ...more });
const benchText = (...parts) => JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'lamp', parts, wires: [] });
const project = { name: 'lamp', version: 2, profile: 'embedded', board: 'arduino-uno', files: [] };
const submission = (files, bench = benchText(board('uno'))) => ({ name: 's', project, files: new Map(Object.entries({ 'silinx.json': JSON.stringify(project), ...(bench && { 'bench/bench.circ.json': bench }), ...files })) });
const SKETCH = body => `void setup() { pinMode(2, INPUT); pinMode(13, OUTPUT); Serial.begin(9600); }\nvoid loop() { ${body} }\n`;
const COPY = SKETCH('digitalWrite(13, digitalRead(2));');
const HIGH_ASM = 'ldi r16, 0x20\nout 0x04, r16\nout 0x05, r16\nloop:\nrjmp loop\n';
const here = async (ex, sub) => summarize(ex, 's', await gradeTests(ex, sub, { tools: { avrGcc: serverAvrGcc } }));
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];

test('#7894 a program\'s exercise: its problems, each said once with its place; a module\'s exercise as before', () => {
  assert.deepEqual(exerciseProblems(exercise([run()]), 'x'), []);
  assert.deepEqual(kindsOf(exercise([])), ['run', 'check']);
  const p = (ex) => exerciseProblems(ex, 'x');
  assert.deepEqual(p(exercise([run()], { program: { board: 'basys2', baud: 1 } })), [`x: "program.board": one of ${GRADE_BOARDS.join(', ')}`, 'x: "program.baud": a whole number from 300 to 2000000']);
  assert.deepEqual(p(exercise([run()], { program: null })), ['x: "program": { "board" }']);
  assert.deepEqual(p(exercise([run()], { top: 'a', reference: { files: [] } })), ['x: "top": a module\'s; an exercise of a program ("program") has none',
    'x: "reference": a module\'s; an exercise of a program ("program") has none', 'x: "reference": { "files": [{ "path", "text" }] }']);
  assert.deepEqual(p(exercise([run()], { allow: { languages: ['vhdl'], drawings: ['sch'], primitives: true } })), ['x: "allow.languages": a list of c, cpp, asm', 'x: "allow.drawings": a list of asm, fsm, tt, pn',
    'x: "allow.primitives": a module\'s; an exercise of a program ("program") has none']);
  assert.deepEqual(p(exercise([{ id: 'v', kind: 'vectors', vectors: '' }])), ['x: test 1: "kind": one of run, check']);
  assert.deepEqual(p(exercise([{ id: 'c', kind: 'check', checks: [{ check: 'syntax' }] }])), ['x: test 1: check 1: "check": one of project, file']);
  // a module's exercise has no run test
  assert.deepEqual(p({ silinxExercise: 1, id: 'm', title: 'M', top: 'm', ports: [{ name: 'a', dir: 'in', width: 1 }], tests: [run()] }), ['x: test 1: "kind": one of vectors, reference, testbench, synthesis, equivalence, check']);
});

test('#7894 a run test\'s problems: its time, its pins, its values, its texts, an unknown key', () => {
  const p = t => runProblems({ ...run(), ...t }, { board: 'arduino-uno' });
  assert.deepEqual(p({}), []);
  assert.deepEqual(p({ ms: 0 }), ['"ms": the run\'s time, more than 0 and at most 10000 ms']);
  assert.deepEqual(p({ ms: 10001 }), ['"ms": the run\'s time, more than 0 and at most 10000 ms']);
  assert.deepEqual(p({ warnings: 'no' }), ['"warnings": true or false']);
  assert.deepEqual(p({ expect: [] }), ['"expect": what the run must show, a list of { "pin", "value", "at_ms" } or { "text", "at_ms" }']);
  assert.deepEqual(p({ controls: [{ control: 'D99', value: 1 }, { control: 'D1', value: 1 }, { control: 'D2' }, { control: 'D2', value: 2 }, { control: 'd2', on: true, at_ns: 5 }] }),
    ['controls 1: "control": no pin \'D99\' of the Arduino Uno', 'controls 2: "control": D1 is its serial port\'s (type a text)', 'controls 3: "value": 0, 1 or "z" (or "on": true or false)', 'controls 4: "value": 0, 1 or "z"']);
  assert.deepEqual(p({ type: [{ text: '' }, { text: 'a', at_ms: 101 }, { text: 'a', at_ms: 1, at_ns: 1 }, { text: 'a', when: 3 }] }),
    ['type 1: "text": the text sent', 'type 2: its time: from 0 to the run\'s time', 'type 3: "at_ms" or "at_ns", not both', 'type 4: no "when" (text, at_ms, at_ns)']);
  assert.deepEqual(p({ expect: [{ value: 1 }, { pin: 'D13' }, { text: '/(/' }, { text: 'a', value: 1 }, 3] }),
    ['expect 1: a "pin" and its "value", or a "text"', 'expect 2: "value": 0, 1 or "z"', 'expect 3: "text": \'/(/\' is not a regular expression', 'expect 4: "text": the text received', 'expect 5: an object']);
});

test('#7894 the Exercise document\'s lines of a run test: written, read back the same, a wrong line said', () => {
  const expect = [{ pin: 'D13', value: 1, at_ms: 0.5 }, { text: 'a "b"\n', at_ms: 20 }, { pin: 'D3', value: 'z' }];
  assert.equal(entryLines(expect), '0.5 D13 1\n20 "a \\"b\\"\\n"\n- D3 z');
  assert.deepEqual(readEntries('expect', entryLines(expect)), { entries: expect, problems: [] });
  const controls = [{ control: 'D2', value: 0 }, { control: 'D2', value: 1, at_ms: 100 }];
  assert.deepEqual(readEntries('controls', `${entryLines(controls)}\n\n`), { entries: controls, problems: [] });
  assert.equal(entryLines([{ control: 'D2', on: true, at_ns: 2000000 }]), '2 D2 1');
  assert.deepEqual(readEntries('controls', '5 "a"\nD2 1').problems, ['controls line 1: \'5 "a"\' is not <ms> <pin> <0, 1 or z>', 'controls line 2: \'D2 1\' is not <ms> <pin> <0, 1 or z>']);
  assert.deepEqual(readEntries('type', '5 D2 1\n5 "a').problems, ['type line 1: \'5 D2 1\' is not <ms> "<text>"', 'type line 2: \'5 "a\' is not <ms> "<text>"']);
  assert.equal(textPattern('/^on$/i').test('ON'), true);
  assert.equal(textPattern('on').test('ON'), false);
});

test('#7894 a new exercise of a project\'s program; none of a board not graded; its limits, its student\'s copy, its README', () => {
  assert.deepEqual(projectProgram(submission({}).files), { node: 'uno', board: 'arduino-uno' });
  assert.equal(projectProgram(new Map([['src/a.v', '']])), null);
  assert.deepEqual(projectProgram(submission({}, benchText(board('p', 'picdem2plus'))).files), { error: 'an exercise builds the program it grades, and Silinx has no compiler for the PICDEM 2 Plus' });
  assert.equal(projectProgram(submission({}, benchText(board('p', 'pico'), board('uno'))).files).error, 'an exercise grades the program of one processor board, and the project\'s bench has p (Raspberry Pi Pico), uno (Arduino Uno)')
  assert.deepEqual(projectProgram(submission({}, benchText(board('p', 'pico'))).files), { node: 'p', board: 'pico' });
  const ex = newProgramExercise({ node: 'uno', board: 'arduino-uno' });
  assert.deepEqual(exerciseProblems(ex, 'x'), ['x: test 1: "expect": what the run must show, a list of { "pin", "value", "at_ms" } or { "text", "at_ms" }']);
  const full = exercise([run(), run({ id: 'hidden', visible: false })]);
  assert.deepEqual(visibleCopy(full).tests.map(t => t.id), ['run']);
  assert.deepEqual([limitsOf(full, full.tests[0]).seconds, limitsOf(full, full.tests[0]).memoryMb], [60, 1024]);
  assert.equal(limitsOf({ ...full, limits: { seconds: 5 } }, full.tests[0]).seconds, 5);
  assert.match(readmeText(full, 'lamp.exercise.json'), /The program is an Arduino Uno's, in the project\. Open/);
  assert.match(readmeText(full, 'lamp.exercise.json'), /O programa é o de um Arduino Uno, no projeto\. Abra/);
});

test('#7894 the starter project of a program\'s exercise: its board\'s, its sketch empty (a loop in assembly when that alone is allowed): built with no warning and graded, a Wrong Answer; the template\'s files', { timeout: 120000 }, async () => {
  for (const [ex, file] of [[exercise([run()]), 'uno/uno.ino'], [exercise([run()], { allow: { languages: ['asm'] } }), 'uno/uno.asm'], [exercise([run()], { program: { board: 'arduino-nano' } }), 'nano/nano.ino']]) {
    const files = starterProject(ex);
    assert.deepEqual([...files.keys()], ['silinx.json', 'bench.circ.json', file]);
    assert.doesNotMatch(files.get('bench.circ.json'), /blink/);
    const r = await here(ex, { project: JSON.parse(files.get('silinx.json')), files });
    assert.deepEqual(said(r), ['WA', [], [], [['WA', 'at 100 ms: D13 is z, expected 1']]]);
    assert.deepEqual([...templateFiles(ex, ex, { starter: files, beside: () => '' }).keys()], [...files.keys(), 'lamp.exercise.json', 'README.md', '.gitignore', '.github/workflows/silinx-grade.yml']);
  }
});

test('#7894 an assembly program: Accepted, no warning; its pin wrong, the first difference; two runs the same; a Compile Error', { timeout: 120000 }, async () => {
  const ex = exercise([run(), run({ id: 'low', expect: [{ pin: 'D13', value: 1, at_ms: 1 }, { pin: 'D13', value: 0, at_ms: 2 }, { pin: 'D12', value: 1, at_ms: 3 }] })]);
  const sub = submission({ 'uno/lamp.asm': HIGH_ASM });
  const r = await here(ex, sub);
  assert.deepEqual(said(r), ['WA', [], [], [['AC'], ['WA', 'at 2 ms: D13 is 1, expected 0']]]);
  assert.deepEqual(r.tests[1].detail, { time: 2, signal: 'D13', expected: '0', obtained: '1' });
  assert.deepEqual(await here(ex, sub), r);
  const bad = await here(ex, submission({ 'uno/lamp.asm': 'ldi r16, 0x20\nfly r1\n' }));
  assert.equal(bad.verdict, 'CE');
  assert.equal(bad.design.messages.length, 1);
  assert.match(bad.design.messages[0], /^uno\/lamp\.asm:2: /);
  assert.deepEqual(bad.tests.map(t => [t.verdict, t.points]), [['CE', 0], ['CE', 0]]);
});

test('#7894 what is not the exercise\'s: no bench, another board, two boards, a language and a drawing not allowed (Interface Error); a .hex alone (Compile Error); no compiler (Grading Error)', { timeout: 120000 }, async () => {
  const ex = exercise([run()]), design = async (sub, e = ex) => { const r = await here(e, sub); return [r.verdict, r.design.messages]; };
  assert.deepEqual(await design(submission({ 'uno/lamp.asm': HIGH_ASM }, null)), ['IE', ['the submission has no Arduino Uno on its bench']]);
  assert.deepEqual(await design(submission({ 'n/lamp.asm': HIGH_ASM }, benchText(board('n', 'arduino-nano')))), ['IE', ['the submission\'s device is n, on the Arduino Nano: this exercise is for the Arduino Uno']]);
  assert.deepEqual(await design(submission({ 'a/lamp.asm': HIGH_ASM }, benchText(board('a'), board('b')))), ['IE', ['the submission has 2 devices on the Arduino Uno (a, b): this exercise grades one']]);
  assert.deepEqual(await design(submission({ 'uno/lamp.asm': HIGH_ASM }), exercise([run()], { allow: { languages: ['cpp'] } })), ['IE', ['assembly is not allowed in this exercise']]);
  assert.deepEqual(await design(submission({ 'uno/lamp.asm': HIGH_ASM, 'uno/m.fsm.json': '{}' }), exercise([run()], { allow: { drawings: [] } })), ['IE', ['a drawing of kind \'fsm\' is not allowed in this exercise']]);
  // (its firmware is never run: what is graded is its sources)
  const hex = await design(submission({ 'uno/build/lamp.hex': ':00000001FF\n' }, benchText(board('uno', 'arduino-uno', { firmware: 'uno/build/lamp.hex' }))));
  assert.equal(hex[0], 'CE');
  assert.match(hex[1][0], /^uno: no sketch in its folder uno\//);
  const none = await gradeTests(ex, submission({ 'uno/a.ino': COPY }), { tools: { avrGcc: async () => { throw new Error('offline'); } } });
  assert.deepEqual([none.design.verdict, none.design.messages], ['GE', ['the program could not be built here: offline']]);
});

test('#7894 a sketch graded in a process of its own: a pin driven and read, its serial port asked and answered; wrong, its compiler\'s warning, no warning allowed, its error', { timeout: 300000 }, async () => {
  const answer = 'if (Serial.available()) { char c = Serial.read(); Serial.print("got "); Serial.println(c); } digitalWrite(13, digitalRead(2));';
  const ex = exercise([
    run({ id: 'pin', controls: [{ control: 'D2', value: 0 }, { control: 'D2', value: 1, at_ms: 40 }], expect: [{ pin: 'D13', value: 0, at_ms: 30 }, { pin: 'D13', value: 1, at_ms: 60 }] }),
    run({ id: 'serial', type: [{ text: 'x', at_ms: 10 }], expect: [{ text: '/^got x\\r\\n$/' }] })]);
  const ok = await gradeSubmission(ex, submission({ 'uno/lamp.ino': SKETCH(answer) }));
  assert.equal(textReport(ok, { teacher: true }), 's: 20 / 20 points (Accepted)\n  + pin: AC Accepted, 10 / 10\n  + serial: AC Accepted, 10 / 10\n');
  // wrong: the lamp inverted, nothing sent; its compiler's warning in the report and no points lost for it
  const wrong = await gradeSubmission(ex, submission({ 'uno/lamp.ino': `#warning check the lamp\n${SKETCH('digitalWrite(13, !digitalRead(2));')}` }));
  assert.deepEqual(wrong.tests.map(t => [t.verdict, ...t.messages]), [['WA', 'at 30 ms: D13 is 1, expected 0'], ['WA', 'at 100 ms: the serial port has not sent anything like /^got x\\r\\n$/ (it has sent nothing)']]);
  assert.deepEqual(wrong.design.warnings, ['uno/lamp.ino:1:2: #warning check the lamp [-Wcpp]']);
  // "warnings": false
  const strict = await gradeSubmission(exercise([run({ warnings: false, expect: [{ pin: 'D13', value: 1 }], controls: [{ control: 'D2', value: 0 }] })]), submission({ 'uno/lamp.ino': `#warning check the lamp\n${SKETCH('digitalWrite(13, !digitalRead(2));')}` }));
  assert.deepEqual(strict.tests[0].messages, ['this exercise allows no warning', ...strict.design.warnings]);
  assert.equal(strict.tests[0].verdict, 'CE');
  const bad = await gradeSubmission(ex, submission({ 'uno/lamp.ino': SKETCH('lamp();') }));
  assert.equal(bad.verdict, 'CE');
  assert.match(bad.design.messages[0], /^uno\/lamp\.ino:2:\d+: 'lamp' was not declared in this scope/);
});

test('#7894 a program that sends every likely answer: a plain text is met, a pattern anchored at both ends is not', { timeout: 200000 }, async () => {
  const ex = exercise([run({ id: 'plain', expect: [{ text: 'ON' }] }), run({ id: 'whole', expect: [{ text: '/^ON\\r\\n$/' }] })]);
  const sends = (...answers) => submission({ 'uno/lamp.ino': `void setup() { Serial.begin(9600); ${answers.map(a => `Serial.println("${a}");`).join(' ')} }\nvoid loop() { }\n` });
  assert.deepEqual(said(await gradeSubmission(ex, sends('ON'))), ['AC', [], [], [['AC'], ['AC']]]);
  const all = await gradeSubmission(ex, sends('OFF', 'ON', 'OFF'));
  assert.deepEqual([all.verdict, all.points, all.max, all.design.warnings], ['WA', 10, 20, []]);
  assert.deepEqual(all.tests.map(t => t.verdict), ['AC', 'WA']);
  assert.ok(all.tests[1].messages[0].startsWith('at 100 ms: the serial port has not sent anything like /^ON\\r\\n$/ (it has sent "OFF'), all.tests[1].messages[0]);
});

test('#7894 a sketch that includes a file outside its folder, by an absolute path or ../: a Compile Error at its line, nothing of that file in the report', { timeout: 200000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-grade-include-')), HIDDEN = 'the_teachers_hidden_answer';
  try {
    const outside = path.join(dir, 'secret.h');
    fs.writeFileSync(outside, `${HIDDEN} is not C++\n`);
    const up = path.relative(process.cwd(), outside).split(path.sep).join('/');
    // (one of the project's own, outside its device's folder; this machine's, by its path, from the root and from here)
    for (const file of ['../other/secret.h', outside.split(path.sep).join('/'), `../../../../../..${outside.split(path.sep).join('/')}`, up]) {
      const r = await gradeSubmission(exercise([run()]), submission({ 'uno/lamp.ino': `#include "${file}"\n${COPY}`, 'other/secret.h': `${HIDDEN} is not C++\n` }));
      assert.equal(r.verdict, 'CE', file);
      assert.equal(r.points, 0);
      assert.match(r.design.messages[0], /^uno\/lamp\.ino:1:\d+: .*No such file or directory$/, file);
      assert.doesNotMatch(JSON.stringify(r), new RegExp(HIDDEN), file);
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('#7894 a run past its test\'s time: Time Limit Exceeded', { timeout: 120000 }, async () => {
  const r = await gradeSubmission(exercise([run({ ms: 10000, limits: { seconds: 0.4 } })]), submission({ 'uno/lamp.asm': HIGH_ASM.replace('loop:', 'loop:\nsbi 0x03, 5') }));
  assert.equal(r.verdict, 'TLE', JSON.stringify(r));
  assert.match([...r.design.messages, ...r.tests[0].messages][0], /took more than 0\.4 s(: by then [\d.]+ ms of its 10000 ms had been simulated .*)?$/);
});
