// An exercise's bench graded (#7894) with a device set to its real board in Simulate Bench (#9248): the device is simulated,
// its program the submission's, and no serial port is asked for, opened nor written to, in the grading process and in the
// bench's worker (core/bench-host.js `grade`), which posts its answer alone.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { exerciseProblems } from '../core/grade-format.js';
import { gradeTests, summarize } from '../core/grade.js';
import { hostSystemRun } from '../core/bench-host.js';
import { askBenchTest } from '../core/grade-bench-ask.js';
import { readBenchModel } from '../core/bench-doc.js';
import { simulateSettingsOf, withSimulateSettings } from '../core/bench-alone.js';
import { yosysNode } from '../packages/silinx-fpga/src/node.js';
import { readSubmission, gradeSubmission, expectedOf } from '../server/grade.js';
import { PageWorker } from './page-worker.mjs';

const WORKER = globalThis.Worker;
after(() => { globalThis.Worker = WORKER; });

const EXAMPLE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples', 'uart-avr'), BENCH = 'bench/bench.circ.json';
const UART = await readSubmission(EXAMPLE), circuit = JSON.parse(UART.files.get(BENCH)), { system } = readBenchModel(UART.files.get(BENCH), { path: BENCH });
const ECHO = [{ node: 'uno', pin: 'D9', value: 1 }, { node: 'uno', pin: 'D13', value: 0 }, { node: 'fpga', pin: 'LED1', value: 1 }];
const exercise = more => ({ silinxExercise: 1, id: 'uart', title: 'UART', bench: { circuit, ...more }, tests: [{ id: 'echo', visible: true, points: 10, kind: 'run', ms: 40, expect: ECHO }] });
const said = r => [r.verdict, r.design.messages, r.design.warnings, r.tests.map(t => [t.verdict, ...t.messages])];
const RIGHT = ['AC', [], [], [['AC']]];

// the Uno set to its real board, as its Properties set it; and its part marked so by hand, in the bench's file, which no
// tool writes
const REAL = { ...UART, project: withSimulateSettings(UART.project, system, { real: ['uno'] }) };
const marked = { ...circuit, parts: circuit.parts.map(p => ({ ...p, real: true })) };
const MARKED = { ...REAL, files: new Map([...REAL.files, [BENCH, JSON.stringify(marked)]]) };

test('#9248 a bench whose device is set to its real board, graded: the device simulated, its own program built; the levels filled too; no warning', { timeout: 180000 }, async () => {
  assert.equal(UART.error, undefined);
  assert.deepEqual(simulateSettingsOf(REAL.project, system).real, ['uno'], 'Simulate Bench would take its real board');
  for (const [sub, ex] of [[REAL, exercise()], [REAL, exercise({ wiring: 'graded' })], [MARKED, exercise({ circuit: marked, wiring: 'graded' })]]) {
    assert.deepEqual(exerciseProblems(ex, 'x'), []);
    assert.deepEqual(said(await gradeSubmission(ex, sub)), RIGHT);
  }
  const ex = exercise(), t = { ...ex.tests[0], expect: ECHO.map(e => ({ ...e, value: 1 - e.value })) };
  assert.deepEqual(await expectedOf(exercise(), t, REAL), { expect: ECHO, pins: 3, unmet: [], problems: [] });
  // (the submission's program, not what a board holds: without it, a Compile Error)
  const none = { ...REAL, files: new Map([...REAL.files].filter(([p]) => !/^uno\/.*\.(asm|c|cpp|ino)$/.test(p))) };
  assert.equal((await gradeSubmission(ex, none)).verdict, 'CE');
});

test('#9248 graded in the bench\'s worker: its one message the result, none for a real board\'s port', { timeout: 180000 }, async () => {
  globalThis.Worker = PageWorker;
  const posted = [];
  const worker = () => {
    const { port1, port2 } = new MessageChannel();
    hostSystemRun(port2);
    const w = { postMessage: m => port1.postMessage(m), terminate: () => port1.close() };
    port1.onmessage = (e) => { posted.push(e.data.type); w.onmessage(e); };
    return w;
  };
  for (const [sub, ex] of [[REAL, exercise()], [MARKED, exercise({ circuit: marked, wiring: 'graded' })]]) {
    const r = await gradeTests(ex, sub, { yosys: yosysNode, runs: request => askBenchTest(worker(), request) });
    assert.deepEqual(said(summarize(ex, 's', r)), RIGHT);
  }
  assert.deepEqual(posted, ['graded', 'graded']);
});
