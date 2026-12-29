// A run test's expected levels filled from the teacher's own program (#7894, core/grade-program.js programExpected), as
// Expected from the Reference fills a vectors test: the pins' levels, left out or written wrong, those of the program at
// their times, 'z' too; the texts as written, those it does not send said; the test then Accepted; nothing filled where
// the test, the program or its run has a problem; in a grading process of its own (server/grade.js expectedOf). Then what
// the Classroom's workflow keeps between the pushes: the folders the grading downloads to, no other, none for a module.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { programExpected } from '../core/grade-program.js';
import { gradeTests, summarize } from '../core/grade.js';
import { GRADE_BOARDS } from '../core/grade-program-format.js';
import { boardKind, mcuBoard } from '../core/bench-doc.js';
import { keptFolders, workflowYaml } from '../core/classroom-template.js';
import { CONSOLE_PT_PATTERNS } from '../web/js/i18n-console.js';
import { expectedOf } from '../server/grade.js';
import { avrGccDir } from '../server/avr-gcc.js';
import { msp430GccDir } from '../server/msp430-gcc.js';
import { mipsGccDir } from '../server/mips-gcc.js';
import { xc16OpenDir } from '../server/xc16-open.js';
import { clangArmDir, clangArmPin } from '../server/clang-arm.js';

const exercise = (tests, extra = {}) => ({ silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board: 'arduino-uno' }, tests, ...extra });
const run = (more = {}) => ({ id: 'run', visible: true, points: 10, kind: 'run', ms: 20, ...more });
const project = { name: 'lamp', version: 2, profile: 'embedded', board: 'arduino-uno', files: [] };
const bench = JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'lamp', parts: [{ id: 'UNO', type: 'arduino-uno', x: 0, y: 0, label: 'uno' }], wires: [] });
const submission = (asm) => ({ name: 's', project, files: new Map(Object.entries({ 'silinx.json': JSON.stringify(project), 'bench/bench.circ.json': bench, 'uno/lamp.asm': asm })) });
// (D13 as D2 is, D12 at 0; the rest of the pins inputs)
const FOLLOW = 'ldi r16, 0x30\nout 0x04, r16\nloop:\nin r17, 0x09\nldi r18, 0\nsbrc r17, 2\nldi r18, 0x20\nout 0x05, r18\nrjmp loop\n';
const LINES = { controls: [{ control: 'D2', value: 1 }, { control: 'D2', value: 0, at_ms: 10 }],
  expect: [{ pin: 'D13', at_ms: 15 }, { pin: 'd13', value: 0, at_ms: 5 }, { pin: 'D12', value: 1, at_ns: 5e6 }, { pin: 'D7', value: 1 }] };
const FILLED = [{ pin: 'D13', at_ms: 15, value: 0 }, { pin: 'd13', value: 1, at_ms: 5 }, { pin: 'D12', value: 0, at_ns: 5e6 }, { pin: 'D7', value: 'z' }];

test('#7894 a run test\'s levels filled from a program: left out, written wrong, floating; the test then Accepted, the exercise given unchanged', async () => {
  const t = run(LINES), before = JSON.stringify(t);
  const r = await programExpected(exercise([t]), t, submission(FOLLOW), { seconds: 60 });
  assert.deepEqual(r, { expect: FILLED, pins: 4, unmet: [], problems: [] });
  assert.equal(JSON.stringify(t), before);
  const ex = exercise([{ ...t, expect: r.expect }]);
  const g = summarize(ex, 's', await gradeTests(ex, submission(FOLLOW), {}));
  assert.deepEqual([g.verdict, g.design.warnings, g.tests[0].messages], ['AC', [], []]);
});

test('#7894 the texts stay as written; one the program does not send is said', async () => {
  const t = run({ expect: [{ text: 'ON', at_ms: 5 }, { pin: 'D12', value: 1 }, { text: '/^O/' }] });
  assert.deepEqual(await programExpected(exercise([t]), t, submission(FOLLOW), { seconds: 60 }), { problems: [], pins: 1,
    expect: [{ text: 'ON', at_ms: 5 }, { pin: 'D12', value: 0 }, { text: '/^O/' }],
    unmet: ['at 5 ms: the serial port has not sent "ON" (it has sent nothing)', 'at 20 ms: the serial port has not sent anything like /^O/ (it has sent nothing)'] });
});

test('#7894 nothing filled: a test of another kind, no expectation, a pin and a time that are none, a program not assembled, one of another board', async () => {
  const problems = async (t, sub = submission(FOLLOW), extra = {}) => {
    const r = await programExpected(exercise([t], extra), t, sub, { seconds: 60 });
    assert.deepEqual([r.expect, r.pins, r.unmet], [null, 0, []]);
    return r.problems;
  };
  assert.deepEqual(await problems({ id: 'c', kind: 'check', checks: [] }), ['Expected from the Reference fills a run test of a program']);
  assert.deepEqual(await problems(run({ expect: [] })), ['"expect": what the run must show, a list of { "pin", "value", "at_ms" } or { "text", "at_ms" }']);
  assert.deepEqual(await problems(run()), ['"expect": what the run must show, a list of { "pin", "value", "at_ms" } or { "text", "at_ms" }']);
  assert.deepEqual(await problems(run({ expect: [{ pin: 'D99' }, { pin: 'D13', at_ms: 21 }] })), ['expect 1: "pin": no pin \'D99\' of the Arduino Uno', 'expect 2: its time: from 0 to the run\'s time']);
  assert.match((await problems(run(LINES), submission('ldj r16, 1\n'))).join('\n'), /ldj/);
  assert.deepEqual(await problems(run({ expect: [{ pin: 'GP15' }] }), submission(FOLLOW), { program: { board: 'pico2' } }), ['the submission\'s device is uno, on the Arduino Uno: this exercise is for the Raspberry Pi Pico 2']);
});

test('#7894 filled in a grading process of its own, as the MCP does: the same', async () => {
  const t = run(LINES), ex = exercise([t], { allow: { languages: ['asm'] } });
  assert.deepEqual(await expectedOf(ex, t, submission(FOLLOW)), { expect: FILLED, pins: 4, unmet: [], problems: [] });
});

test('#7894 the Classroom\'s workflow keeps what a program\'s grading downloads, by its release and board; a module\'s keeps nothing', () => {
  // (each compiler's own folder, by the server's module that gets it)
  const dirs = { avr: avrGccDir(), msp430: msp430GccDir(), pic32: mipsGccDir(), pic24: xc16OpenDir(), dspic33: xc16OpenDir(), stm32: clangArmDir(clangArmPin()), ra4m1: clangArmDir(clangArmPin()), rp2040: clangArmDir(clangArmPin()),
    esp32c3: path.join('clang-riscv', 'its version') };   // (#9232)
  const folderOf = d => path.basename(path.dirname(d));
  for (const board of GRADE_BOARDS) {
    const { arch, langs } = mcuBoard(board), kind = boardKind(mcuBoard(board)), kept = keptFolders({ program: { board } });
    const c = kind !== 'pic16' && (!langs || langs.includes('c'));   // (a PIC16's compiler is Silinx's own, nothing downloaded, #10325)
    assert.deepEqual(kept, [...(c ? [folderOf(dirs[kind])] : []), ...(/^rp2/.test(arch) ? ['rp2040'] : [])], board);
    const y = workflowYaml('a.exercise.json', { version: '1.2.3', ex: { program: { board } } });
    assert.equal(y.includes('actions/cache@'), kept.length > 0, board);
    if (kept.length) assert.ok(y.includes(`          path: |\n${kept.map(k => `            ~/.silinx/${k}\n`).join('')}          key: silinx-\${{ env.SILINX_VERSION }}-${board}\n      - name: Run the visible tests\n`), y);
    for (const [, ref] of y.matchAll(/uses: (\S+)/g)) assert.match(ref, /@[0-9a-f]{40}$/, ref);
    assert.doesNotMatch(y, /secrets\.|GITHUB_TOKEN|write/);
  }
  assert.deepEqual(keptFolders({ program: { board: 'pico' }, allow: { languages: ['micropython'] } }), ['rp2040']);
  // (an ESP32-C3's C by clang for the RISC-V; its MicroPython, and the other ESP32s', nothing)
  assert.deepEqual(keptFolders({ program: { board: 'esp32-c3-devkitm' }, allow: { languages: ['c'] } }), ['clang-riscv']);
  for (const board of ['esp32-c3-devkitm', 'esp32-devkitc', 'esp32-s3-devkitc']) assert.deepEqual(keptFolders({ program: { board }, allow: { languages: ['micropython'] } }), [], board);
  assert.deepEqual(keptFolders({ program: { board: 'arduino-uno' }, allow: { languages: ['asm'] } }), []);
  assert.equal(workflowYaml('a.exercise.json', { version: '1.2.3', ex: { top: 'a', ports: [] } }), workflowYaml('a.exercise.json', { version: '1.2.3' }));
  assert.ok(!workflowYaml('a.exercise.json').includes('actions/cache'));
});

test('#7894 the filling\'s console lines in Portuguese', () => {
  const pt = (s) => { const [re, to] = CONSOLE_PT_PATTERNS.find(([r]) => r.test(s)); return s.replace(re, to); };
  assert.equal(pt('uno.exercise.json: test run, the expected levels of its 2 pin check(s) from the project\'s program.'), 'uno.exercise.json: teste run, os níveis esperados das suas 2 verificação(ões) de pinos tirados do programa do projeto.');
  const said = 'test run: the project\'s program: at 5 ms: the serial port has not sent ';
  assert.equal(pt(`${said}"ON" (it has sent nothing)`), 'teste run: o programa do projeto: aos 5 ms: a porta série não enviou "ON" (não enviou nada)');
  assert.equal(pt(`${said}anything like /^O/ (it has sent "at\\n")`), 'teste run: o programa do projeto: aos 5 ms: a porta série não enviou nada como /^O/ (enviou "at\\n")');
});
