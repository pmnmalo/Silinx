// C programs on the Cortex-A9 emulator (#4690): test/fixtures/cortexa/programs.c compiled for it by clang in the
// ARM state and in the Thumb state at five optimisations, each function's result that of the same file built and run on another computer (expected.json, its
// README.md) or a published one (SHA-256's of FIPS 180-4, CRC-32's check value).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build, core } from './cortexa-lib.mjs';

const read = (f) => fs.readFileSync(new URL(`fixtures/cortexa/${f}`, import.meta.url), 'utf8');
const EXPECTED = JSON.parse(read('expected.json')), SOURCE = read('programs.c');
const ASM = '.global _start\n_start: bkpt #0\n';

/** Function `name` called; its result, with every register the procedure call standard keeps still there. */
function call(cpu, name) {
  cpu.reset();
  for (let k = 4; k < 12; k++) cpu.r[k] = 0x1000 + k;
  cpu.r[13] = 0x2fff8;
  cpu.r[14] = cpu.sym('_start');
  cpu.pc = cpu.next = cpu.sym(name) & ~1;
  cpu.psr.t = cpu.sym(name) & 1;                         // (a Thumb function's address is odd)
  cpu.run(2e7);
  assert.deepEqual([cpu.stopped, cpu.halted?.pc, cpu.log], [null, cpu.sym('_start'), []], name);
  assert.deepEqual([...cpu.r.slice(4, 12), cpu.r[13]], [4, 5, 6, 7, 8, 9, 10, 11].map((k) => 0x1000 + k).concat(0x2fff8), `${name}: the registers kept`);
  return cpu.r[0];
}

for (const state of ['-marm', '-mthumb']) for (const o of ['-O0', '-O1', '-O2', '-O3', '-Os']) {
  test(`#4690 the C programs, ${state}, at ${o}: the results of another computer`, async () => {
    const cpu = core(await build({ asm: ASM, c: SOURCE, cflags: [state, o, '-mno-unaligned-access'] }));
    assert.equal(cpu.sym('crc32') & 1, state === '-mthumb' ? 1 : 0);
    assert.deepEqual(Object.fromEntries(Object.keys(EXPECTED).map((n) => [n, call(cpu, n)])), EXPECTED);
    call(cpu, 'sha_abc');
    const digest = Array.from({ length: 8 }, (_, i) => cpu.bus.read(cpu.sym('digest') + 4 * i, 4).toString(16).padStart(8, '0')).join('');
    assert.equal(digest, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    assert.equal(call(cpu, 'crc32'), 0xcbf43926);
  });
}
