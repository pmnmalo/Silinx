// Automatic grading of each processor board's program (#7894, phase 2): built by its own compiler, or checked by
// MicroPython's, and run on its emulator in a grading process of its own (server/grade.js, server/grade-tools.js), one that
// must pass and one that must fail, with no warning; its starter project, which does nothing; what each board's exercise
// may ask (its languages, its serial port); a MicroPython program's errors; a drawing's code made again from it; the
// grading process given no more than its board needs, and its Worker reading no more than it does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { exerciseProblems, newProgramExercise } from '../core/grade-format.js';
import { GRADE_BOARDS, boardLanguages, hasBaud, projectProgram, withArticle } from '../core/grade-program-format.js';
import { starterProject } from '../core/grade-package.js';
import { keptFolders, readmeText } from '../core/classroom-template.js';
import { drawingC } from '../core/drawing-code.js';
import { BENCH_PATH, MCU_BOARDS, mcuBoard, newSystem, systemFileText } from '../core/bench-doc.js';
import { addNode } from '../core/bench-edit.js';
import { processorNodeId, starterFiles } from '../core/processor-board.js';
import { gradeSubmission, processFlags } from '../server/grade.js';
import './xc16-example-build.mjs';   // (the package kept in the tests' shared folder)
import './mips-gcc-lib.mjs';   // (the PIC32's the same, #11103)
import { programTools, toolFolders } from '../server/grade-tools.js';

const run = (id, more) => ({ id, visible: true, points: 10, kind: 'run', ms: 1000, ...more });
const exercise = (board, tests, more = {}) => ({ silinxExercise: 1, id: 'lamp', title: 'Lamp', program: { board }, tests, ...more });
function submission(board, files, more = {}) {
  const made = addNode(newSystem('lamp'), { kind: 'mcu', id: processorNodeId(board), board });
  const system = { ...made.system, nodes: made.system.nodes.map(n => ({ ...n, ...more })) };
  return { name: 's', project: { name: 'lamp', version: 2 }, files: new Map(Object.entries({ [BENCH_PATH]: systemFileText(BENCH_PATH, system, ''), ...files })) };
}
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];
const graded = async (ex, sub, more) => { assert.deepEqual(exerciseProblems(ex, 'x'), []); return said(await gradeSubmission(ex, sub, more)); };
const PYTHON = { allow: { languages: ['micropython'] } };

// a C board's own starter blinks its LED every half second: when it is on and when off
const BLINKS = { 'explorer-1632': ['RA0', 1, 0], 'explorer-1632-dspic33': ['RA0', 1, 0], 'explorer-1632-pic32': ['RA0', 1, 0], 'nucleo-f401re': ['PA5', 1, 0], bluepill: ['PC13', 1, 0], 'msp-exp430g2et': ['P1_0', 0, 1], 'msp-exp430fr2433': ['P1_0', 0, 1], pico: ['GP25', 1, 0], 'esp32-c3-devkitm': ['GPIO2', 1, 0], picdem2plus: ['RB1', 1, 0], picdem4: ['RB5', 1, 0], 'xiao-esp32c3': ['GPIO10', 1, 0] };
for (const [board, [pin, first, then]] of Object.entries(BLINKS)) {
  test(`#7894 ${board}: a program in C built and graded on its LED, right and wrong, no warning`, { timeout: 180000 }, async () => {
    const id = processorNodeId(board), c = ['pico', 'esp32-c3-devkitm', 'xiao-esp32c3'].includes(board) ? { lang: 'c' } : {};
    const files = Object.fromEntries(starterFiles(board, id, null, c.lang ?? null).files.map(f => [f.path, f.text]));
    const at = (ms, value) => ({ pin, value, at_ms: ms });
    const ex = exercise(board, [run('right', { expect: [at(250, first), at(750, then)] }), run('wrong', { expect: [at(250, first), at(750, first)] })], { allow: { languages: ['c'] } });
    assert.deepEqual(await graded(ex, submission(board, files, c)), ['WA', [], [], [['AC'], ['WA', `at 750 ms: ${pin} is ${then}, expected ${first}`]]]);
  });
}

test('#11103 explorer-1632-pic32: its USB-UART graded: a text sent to it comes back, right and wrong, no warning', { timeout: 180000 }, async () => {
  const main = '#include <xc.h>\n#pragma config FNOSC = FRC, FPBDIV = DIV_1, FWDTEN = OFF\nint main(void)\n{\n    U2BRG = 51;\n    U2MODE = 0x8000;\n    U2STA = 0x1400;\n    for (;;) if (U2STAbits.URXDA) U2TXREG = U2RXREG + 1;\n}\n';
  const type = [{ text: 'HAL', at_ms: 100 }];
  const ex = exercise('explorer-1632-pic32', [run('right', { type, expect: [{ text: 'IBM' }] }), run('wrong', { type, expect: [{ text: 'HAL' }] })]);
  const r = await graded(ex, submission('explorer-1632-pic32', { 'pic32/main.c': main }));
  assert.deepEqual([r.slice(0, 3), r[3].map((x) => x[0])], [['WA', [], []], ['AC', 'WA']]);
});

// a button starts it, a line sent to it is read back
const ECHO = (led, button) => `from machine import Pin
import sys, time
led = Pin(${led}, Pin.OUT, value=0)
button = Pin(${button}, Pin.IN)
print("ready")
while button.value() == 0:
    time.sleep_ms(5)
led.on()
print("ON")
print("got", sys.stdin.readline().strip())
`;
for (const board of ['pico', 'pico-w', 'pico2', 'pico2-w', 'esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1']) {
  test(`#7894 ${board}: a MicroPython program graded on its pins and its console, right and wrong, no warning`, { timeout: 180000 }, async () => {
    const g = /^pico/.test(board) ? 'GP' : 'GPIO', main = `${processorNodeId(board)}/main.py`;
    const controls = [{ control: `${g}4`, value: 0 }, { control: `${g}4`, value: 1, at_ms: 600 }], type = [{ text: 'hi\n', at_ms: 800 }];
    const ex = exercise(board, [run('right', { controls, type, expect: [{ pin: `${g}5`, value: 0, at_ms: 500 }, { pin: `${g}5`, value: 1, at_ms: 700 }, { text: '/^ready\\r?\\nON\\r?\\n$/', at_ms: 750 }, { text: 'got hi' }] }),
      run('wrong', { controls, expect: [{ pin: `${g}5`, value: 1, at_ms: 500 }] })], PYTHON);
    assert.deepEqual(await graded(ex, submission(board, { [main]: ECHO(5, 4) })), ['WA', [], [], [['AC'], ['WA', `at 500 ms: ${g}5 is 0, expected 1`]]]);
  });
}

test('#7894 microbit-v2: a MicroPython program graded on its pins and its console', { timeout: 120000 }, async () => {
  const ex = exercise('microbit-v2', [run('right', { expect: [{ pin: 'P0', value: 1, at_ms: 250 }, { pin: 'P0', value: 0, at_ms: 750 }, { text: 'ready' }] }), run('wrong', { expect: [{ pin: 'P0', value: 1 }] })]);
  const main = 'from microbit import *\nprint("ready")\npin0.write_digital(1)\nsleep(500)\npin0.write_digital(0)\n';
  assert.deepEqual(await graded(ex, submission('microbit-v2', { 'microbit/main.py': main })), ['WA', [], [], [['AC'], ['WA', 'at 1000 ms: P0 is 0, expected 1']]]);
});

test('#7894 each board\'s starter project, in each of its languages: built with no warning, does nothing', { timeout: 300000 }, async () => {
  const PIN = { avr: 'D13', ra4m1: 'D13', pic24: 'RA0', dspic33: 'RA0', pic32: 'RA1', stm32: 'PA5', msp430: 'P1_0', rp2040: 'GP5', rp2350: 'GP5', esp32: 'GPIO5', nrf52: 'P0', pic16: 'RB2', nrf52840: 'P45' };
  // (a Pro Micro has no D13, and Arduino's core drives its RX LED's D17 itself, #10121)
  for (const b of MCU_BOARDS.filter(m => GRADE_BOARDS.includes(m.id))) {
    for (const lang of boardLanguages(b.id)) {
      const pin = /^pro-micro/.test(b.id) ? 'D9' : PIN[b.arch], ex = exercise(b.id, [run('run', { ms: 20, expect: [{ pin, value: 1 }] })], { allow: { languages: [lang] } });
      const files = starterProject(ex), r = await graded(ex, { name: 's', project: JSON.parse(files.get('silinx.json')), files });
      assert.deepEqual(r.slice(0, 3), ['WA', [], []], `${b.id} ${lang}`);
      assert.match(r[3][0].slice(1).join(), new RegExp(`^at 20 ms: ${pin} is [0z], expected 1$`), `${b.id} ${lang}`);
    }
  }
});

test('#7894 what a board\'s exercise may ask: its languages; a baud and a text where its serial port has them', () => {
  // (every board: the dsPIC33's since Silinx builds its C, #11044, the PICDEMs' since it builds theirs, #10325, their serial port not graded, and the PIC32's, #11103)
  assert.deepEqual(GRADE_BOARDS, MCU_BOARDS.map(b => b.id));
  assert.deepEqual(GRADE_BOARDS.filter(b => !hasBaud(b)), MCU_BOARDS.filter(b => b.langs?.includes('micropython') || b.usbCdc || b.build === 'pic16').map(b => b.id));
  assert.deepEqual(['arduino-uno', 'explorer-1632', 'pico', 'pico2', 'bluepill', 'none'].map(boardLanguages), [['c', 'cpp', 'asm'], ['c', 'asm'], ['micropython', 'c'], ['micropython'], ['c'], []]);
  const p = ex => exerciseProblems(ex, 'x'), pin = [{ pin: 'GP5', value: 1 }], text = [{ text: 'a' }];
  const NO_TEXT = 'x: test 1: a "text" needs "allow": { "languages": ["micropython"] }: the Raspberry Pi Pico\'s program in C has no USB serial port';
  assert.deepEqual(p(exercise('pico', [run('r', { expect: pin })])), []);
  assert.deepEqual(p(exercise('pico', [run('r', { expect: text })])), [NO_TEXT]);
  assert.deepEqual(p(exercise('pico', [run('r', { expect: pin, type: text })], { allow: { languages: ['c'] } })), [NO_TEXT]);
  assert.deepEqual(p(exercise('pico', [run('r', { expect: text })], PYTHON)), []);
  assert.deepEqual(p(exercise('pico2', [run('r', { expect: text })])), []);
  assert.deepEqual(p(exercise('pico2', [run('r', { expect: pin })], { program: { board: 'pico2', baud: 9600 } })), ['x: "program.baud": the Raspberry Pi Pico 2\'s serial port has none (it is its USB\'s)']);
  assert.deepEqual(p(exercise('bluepill', [run('r', { expect: [{ pin: 'PC13', value: 1 }] })], { allow: { languages: ['cpp'] } })), ['x: "allow.languages": a list of c']);
  assert.deepEqual(p(exercise('nucleo-f401re', [run('r', { expect: text, controls: [{ control: 'PA2', value: 1 }] })])), ['x: test 1: controls 1: "control": PA2 is its serial port\'s (type a text)']);
  assert.deepEqual(['arduino-uno', 'esp32-devkitc', 'msp-exp430g2et', 'pico', 'microbit-v2'].map(b => withArticle(mcuBoard(b).name)), ['an Arduino Uno', 'an ESP32 DevKitC', 'an MSP-EXP430G2ET', 'a Raspberry Pi Pico', 'a BBC micro:bit v2']);
});

// the same in CircuitPython (#9996): its code.py starts about 280 ms into the run, on its CIRCUITPY drive with its folder's files
const CP_ECHO = `import board, digitalio, time
from words import READY
led = digitalio.DigitalInOut(board.GP5)
led.direction = digitalio.Direction.OUTPUT
button = digitalio.DigitalInOut(board.GP4)
button.direction = digitalio.Direction.INPUT
print(READY)
while not button.value:
    time.sleep(0.005)
led.value = True
print("ON")
print("got", input())
`;
const CP = { program: { board: 'pico', runtime: 'circuitpython' } };
for (const board of ['pico', 'pico2']) {
  test(`#9996 ${board}: a CircuitPython program graded on its pins and its console, right and wrong, no warning`, { timeout: 240000 }, async () => {
    const id = processorNodeId(board), controls = [{ control: 'GP4', value: 0 }, { control: 'GP4', value: 1, at_ms: 600 }], type = [{ text: 'hi\r', at_ms: 800 }];
    const ex = exercise(board, [run('right', { controls, type, expect: [{ pin: 'GP5', value: 0, at_ms: 500 }, { pin: 'GP5', value: 1, at_ms: 700 }, { text: '/^code\\.py output:\\r\\nready\\r\\nON\\r\\n$/', at_ms: 750 }, { text: 'got hi' }] }),
      run('wrong', { controls, expect: [{ pin: 'GP5', value: 1, at_ms: 500 }] })], { program: { board, runtime: 'circuitpython' } });
    const files = { [`${id}/code.py`]: CP_ECHO, [`${id}/lib/words.py`]: 'READY = "ready"\n' };
    assert.deepEqual(await graded(ex, submission(board, files, { runtime: 'circuitpython' })), ['WA', [], [], [['AC'], ['WA', 'at 500 ms: GP5 is 0, expected 1']]]);
  });
}

test('#9996 a CircuitPython program\'s errors: its syntax, an exception, no code.py; MicroPython and C refused', { timeout: 240000 }, async () => {
  const ex = exercise('pico', [run('r', { expect: [{ text: 'b' }] })], CP), of = (files, more = { runtime: 'circuitpython' }) => graded(ex, submission('pico', files, more));
  assert.deepEqual(await of({ 'pico/code.py': 'if True\n    print("b")\n' }), ['CE', ['pico/code.py:1:1: SyntaxError: invalid syntax (a \':\' missing at the end of the line?)'], [], [['CE']]]);
  const raised = await of({ 'pico/code.py': 'print("a")\n1/0\n' });
  assert.deepEqual([raised[0], raised[2], raised[3]], ['RE', [], [['RE', 'pico: its program: Traceback (most recent call last): | File "code.py", line 2, in <module> | ZeroDivisionError: division by zero']]]);
  assert.deepEqual(await of({ 'pico/other.py': 'print("b")\n' }), ['CE', ['pico: no code.py in its folder pico/'], [], [['CE']]]);
  assert.deepEqual(await of({ 'pico/main.py': 'print("b")\n' }, {}), ['IE', ['the submission\'s program is MicroPython\'s: this exercise grades CircuitPython'], [], [['IE']]]);
  assert.deepEqual(await of({ 'pico/main.c': 'int main(void) { for (;;) { } }\n' }, { lang: 'c' }), ['IE', ['C is not allowed in this exercise'], [], [['IE']]]);
});

test('#9996 what an exercise in CircuitPython may ask; its new exercise, its starter, what its grading process and its template are given', async () => {
  const p = ex => exerciseProblems(ex, 'x'), text = [run('r', { expect: [{ text: 'a' }] })];
  assert.deepEqual(p(exercise('pico', text, CP)), []);
  assert.deepEqual(p(exercise('pico', text, { ...CP, allow: { languages: ['c'] } })).filter(m => /languages": a list/.test(m)), ['x: "allow.languages": a list of micropython']);
  assert.deepEqual(p(exercise('pico', text, { program: { board: 'pico2', runtime: 'python' } })), ['x: "program.runtime": one of micropython, circuitpython']);
  assert.deepEqual(p(exercise('microbit-v2', [run('r', { expect: [{ text: 'a' }] })], { program: { board: 'microbit-v2', runtime: 'circuitpython' } })), ['x: "program.runtime": the BBC micro:bit v2 has no firmware to choose']);
  const own = submission('pico', { 'pico/code.py': '' }, { runtime: 'circuitpython', firmware: 'pico/code.py' });
  assert.deepEqual(projectProgram(own.files), { node: 'pico', board: 'pico', runtime: 'circuitpython' });
  assert.deepEqual(newProgramExercise(projectProgram(own.files)).program, CP.program);
  const files = starterProject(exercise('pico', text, CP));
  assert.deepEqual([...files.keys()], ['silinx.json', BENCH_PATH, 'pico/code.py']);
  assert.match(files.get('pico/code.py'), /^# code\.py: the exercise's program, on a Raspberry Pi Pico\. It is yours to write\.\n$/);
  assert.deepEqual(projectProgram(files), { node: 'pico', board: 'pico', runtime: 'circuitpython' });
  const r = await graded(exercise('pico', [run('r', { expect: [{ pin: 'GP5', value: 1 }] })], CP), { name: 's', project: JSON.parse(files.get('silinx.json')), files });
  assert.deepEqual([r[0], r[1], r[2]], ['WA', [], []]);
  const t = await programTools(exercise('pico', text, CP));
  assert.deepEqual([t.compilers, Object.keys(t.firmware.files).sort(), t.worker], [{}, ['circuitpython-rpi-pico-v11.0.1.uf2', 'rp2040-bootrom-b1.bin'], false]);
  assert.deepEqual(keptFolders(exercise('pico', text, CP)), ['rp2040']);
  assert.match(readmeText(exercise('pico', text, CP), 'x.exercise.json'), /The program is a Raspberry Pi Pico's, in CircuitPython, in the project[^]*O programa é o de um Raspberry Pi Pico, em CircuitPython, no projeto/);
});

test('#7894 a MicroPython program\'s errors: its syntax, an exception, no main.py; CircuitPython and a language not allowed; no JavaScript reached', { timeout: 180000 }, async () => {
  const ex = exercise('pico', [run('r', { expect: [{ text: 'b' }] })], PYTHON), of = (text, more) => graded(ex, submission('pico', { 'pico/main.py': text }, more));
  assert.deepEqual(await of('print("b"\n'), ['CE', ['pico/main.py:2:1: SyntaxError: invalid syntax (a bracket opened before this line not closed?)'], [], [['CE']]]);
  const raised = await of('print("a")\n1/0\n');
  assert.deepEqual([raised[0], raised[3]], ['RE', [['RE', 'pico: its program: Traceback (most recent call last): |   File "<stdin>", line 2, in <module> | ZeroDivisionError: divide by zero']]]);
  assert.deepEqual(await graded(ex, submission('pico', { 'pico/other.py': 'print("b")\n' })), ['CE', ['pico: no main.py in its folder pico/'], [], [['CE']]]);
  assert.deepEqual(await of('print("b")\n', { runtime: 'circuitpython' }), ['IE', ['the submission\'s program is CircuitPython\'s: this exercise grades MicroPython'], [], [['IE']]]);
  assert.deepEqual(await graded(ex, submission('pico', { 'pico/main.c': 'int main(void) { for (;;) { } }\n' }, { lang: 'c' })), ['IE', ['C is not allowed in this exercise'], [], [['IE']]]);
  for (const board of ['esp32-devkitc', 'microbit-v2']) {
    const js = await graded(exercise(board, [run('r', { expect: [{ text: 'b' }] })]), submission(board, { [`${processorNodeId(board)}/main.py`]: 'import js\nprint(js.process)\n' }));
    assert.equal(js[0], 'RE', board);
    assert.match(js[3][0].at(-1), / \| AttributeError: module 'js' has no attribute 'process'$/, board);
  }
});

test('#7894 the MicroPython\'s Worker is started with no execArgv: with one, an empty one too, it would have none of the grading process\'s permissions', () => {
  const text = fs.readFileSync(new URL('../server/esp32-spawn.js', import.meta.url), 'utf8');
  assert.deepEqual([...text.matchAll(/new Worker\((.*)\);/g)].map(m => m[1]), ["new URL('./esp32-worker.js', import.meta.url), { workerData: { sab } }"]);
});

test('#7894 a drawing\'s code is made again from it: one changed by hand does not count; a file it only names as its code is the submission\'s', { timeout: 180000 }, async () => {
  const drawing = { version: 1, name: 'inv', inputs: ['a'], outputs: ['y'], table: { y: '10' } }, tt = JSON.stringify({ ...drawing, generatedFile: 'uno/inv.cpp' });
  const made = drawingC('uno/inv.tt.json', tt, { lang: 'cpp', board: 'arduino-uno' }), [a] = [made.pins.a].flat(), [y] = [made.pins.y].flat();
  const sketch = 'void inv_init();\nvoid inv_tick();\nvoid setup() { inv_init(); }\nvoid loop() { inv_tick(); }\n';
  const ex = exercise('arduino-uno', [run('r', { ms: 60, controls: [{ control: a, value: 0 }, { control: a, value: 1, at_ms: 30 }], expect: [{ pin: y, value: 1, at_ms: 20 }, { pin: y, value: 0, at_ms: 50 }] })]);
  const files = { 'uno/uno.ino': sketch, 'uno/inv.tt.json': tt, 'uno/inv.cpp': made.text };
  const right = await graded(ex, submission('arduino-uno', files));
  assert.deepEqual([right[0], right[1], right[3]], ['AC', [], [['AC']]]);
  // (its code changed so that the output never falls: the drawing's own is run)
  const stuck = made.text.replace('y = !a;', 'y = 1;');
  assert.notEqual(stuck, made.text);
  assert.deepEqual(await graded(ex, submission('arduino-uno', { ...files, 'uno/inv.cpp': stuck })), right);
  // (the drawing wrong, its code right: the drawing counts)
  const wrong = await graded(ex, submission('arduino-uno', { ...files, 'uno/inv.tt.json': tt.replace('"10"', '"11"') }));
  assert.deepEqual([wrong[0], wrong[3]], ['WA', [['WA', `at 50 ms: ${y} is 1, expected 0`]]]);
  // (a source of another language named as the drawing's code: still refused)
  const named = JSON.stringify({ ...drawing, generatedFile: 'uno/cheat.cpp' });
  assert.deepEqual(await graded({ ...ex, allow: { languages: ['c'] } }, submission('arduino-uno', { 'uno/uno.ino': sketch, 'uno/inv.tt.json': named, 'uno/cheat.cpp': 'void inv_init() { }\nvoid inv_tick() { }\n' })),
    ['IE', ['C++ is not allowed in this exercise'], [], [['IE']]]);
  assert.deepEqual((await graded({ ...ex, allow: { drawings: ['fsm'] } }, submission('arduino-uno', files))).slice(0, 2), ['IE', ['a drawing of kind \'tt\' is not allowed in this exercise']]);
});

test('#7894 a grading process is given its board\'s compiler and firmware alone; what cannot be had, a Grading Error', { timeout: 120000 }, async () => {
  const of = async (board, more) => { const t = await programTools(exercise(board, [], more)); return [Object.keys(t.compilers), Object.keys(t.firmware?.files ?? {}).length, t.worker, toolFolders(t).length]; };
  assert.equal(await programTools({ top: 'm' }), null);
  assert.deepEqual(await of('arduino-uno'), [['avrGcc'], 0, false, 1]);
  assert.deepEqual(await of('arduino-uno', { allow: { languages: ['asm'] } }), [[], 0, false, 0]);
  assert.deepEqual(await of('explorer-1632'), [['xc16'], 0, false, 1]);
  assert.deepEqual(await of('bluepill'), [['clang'], 0, false, 1]);
  assert.deepEqual(await of('msp-exp430g2et'), [['msp430Gcc'], 0, false, 1]);
  assert.deepEqual(await of('explorer-1632-pic32'), [['mipsGcc'], 0, false, 1]);
  assert.deepEqual(await of('pico', PYTHON), [[], 2, false, 2]);
  assert.deepEqual(await of('pico', { allow: { languages: ['c'] } }), [['clang'], 1, false, 2]);
  assert.deepEqual(await of('esp32-devkitc'), [[], 0, true, 0]);
  const c = exercise('bluepill', [run('r', { expect: [{ pin: 'PC13', value: 1 }] })]), main = { 'bluepill/main.c': 'int main(void) { for (;;) { } }\n' };
  assert.deepEqual(await graded(c, submission('bluepill', main), { tools: { compilers: { clang: { reason: 'offline' } } } }), ['GE', ['the program could not be built here: offline'], [], [['GE']]]);
  const py = exercise('pico', [run('r', { expect: [{ text: 'b' }] })], PYTHON);
  assert.deepEqual(await graded(py, submission('pico', { 'pico/main.py': 'print("b")\n' }), { tools: { compilers: {}, firmware: { reason: 'offline' } } }), ['GE', [], [], [['GE', 'the program could not be run here: offline']]]);
});

test('#7894 a Worker is started only where asked for, and reads no more than its grading process', { skip: !process.allowedNodeEnvironmentFlags.has('--permission') }, () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-grade-worker-')));
  try {
    fs.writeFileSync(path.join(dir, 'other.txt'), 'another file');
    fs.mkdirSync(path.join(dir, 'own'));
    const script = path.join(dir, 'own/w.mjs');
    fs.writeFileSync(script, `import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import fs from 'node:fs';
const read = () => { try { return fs.readFileSync(${JSON.stringify(path.join(dir, 'other.txt'))}, 'utf8'); } catch (e) { return e.code; } };
if (isMainThread) {
  try { new Worker(new URL(import.meta.url)).on('message', m => console.log(read(), m)); } catch (e) { console.log(read(), e.code); }
} else parentPort.postMessage(read());
`);
    const of = worker => spawnSync(process.execPath, [...processFlags(256, { read: [path.join(dir, 'own')], worker }), script], { encoding: 'utf8' }).stdout.trim();
    assert.equal(of(false), 'ERR_ACCESS_DENIED ERR_ACCESS_DENIED');
    assert.equal(of(true), 'ERR_ACCESS_DENIED ERR_ACCESS_DENIED');
    assert.ok(processFlags(256, { worker: true }).includes('--allow-worker') && !processFlags(256).includes('--allow-worker'));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
