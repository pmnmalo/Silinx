// UI: an exercise of a Zynq whose program has a function in the PL (#9996), graded in the page: Silinx HLS and Yosys make the
// function's hardware in the page and the bench's worker, which compiles nothing, runs it. uart-zynq's bench with a program that
// prints a gcd, gcd moved into the PL: Accepted, with no warning; then its HLS source changed, another result: Wrong Answer.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, writeWs, ROOT } from './harness.js';
import { moveToPl } from '../../core/zynq-partition.js';
import { newBenchExercise } from '../../core/grade-format.js';
import { projectBench } from '../../core/grade-bench-format.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

const BENCH = 'bench.circ.json', SOURCE = 'zybo/gcd.c', D = '.doc:not([hidden]) .ex';
const PROGRAM = `#include <stdint.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
static void hex(uint32_t v) { for (int i = 28; i >= 0; i -= 4) put("0123456789abcdef"[(v >> i) & 15]); put('\\n'); }
uint32_t gcd(uint32_t a, uint32_t b) { while (b) { uint32_t t = a % b; a = b; b = t; } return a; }
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14;
  hex(gcd(1071, 462));
  return 0;
}
`;

uiTest('#9996 a Zynq\'s exercise whose program has a function in the PL, run in the page: Accepted, then its hardware changed, a Wrong Answer; no warning', () => env, async (page) => {
  const moved = moveToPl(PROGRAM, 'gcd', { lang: 'vhdl' }), bench = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples/uart-zynq/bench', BENCH), 'utf8'));
  assert.deepEqual(moved.errors, []);
  bench.parts.find((p) => p.label === 'zybo').psFn = SOURCE;
  const text = JSON.stringify(bench, null, 2);
  const ex = { ...newBenchExercise('gcd', projectBench(new Map([[BENCH, text]]))), tests: [{ id: 'gcd', visible: true, points: 10, kind: 'run', ms: 2, expect: [{ terminal: 'term', text: '00000015' }] }] };
  await makeProject(env, { name: 'ZynqFn', template: 'uart-zynq', files: { [BENCH]: text, 'zybo/ps/main.c': moved.program, [SOURCE]: moved.hls, 'gcd.exercise.json': `${JSON.stringify(ex, null, 2)}\n` } });
  await page.openProject('ZynqFn');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise' });
  const run = async () => {
    const from = await page.eval(() => window.__console().length);
    await page.click(`${D} .ex-bar .asm-btn`, { text: 'Run Visible Tests' });
    await page.waitFor((n) => /Process "Run Visible Tests" (completed|failed)/.test(window.__console().slice(n)), [from], { what: 'the tests run', timeout: 120000 });
    return page.eval((n) => window.__console().slice(n), from);
  };
  const right = await run();
  assert.match(right, /ZynqFn: 10 \/ 10 points \(Accepted\), the visible tests\n/);
  assert.doesNotMatch(right, /WARNING|ERROR/);
  const other = moved.hls.replace('return a;', 'return a + 1;');
  assert.notEqual(other, moved.hls);
  await writeWs(env, 'ZynqFn', SOURCE, other);
  await page.openProject('ZynqFn');
  await page.menu('Project', 'Exercise…');
  await page.waitFor((d) => document.querySelector(d)?.dataset.ready === '1', [D], { what: 'the exercise again' });
  const wrong = await run();
  assert.match(wrong, /at 2 ms: the terminal term has not received "00000015" \(it has received "00000016\\n"\)\n/);
  assert.doesNotMatch(wrong, /WARNING|ERROR/);
}, { timeout: 300000 });
