// The parts the processor boards' firmware builds share (#11032): core/clang-device-build.js, with a part made for the test (its chip's
// name, what the console says it takes, its memory report's flash, what its result holds besides; a program refused, an ELF
// refused, no ELF), clang and lld run; server/device-build.js: the build's record taken before it, its files kept in the project,
// the ELF only when there is one. (Each board's own: its tests.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { buildClangNode } from '../core/clang-device-build.js';
import { stm32Program } from '../core/stm32-compile.js';
import { clangRunner } from '../server/stm32-device-build.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-build-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const NODE = { id: 'dev', kind: 'mcu', board: 'bluepill', lang: 'c' };
const PROG = { part: 'stm32f103c8', sources: ['dev/main.c'], hex: 'dev/build/dev.hex' };
const IMAGE = { segments: [{ address: 0x08000000, bytes: new Uint8Array([1, 2, 3, 4]) }], entry: 0x08000001, flash: 4, sram: 8 };
const build = (own = {}, text = 'int main(void) { for (;;) { } }\n') => buildClangNode(NODE, PROG, async () => text, clangRunner(), { program: (s, names) => stm32Program(PROG.part, s, names), check: () => IMAGE, ...own });

test('a part\'s own words, flash and results; those of an STM32 when it says none', async () => {
  const r = await build({ where: 'here' });
  assert.equal(r.ok, true, r.lines.join('\n'));
  assert.deepEqual(r.lines.slice(0, 2), ['dev: its program (1 C and assembly file(s) of dev/) for the STM32F103C8 (Blue Pill), by clang and lld here.', 'dev: its firmware dev/build/dev.hex, 4 byte(s) of flash.']);
  assert.deepEqual([r.warnings, 'uf2' in r, r.elf.length > 0], [0, false, true]);
  const own = await build({ chip: () => 'X1', size: (i) => `${i.sram} byte(s) of RAM`, flash: () => null, more: () => ({ uf2: 'u' }) });
  assert.deepEqual(own.lines.slice(0, 2), ['dev: its program (1 C and assembly file(s) of dev/) for the X1 (Blue Pill), by clang and lld in this browser.', 'dev: its firmware dev/build/dev.hex, 8 byte(s) of RAM.']);
  assert.equal(own.uf2, 'u');
  assert.ok(r.lines.some((l) => /^ {2}Flash: 4 of /.test(l)) && !own.lines.some((l) => /^ {2}Flash: \d/.test(l)), own.lines.join('\n'));
  assert.equal(own.hex, r.hex);
});

test('what fails: the program refused, an error of its C, an ELF that is not the part\'s', async () => {
  assert.deepEqual(await build({ program: () => ({ error: 'no main' }) }), { ok: false, lines: [], error: 'no main' });
  const c = await build({}, 'int main(void) { return nothing; }\n');
  assert.deepEqual([c.ok, c.error, c.lines.at(-1)], [false, 'its program did not build (1 error(s), 0 warning(s))', 'ERROR: dev/main.c:1:25: use of undeclared identifier \'nothing\'']);
  const e = await build({ check: () => ({ error: 'too big' }) });
  assert.deepEqual([e.ok, e.error, e.lines.at(-1)], [false, 'its program did not build (1 error(s), 0 warning(s))', 'ERROR: too big']);
});

test('the server: a build\'s record, its firmware, ELF and memory report kept; no ELF, none written', async () => {
  const P = await import('../server/projects.js'), { keepFirmware, nodeRecord, nodeSources } = await import('../server/device-build.js');
  const { firmwareMemory } = await import('../core/mcu-memory.js');
  await P.createProject({ name: 'keep', board: 'bluepill' });
  await P.writeFile('keep', 'dev/main.c', 'int main(void) { }\n');
  const lines = [], { own, record } = await nodeSources({ log: (l) => lines.push(l) }, 'keep', { files: ['dev/main.c'], preferred: 'c' }, NODE, PROG);
  assert.deepEqual([lines, own.sources, await own.read('dev/main.c')], [[], ['dev/main.c'], 'int main(void) { }\n']);
  assert.deepEqual(await nodeRecord('keep', NODE, PROG), record);
  const at = (f) => path.join(P.projectDir('keep'), f), memory = firmwareMemory(NODE, { flash: 4, ram: 8 }), order = [];
  const r = { hex: ':00000001FF\n', memory, warnings: 2 };
  assert.deepEqual(await keepFirmware('keep', NODE, PROG, r, record, { written: async () => { order.push(fs.existsSync(at(PROG.hex)), fs.existsSync(at('build/nodes/dev/memory.txt'))); } }),
    { node: 'dev', hex: PROG.hex, warnings: 2, set: true });
  assert.deepEqual(order, [true, false]);
  assert.equal(fs.readFileSync(at(PROG.hex), 'utf8'), r.hex);
  assert.deepEqual(['firmware/built-from.json', 'memory.txt', 'firmware.elf.b64'].map((f) => fs.existsSync(at(`build/nodes/dev/${f}`))), [true, true, false]);
  assert.deepEqual(await keepFirmware('keep', { ...NODE, firmware: PROG.hex }, PROG, { ...r, size: 4, elf: new Uint8Array([1]) }, record), { node: 'dev', hex: PROG.hex, size: 4, warnings: 2, set: false });
  assert.equal(fs.existsSync(at('build/nodes/dev/firmware.elf.b64')), true);
});
