// Automatic grading of a Zynq with a PS program and EMIO lines and no HDL module of its own (#10358, core/project-devices.js
// psAlone): gpio-zynq's module deleted and unset, as the exercise and as its submissions, right and wrong, a constraints file
// left of the module not read; its function in the PL; beside a terminal (uart-zynq); what still needs a module; its starter
// project, its levels filled. No warning.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exerciseProblems, newBenchExercise } from '../core/grade-format.js';
import { projectBench } from '../core/grade-bench-format.js';
import { starterHasHdl, starterProject } from '../core/grade-package.js';
import { moveToPl } from '../core/zynq-partition.js';
import { readSubmission, gradeSubmission, expectedOf } from '../server/grade.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), BENCH = 'bench/bench.circ.json', MAIN = 'zybo/ps/main.c';
const load = async (example) => { const s = await readSubmission(path.join(ROOT, 'examples', example)); assert.equal(s.error, undefined); return s; };
const GPIO = await load('gpio-zynq'), UART = await load('uart-zynq');
/** `from` with its Zybo's `fields` and its `files` changed (null: deleted). */
function changed(from, fields, files = {}) {
  const c = JSON.parse(from.files.get(BENCH));
  Object.assign(c.parts.find(p => p.label === 'zybo'), fields);
  const all = new Map([...from.files, [BENCH, JSON.stringify(c)], ...Object.entries(files)].filter(([, t]) => t !== null));
  return { ...from, files: all, project: { ...from.project, files: from.project.files.filter(f => all.has(f.path)) } };
}
const ALONE = changed(GPIO, { module: '' }, { 'zybo/blink.vhd': null });
const run = (more) => ({ id: 'r', visible: true, points: 10, kind: 'run', ms: 1, ...more });
const at = (pin, value, at_ms) => ({ node: 'zybo', pin, value, ...(at_ms && { at_ms }) });
const FOLLOW = run({ controls: [{ node: 'zybo', control: 'sw0', value: 1, at_ms: 0.5 }], expect: [at('LED0', 0, 0.4), at('LED0', 1)] });
const exercise = (from, ...tests) => ({ ...newBenchExercise('zynq', projectBench(from.files)), tests });
const graded = async (ex, sub) => { assert.deepEqual(exerciseProblems(ex, 'x'), []); const r = await gradeSubmission(ex, sub); return [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])]; };
const RIGHT = ['AC', [], [], [['AC']]], EX = exercise(ALONE, FOLLOW);
const refused = async (ex, sub) => { const [verdict, messages, warnings] = await graded(ex, sub); assert.deepEqual(warnings, []); return [verdict, ...messages]; };

test('#10358 a Zynq with no module graded by its program and its EMIO lines, right and wrong; the constraints file left of its module not read; no warning', { timeout: 300000 }, async () => {
  assert.equal(EX.bench.circuit.parts.find(p => p.label === 'zybo').module || null, null);
  assert.ok(ALONE.files.has('zybo/blink.xdc'));
  assert.deepEqual(await graded(EX, ALONE), RIGHT);
  assert.deepEqual(await graded(EX, changed(ALONE, { constraints: undefined, pins: undefined }, { 'zybo/blink.xdc': null })), RIGHT, 'no constraints file');
  // (the board's LED the module had, blink.xdc's: nothing drives it)
  assert.deepEqual(await graded({ ...EX, tests: [run({ expect: [at('LED3', 'z')] })] }, ALONE), RIGHT);
  assert.deepEqual(await graded(EX, changed(ALONE, { psEmio: { 0: 'led[1]', 1: 'sw[0]' } })), ['WA', [], [], [['WA', 'at 400 µs: zybo.LED0 is z, expected 0']]]);
  const main = ALONE.files.get(MAIN), dark = main.replace('GPIO_DATA_2 |= LED;', 'GPIO_DATA_2 &= ~LED;');
  assert.notEqual(dark, main);
  assert.deepEqual(await graded(EX, changed(ALONE, {}, { [MAIN]: dark })), ['WA', [], [], [['WA', 'at 1 ms: zybo.LED0 is 0, expected 1']]]);
  assert.deepEqual(await refused(EX, changed(ALONE, {}, { [MAIN]: 'int main(void) {\n  int a = 1\n  return a;\n}\n' })), ['CE', 'zybo/ps/main.c:3:3: \';\' expected after a declaration, not \'return\'']);
});

test('#10358 its function in the PL, the only hardware of its own', { timeout: 300000 }, async () => {
  const main = ALONE.files.get(MAIN), i = main.indexOf('int main(');
  const program = `${main.slice(0, i)}uint32_t follow(uint32_t in) { return (in >> 1) & 1u; }\n\nint main(void) {\n  GPIO_DIRM_2 = LED;\n  GPIO_OEN_2 = LED;\n  for (;;) GPIO_DATA_2 = follow(GPIO_DATA_2_RO);\n}\n`;
  assert.deepEqual(await graded(EX, changed(ALONE, {}, { [MAIN]: program })), RIGHT);
  const m = moveToPl(program, 'follow', { lang: 'vhdl' });
  assert.deepEqual(m.errors, []);
  const moved = (hls) => changed(ALONE, { psFn: 'zybo/follow.c' }, { [MAIN]: m.program, 'zybo/follow.c': hls });
  assert.deepEqual(await graded(EX, moved(m.hls)), RIGHT);
  const other = m.hls.replace('return (in >> 1) & 1u;', 'return 0u;');
  assert.notEqual(other, m.hls);
  assert.deepEqual(await graded(EX, moved(other)), ['WA', [], [], [['WA', 'at 1 ms: zybo.LED0 is 0, expected 1']]]);
});

test('#10358 beside a terminal: what the program prints', { timeout: 300000 }, async () => {
  const uart = changed(UART, { module: '', psEmio: { 0: 'led[0]' } }, { 'zybo/leds.vhd': null });
  assert.deepEqual(await graded(exercise(uart, run({ ms: 2, expect: [{ terminal: 'term', text: 'Hello' }] })), uart), RIGHT);
});

test('#10358 what still needs a module: no EMIO line, a register map, an exercise whose device has one; a module of the submission\'s own is taken', { timeout: 300000 }, async () => {
  const none = ['CE', 'zybo: no top module'];
  assert.deepEqual(await refused(EX, changed(ALONE, { psEmio: undefined })), none);
  assert.deepEqual(await refused(EX, changed(ALONE, { psMap: 'zybo/m.regs.json' })), none);
  assert.deepEqual(await refused(exercise(GPIO, FOLLOW), ALONE), none);
  assert.deepEqual(await refused(EX, changed(ALONE, { ps: undefined })), none);
  assert.deepEqual(await graded(EX, GPIO), RIGHT);
});

test('#10358 its exercise: the starter project an empty program with the exercise\'s EMIO lines and no HDL, graded with no error; the expected levels filled', { timeout: 300000 }, async () => {
  assert.deepEqual([starterHasHdl(EX), starterHasHdl(exercise(GPIO, FOLLOW))], [false, true]);
  const files = starterProject(EX), project = JSON.parse(files.get('silinx.json')), node = JSON.parse(files.get('bench.circ.json')).parts.find(p => p.label === 'zybo');
  assert.deepEqual([[...files.keys()], project.files, node.ps, node.psEmio, node.constraints, node.pins, node.module || null], [['silinx.json', 'bench.circ.json', MAIN], [], MAIN, { 0: 'led[0]', 1: 'sw[0]' }, undefined, undefined, null]);
  assert.match(files.get(MAIN), /It is yours to write\./);
  assert.deepEqual(await graded(EX, { name: 's', project, files }), ['WA', [], [], [['WA', 'at 1 ms: zybo.LED0 is 0, expected 1']]]);
  const blank = FOLLOW.expect.map(({ value: _, ...e }) => e);   // eslint-disable-line no-unused-vars
  assert.deepEqual(await expectedOf(EX, { ...FOLLOW, expect: blank }, ALONE), { expect: FOLLOW.expect, pins: 2, unmet: [], problems: [] });
});
