// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The reads of a Zynq's PS program answered once a window (#10589; core/zynq-ps-engine.js `keep`, core/bench-sim-zynq.js still()): an
// input's line and a register the PL writes keep their value from one of the scheduler's windows to the next, so the engine asks for
// them once in each. Every pin's changes and times, the terminal's bytes, the messages and the stops are those of an engine
// that asks for each read; and how many times it asks is counted.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zynqPsSpawner } from '../server/zynq-ps-spawn.js';
import { folderBench, loopBench, randomProgram, REGS } from './zynq-run-ahead-lib.mjs';
import { prepareZynqPs, setZynqPsSpawner, ZynqPsNode } from '../core/bench-sim-zynq.js';
import { psOfBoard } from '../core/zynq-ps.js';

const EXAMPLES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');
const PS = psOfBoard('zybo-z7', '20');
const made = [];
after(() => { for (const n of made) n.dispose(); setZynqPsSpawner(zynqPsSpawner()); });

test('#10589 random programs that read their lines and registers in loops, beside an interrupt that answers them: the run of an engine that asks for each read', { timeout: 300000 }, async () => {
  let reads = 0;
  for (let seed = 41; seed <= 52; seed++) for (const [ahead, breaks] of [[undefined, false], [undefined, true], [0, false]]) {
    const src = randomProgram(seed), runs = [];
    for (const keep of [false, true]) { setZynqPsSpawner(zynqPsSpawner({ keep })); runs.push(await loopBench(src, 3e9, { ahead, breaks })); }
    assert.deepEqual(runs[1], runs[0], `seed ${seed}, ahead ${ahead ?? 'as it is'}${breaks ? ', a breakpoint' : ''}`);
    reads += /GPIO\(0x68\)|PL\(4\)/.test(src);
  }
  assert.ok(reads > 10, `${reads} runs with a read`);
});

test('#10589 gpio-zynq, its switch moved during the run: LD0 follows it at the same times', async () => {
  const drive = [[1.0003, 'zybo_ps', 'emio_1', 1], [2.31, 'zybo_ps', 'emio_1', 0], [2.3105, 'zybo_ps', 'emio_1', 1]], runs = [];
  for (const keep of [false, true]) { setZynqPsSpawner(zynqPsSpawner({ keep })); runs.push(await folderBench(path.join(EXAMPLES, 'gpio-zynq'), 3, { drive })); }
  assert.deepEqual(runs[1], runs[0]);
  assert.deepEqual([runs[1].report.warnings, runs[1].report.errors], [[], []]);
  // ([name, time, value …], from its start)
  assert.ok(Object.values(runs[1].levels).some((l) => l.length / 3 - 1 >= 3), 'LD0 changes three times');
});

// a node by windows of `width`, its lines moved between them: the changes, and how many times its engine asked
async function asked(keep, main, { emio = [], pl = null, move = () => {} } = {}, width = 1e7, windows = 40) {
  setZynqPsSpawner(zynqPsSpawner({ keep }));
  await prepareZynqPs(['ps']);
  const n = new ZynqPsNode({ id: 'ps', ps: PS, program: { name: 'zybo/ps/main.c', data: `#include <stdint.h>\n#define R(a) (*(volatile uint32_t *)(a))\nint main(void) { ${main} }\n` }, emio, pl });
  made.push(n);
  let reads = 0;
  const command = n.link.command, out = [];
  n.link.command = (t, cmd) => { const r = command(t, cmd); reads += !!r.out.read; return r; };
  for (let k = 1; k <= windows; k++) { move(n, k); out.push(...n.advanceTo(k * width)); }
  return { out, log: n.messages(), reads };
}
const LINES = 'R(0xE000A284) = 1; R(0xE000A288) = 1; for (;;) { if (R(0xE000A068) & 2) R(0xE000A048) |= 1; else R(0xE000A048) &= ~1u; }';
const emio = [{ line: 0, dir: 'out' }, { line: 1, dir: 'in' }];
const move = (n, k) => { if (k % 5 === 0) n.setPin('emio_1', k % 2); };

test('#10589 a loop on a line asks once a window, not at each read; a register the PL writes too', async () => {
  const each = await asked(false, LINES, { emio, move }), once = await asked(true, LINES, { emio, move });
  assert.deepEqual([once.out, once.log], [each.out, []]);
  assert.ok(once.out.length >= 4, `${once.out.length} changes`);
  assert.ok(once.reads <= 41 && each.reads > 20 * once.reads, `${once.reads} asked, ${each.reads} read`);
  const pl = { regs: REGS, fclkHz: 50e6 }, COUNT = 'uint32_t s = 0; for (;;) { if (R(0x40000004) & 1) s++; R(0x40000000) = s; }';
  const inc = (n, k) => { if (k % 3 === 0) n.setPin('count[0]', k & 1); };
  const a = await asked(false, COUNT, { pl, move: inc }), b = await asked(true, COUNT, { pl, move: inc });
  assert.deepEqual([b.out, b.log], [a.out, []]);
  assert.ok(b.out.length > 40 && b.reads <= 41 && a.reads > 20 * b.reads, `${b.reads} asked, ${a.reads} read`);
});

test('#10589 a line both ways, which the program drives itself, and a register it writes are asked for at each read', async () => {
  const BOTH = 'R(0xE000A284) = 4; R(0xE000A288) = 4; for (;;) { R(0xE000A048) ^= 4; if (R(0xE000A068) & 4) R(0xE000A048) |= 1; else R(0xE000A048) &= ~1u; }';
  const o = { emio: [...emio, { line: 2, dir: 'inout' }] }, a = await asked(false, BOTH, o), b = await asked(true, BOTH, o);
  assert.deepEqual(b, a);
  assert.ok(b.reads > 1000, `${b.reads}`);
  const RW = 'for (;;) R(0x40000000) = R(0x40000000) + 1;', pl = { regs: REGS, fclkHz: 50e6 };
  const c = await asked(false, RW, { pl }), d = await asked(true, RW, { pl });
  assert.deepEqual(d, c);
  assert.ok(d.out.length > 100 && d.reads > 100);
});
