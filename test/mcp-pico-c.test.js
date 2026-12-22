// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program through the MCP server (#9231, phase 2): C the MicroPython boards' default language
// (set_device_languages), a new project of the Pico its main.c, run_process build its .hex by clang-arm in WebAssembly
// (server/rp2040-device-build.js: the project not trusted), its debug ELF and build record; an error in its C said by its
// file and line, the .hex of before kept; its run on the bench refused with its reason.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { readHex } from '../packages/silinx-cortexm/src/image.js';
import { boot2Bytes } from '../core/rp2040-boot2.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-pico-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { compileRp2040Node } = await import('../server/rp2040-device-build.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

const said = (r) => r.data.log;

test('#9231 a Pico in C: its project made, built to its .hex with no warning; its error said, its .hex of before kept; not run on the bench yet', async () => {
  await ok('set_device_languages', { languages: { python: 'c' } });
  const made = await ok('new_project', { name: 'blink', board: 'pico' });
  assert.ok(made.text.includes('Single device project \'blink\' made for the Raspberry Pi Pico: its program pico/main.c, which blinks its LED: Implement\'s Build makes its firmware pico/build/pico.hex.'), made.text);
  const starter = await P.readFile('blink', 'pico/main.c');
  assert.match(starter, /#include "pico\.h"/);
  const b = await ok('run_process', { project: 'blink', process: 'build' });
  assert.deepEqual([b.data.ok, b.data.warnings, b.data.errors], [true, [], []]);
  assert.deepEqual(said(b).map((l) => l.replace(/\b\d+ (byte\(s\)|of \d+)/, 'N $1')), ['Build plan (the FPGA nodes first, then the microcontrollers):',
    '  pico: not built (no pico/build/pico.hex yet); compiled by Silinx\'s clang to pico/build/pico.hex', 'pico: building (not built).',
    'pico: its program (1 C and assembly file(s) of pico/) for the RP2040 (Raspberry Pi Pico), by clang and lld in WebAssembly on this computer.',
    'pico: its firmware pico/build/pico.hex, N byte(s) of flash.', 'Memory of pico (RP2040, Raspberry Pi Pico):', '  Flash: N of 2097152 bytes (0%)',
    '  RAM: N of 270336 bytes (0%), its static data (its global variables)', 'pico: built, pico/build/pico.hex.', 'Build: 1 node(s) built (pico), 0 failed, 0 left as they were.']);
  const hex = await P.readFile('blink', 'pico/build/pico.hex');
  assert.deepEqual([...readHex(hex).segments[0].bytes.subarray(0, 256)], [...boot2Bytes()]);
  // Implement's Build of the device alone (the interface's, POST …/firmware): the same firmware
  const f = await ok('run_process', { project: 'blink', process: 'firmware', node: 'pico' });
  assert.deepEqual([f.data.ok, f.data.warnings, f.data.errors], [true, [], []]);
  assert.equal(await P.readFile('blink', 'pico/build/pico.hex'), hex);
  // built again: up to date by its record
  assert.ok(said(await ok('run_process', { project: 'blink', process: 'build' })).some((l) => /^ {2}pico: up to date/.test(l)));
  const run = await call('try_it', { project: 'blink', bench: true, time_ns: 1e6, controls: [] });
  assert.equal(run.isError, true);
  assert.match(run.text, /pico: a Raspberry Pi Pico's C program is not run on the bench yet \(its Build makes its firmware\)/);
  // an error: said by its file and line, the firmware of before kept
  await rewrite(ok, { project: 'blink', path: 'pico/main.c', text: '#include "pico.h"\nint main(void) { return nothing; }\n' });
  const bad = await call('run_process', { project: 'blink', process: 'build' });
  assert.equal(bad.data.ok, false);
  assert.deepEqual(bad.data.errors, ['ERROR: pico/main.c:2:25: use of undeclared identifier \'nothing\'', 'ERROR: pico: its program did not build (1 error(s), 0 warning(s))', 'ERROR: the device(s) pico failed']);
  assert.equal(await P.readFile('blink', 'pico/build/pico.hex'), hex);
});

test('#9231 a drawing of the Library a C Pico lists: its C for the RP2040 not made yet, said, nothing built', async () => {
  const drawing = JSON.stringify({ name: 'seq' });
  const node = { id: 'pico', kind: 'mcu', board: 'pico', lang: 'c', interfaces: [], modules: ['seq'] };
  await ok('new_project', { name: 'listed', board: 'pico' });
  await P.writeFile('listed', 'lib/seq.fsm.json', drawing);
  const log = [];
  await assert.rejects(compileRp2040Node({ log: (l) => log.push(l) }, 'listed', { files: await P.fileTree('listed') }, node, () => assert.fail('clang run')),
    { message: 'pico: a module it lists is not made (1 error(s))' });
  assert.deepEqual(log, ['ERROR: pico: lib/seq.fsm.json: a drawing\'s C for the Raspberry Pi Pico\'s RP2040 is not made yet: only an Arduino\'s, a PIC24\'s, an STM32\'s and an MSP430\'s are']);
});
