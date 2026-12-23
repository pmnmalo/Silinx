// Automatic grading of a Zynq whose program has a function in the PL (#9996; core/grade-zynq.js prepareFunction): the example
// uart-zynq with a program that prints a gcd, whole on the PS and with gcd moved into the PL (core/zynq-partition.js), in VHDL
// and in Verilog, beside a register map too (regs-zynq); its hardware wrong, never ending, not made, not there; the exercise
// made of such a project; what the page's bench worker is given.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import '../server/zynq-ps-spawn.js';
import { exerciseProblems, newBenchExercise } from '../core/grade-format.js';
import { projectBench } from '../core/grade-bench-format.js';
import { prepareBench } from '../core/grade-bench.js';
import { runBenchTest } from '../core/grade-bench-run.js';
import { textReport } from '../core/grade-report.js';
import { starterProject } from '../core/grade-package.js';
import { moveToPl } from '../core/zynq-partition.js';
import { readSubmission, gradeSubmission, expectedOf } from '../server/grade.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BENCH = 'bench/bench.circ.json', MAIN = 'zybo/ps/main.c', SOURCE = 'zybo/gcd.c';
const load = async (example) => { const s = await readSubmission(path.join(ROOT, 'examples', example)); assert.equal(s.error, undefined); return s; };
const UART = await load('uart-zynq'), REGS = await load('regs-zynq');

const GCD = 'uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }';
const PROGRAM = `#include <stdint.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
static void hex(uint32_t v) { for (int i = 28; i >= 0; i -= 4) put("0123456789abcdef"[(v >> i) & 15]); put('\\n'); }
${GCD}
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14;
  hex(gcd(1071, 462));
  return 0;
}
`;
/** `from` with `files` changed and its Zybo's `fields`. */
function submission(from, files, fields = {}) {
  const c = JSON.parse(from.files.get(BENCH));
  Object.assign(c.parts.find(p => p.label === 'zybo'), fields);
  return { ...from, files: new Map([...from.files, [BENCH, JSON.stringify(c)], ...Object.entries(files)]) };
}
/** `program` with its gcd in the PL, `hls` its source's text changed. */
function moved(from, program, { lang = 'vhdl', hls = s => s, files = {} } = {}) {
  const m = moveToPl(program, 'gcd', { lang });
  assert.deepEqual(m.errors, []);
  return submission(from, { [MAIN]: m.program, [SOURCE]: hls(m.hls), ...files }, { psFn: SOURCE, lang });
}
const run = (more) => ({ id: 'r', visible: true, points: 10, kind: 'run', ms: 2, ...more });
const exercise = (from, ...tests) => ({ ...newBenchExercise('zynq', projectBench(from.files)), tests });
const graded = async (ex, sub) => { assert.deepEqual(exerciseProblems(ex, 'x'), []); const r = await gradeSubmission(ex, sub); return [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])]; };
const EX = exercise(UART, run({ expect: [{ terminal: 'term', text: '00000015' }] }));
const RIGHT = ['AC', [], [], [['AC']]];
const none = '(it has received nothing)';

test('#9996 a program\'s function in the PL graded as the program whole on the PS, in VHDL and in Verilog; its hardware is what runs: wrong, a Wrong Answer; no warning', { timeout: 300000 }, async () => {
  assert.deepEqual(await graded(EX, submission(UART, { [MAIN]: PROGRAM })), RIGHT);
  for (const lang of ['vhdl', 'verilog']) assert.deepEqual(await graded(EX, moved(UART, PROGRAM, { lang })), RIGHT, lang);
  // (its HLS source alone changed, the driver the same: another result)
  const wrong = moved(UART, PROGRAM, { hls: s => { const w = s.replace('return a;', 'return a + 1;'); assert.notEqual(w, s); return w; } });
  assert.deepEqual(await graded(EX, wrong), ['WA', [], [], [['WA', 'at 2 ms: the terminal term has not received "00000015" (it has received "00000016\\n")']]]);
});

test('#9996 a function that never ends in the PL: the text not received, and what the program was waiting for, in a report in Portuguese too', { timeout: 300000 }, async () => {
  const r = await gradeSubmission(EX, moved(UART, PROGRAM.replace('while (b) { uint32_t t = a % b; a = b; b = t; }', 'while (a) { a = a | 1; }')));
  const { verdict, design: { messages, warnings }, tests: [{ verdict: first, messages: [why, waiting, ...more] }] } = r;
  assert.deepEqual([verdict, messages, warnings, first, more], ['WA', [], [], 'WA', []]);
  assert.equal(why, `at 2 ms: the terminal term has not received "00000015" ${none}`);
  assert.match(waiting, /^WARNING: zybo_ps: gcd, in the PL, had not finished when the run ended: started at [\d.]+ µs, its ap_done still 0 at [\d.]+ µs \(a function that never ends, or a run too short\)$/);
  const pt = textReport(r, { lang: 'pt', ex: EX });
  assert.match(pt, /\n +AVISO: zybo_ps: gcd, na PL, não tinha terminado quando a simulação terminou: iniciada aos [\d.]+ µs, o seu ap_done ainda a 0 aos [\d.]+ µs \(uma função que nunca termina, ou uma simulação demasiado curta\)\n/);
  assert.doesNotMatch(pt, /WARNING|in the PL|has not received/);
});

test('#9996 a function in the PL whose source is not there, is not right C or is another\'s: a Compile Error; one named as the module: an Interface Error', { timeout: 300000 }, async () => {
  const right = moved(UART, PROGRAM), withSource = text => ({ ...right, files: new Map([...right.files, [SOURCE, text]]) });
  const gone = { ...right, files: new Map([...right.files].filter(([p]) => p !== SOURCE)) };
  const ce = async (s) => { const [verdict, messages, warnings] = await graded(EX, s); assert.deepEqual([verdict, warnings], ['CE', []]); assert.equal(messages.length, 1); return messages[0]; };
  assert.equal(await ce(gone), 'zybo: no PL function\'s source zybo/gcd.c in the project');
  assert.match(await ce(withSource('int gcd(int a) { return a +; }\n')), /^zybo: its PL function's source zybo\/gcd\.c: line 1: /);
  assert.equal(await ce(withSource('int f(int a) { return a; }\n')), 'zybo: its PL function\'s source zybo/gcd.c: it defines no function gcd');
  const m = moveToPl(PROGRAM.replaceAll('gcd', 'leds'), 'leds', { lang: 'vhdl' });
  assert.deepEqual(m.errors, []);
  const [verdict, , , tests] = await graded(EX, submission(UART, { [MAIN]: m.program, 'zybo/leds.c': m.hls }, { psFn: 'zybo/leds.c' }));
  assert.deepEqual([verdict, tests], ['IE', [['IE', 'the bench cannot run: zybo: the function leds in the PL makes a module leds, the name of the device\'s own: rename one of them']]]);
});

test('#9996 a function in the PL beside the register map: the period it computes written to the PL\'s counter; the exercise made of that project, its levels filled, its starter with no function', { timeout: 300000 }, async () => {
  const main = REGS.files.get(MAIN), at = main.indexOf('int main(');
  const program = `${main.slice(0, at)}${GCD}\n${main.slice(at).replace('CNT_PERIOD = 12500000u;', 'CNT_PERIOD = gcd(300000u, 700000u);')}`;
  assert.ok(at > 0 && program.includes('gcd(300000u'));
  const project = moved(REGS, program), expect = [{ node: 'zybo', pin: 'LED0', value: 0, at_ms: 1 }, { node: 'zybo', pin: 'LED0', value: 1, at_ms: 3 }];
  const ex = exercise(project, run({ ms: 4, expect }));
  assert.equal(ex.bench.circuit.parts.find(p => p.label === 'zybo').psFn, SOURCE);
  assert.deepEqual(await graded(ex, project), RIGHT);
  // (the function is the student's choice: the same program whole on the PS)
  assert.deepEqual(await graded(ex, submission(REGS, { [MAIN]: program })), RIGHT);
  const blank = expect.map(({ value: _, ...e }) => e);   // eslint-disable-line no-unused-vars
  assert.deepEqual(await expectedOf(ex, { ...ex.tests[0], expect: blank }, project), { expect: blank.map((e, k) => ({ ...e, value: expect[k].value })), pins: 2, unmet: [], problems: [] });
  const files = starterProject(ex), node = JSON.parse(files.get('bench.circ.json')).parts.find(p => p.label === 'zybo');
  assert.deepEqual([node.ps, node.psFn, node.psMap, files.has(SOURCE)], [MAIN, undefined, undefined, false]);
});

test('#9996 what the page\'s bench worker is given of a function in the PL: plain data, its hardware made, no source to compile there', { timeout: 300000 }, async () => {
  const prep = await prepareBench(EX, moved(UART, PROGRAM), { yosys: yosysNode });
  assert.deepEqual([prep.verdict, prep.messages, prep.warnings, Object.keys(prep.bench.plFns)], [null, [], [], ['zybo']]);
  const bench = structuredClone(prep.bench);
  assert.equal(bench.files.has(SOURCE), false);
  assert.deepEqual(await runBenchTest({ test: EX.tests[0], bench, seconds: 60 }), { wrong: null, warnings: [] });
});

test('#4690 a function in the PL of a Zynq whose program Simulate Bench runs compiled (its psEngine) graded as any other, by the C interpreter, with no compiler: right, its hardware another\'s, the exercise\'s device too', { timeout: 300000 }, async () => {
  const arm = (s) => submission(s, {}, { psEngine: 'arm' }), right = arm(moved(UART, PROGRAM));
  assert.equal(projectBench(right.files).circuit.parts.find(p => p.label === 'zybo').psEngine, 'arm');
  assert.deepEqual(await graded(EX, right), RIGHT);
  assert.deepEqual(await graded(exercise(right, EX.tests[0]), right), RIGHT);
  const wrong = arm(moved(UART, PROGRAM, { hls: s => s.replace('return a;', 'return a + 1;') }));
  assert.deepEqual(await graded(EX, wrong), ['WA', [], [], [['WA', 'at 2 ms: the terminal term has not received "00000015" (it has received "00000016\\n")']]]);
});
