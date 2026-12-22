// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Raspberry Pi Pico's C program through the MCP server (#9231, phase 2): C the MicroPython boards' default language
// (set_device_languages), a new project of the Pico its main.c, run_process build its .hex by clang-arm in WebAssembly
// (server/rp2040-device-build.js: the project not trusted), its debug ELF and build record; an error in its C said by its
// file and line, the .hex of before kept; its run on the bench (try_it, simulate: built first, its LED, its printf on a
// terminal); program_board its .uf2.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { rewrite } from './mcp-rewrite-helper.js';
import { readHex } from '../packages/silinx-cortexm/src/image.js';
import { readUf2 } from '../packages/silinx-cortexm/src/uf2.js';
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

test('#9231 a Pico in C: its project made, built to its .hex with no warning; its error said, its .hex of before kept', async () => {
  await ok('set_device_languages', { languages: { python: 'c' } });
  const made = await ok('new_project', { name: 'blink', board: 'pico' });
  assert.ok(made.text.includes('Single device project \'blink\' made for the Raspberry Pi Pico: its program pico/main.c, which blinks its LED: Implement\'s Build makes its firmware pico/build/pico.hex.'), made.text);
  const starter = await P.readFile('blink', 'pico/main.c');
  assert.match(starter, /#include "pico\.h"/);
  const b = await ok('run_process', { project: 'blink', process: 'build' });
  assert.deepEqual([b.data.ok, b.data.warnings, b.data.errors], [true, [], []]);
  assert.deepEqual(said(b).map((l) => l.replace(/\b\d+ (byte\(s\)|of \d+)/, 'N $1')), ['Build plan (the FPGA nodes first, then the microcontrollers):',
    '  pico: not built (no pico/build/pico.hex yet); compiled by Silinx\'s clang to pico/build/pico.hex, programmed by its .uf2, copied by hand to its RPI-RP2 drive', 'pico: building (not built).',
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
  // an error: said by its file and line, the firmware of before kept
  await rewrite(ok, { project: 'blink', path: 'pico/main.c', text: '#include "pico.h"\nint main(void) { return nothing; }\n' });
  const bad = await call('run_process', { project: 'blink', process: 'build' });
  assert.equal(bad.data.ok, false);
  assert.deepEqual(bad.data.errors, ['ERROR: pico/main.c:2:25: use of undeclared identifier \'nothing\'', 'ERROR: pico: its program did not build (1 error(s), 0 warning(s))', 'ERROR: the device(s) pico failed']);
  assert.equal(await P.readFile('blink', 'pico/build/pico.hex'), hex);
});

test('#9231 try_it and simulate run its C on the bench: its firmware built first, its LED blinking; its printf on a terminal cabled to UART0; one function not tried alone, said', async () => {
  await ok('new_project', { name: 'run', board: 'pico' });
  const led = async (ms) => { const r = await ok('try_it', { project: 'run', device: 'pico', time_ns: ms * 1e6 }); assert.deepEqual([r.data.warnings, r.data.errors, r.data.terminals], [[], [], {}]); return [r.data.boards.pico.led, r.text]; };
  const [on, text] = await led(300);
  assert.equal(on, 1);
  assert.match(text, /^Building pico's firmware first \(no pico\/build\/pico\.hex yet\)\n/);
  assert.match(text, /\npico's board: LED \(GP25\) on; /);
  const [off, again] = await led(700);
  assert.deepEqual([off, /Building/.test(again)], [0, false]);
  const fn = await call('try_it', { project: 'run', file: 'pico/main.c', routine: 'main' });
  assert.deepEqual([fn.isError, fn.text], [true, "try_it: pico: one function of a Raspberry Pi Pico's C program is not tried alone yet: run the program (try_it with device pico)"]);
  // its C changed: built again; its UART0 to a terminal at its 115200 baud
  await rewrite(ok, { project: 'run', path: 'pico/main.c', text: '#include <stdio.h>\n#include "pico.h"\nint main(void) {\n  stdio_init_all();\n  printf("hi %d\\n", 42);\n  for (;;) { }\n}\n' });
  await ok('edit_circuit', { project: 'run', path: 'bench.circ.json', operations: [{ op: 'add', type: 'terminal', at: [60, 0], label: 'pc' }, { op: 'cable', id: 'usb', a: 'pico.UART0', b: 'pc.serial' },
    { op: 'interface', id: 'RP1', change: 'UART0', fields: { baud: 115200 } }, { op: 'interface', id: 'T1', change: 'serial', fields: { baud: 115200 } }] });
  const s = await ok('simulate', { project: 'run', top: 'bench.circ.json', time_ns: 100e6 });
  assert.match(s.text, /^Building pico's firmware first \(/);
  assert.deepEqual([s.data.warnings, s.data.errors, s.data.terminals.pc], [[], [], 'hi 42\r\n']);
});

test('#9231 program_board: its firmware built first, its .uf2 made beside its .hex, not said programmed; a build takes the old one away; a damaged .hex refused', async () => {
  await ok('new_project', { name: 'drop', board: 'pico-w' });
  const uf2 = P.safeJoin(P.projectDir('drop'), 'picow/build/picow.uf2');
  await P.trustProject('drop');
  const r = await ok('program_board', { project: 'drop', device: 'picow' });
  const n = fs.statSync(uf2).size / 512;
  assert.equal(r.text.split('\n').find((l) => l.startsWith('Not written')), 'Not written on the board: picow/build/picow.uf2 made in the project\'s folder, for the user to copy to the board\'s RPI-RP2 drive.');
  assert.deepEqual([r.data.ok, r.data.programmed, r.data.given, r.data.warnings, r.data.errors], [true, [], [{ device: 'picow', file: 'picow/build/picow.uf2' }], [], []]);
  assert.deepEqual(r.data.devices.map(({ id, status, image, programmer, board, error }) => [id, status, image, programmer, board, error]), [['picow', 'given', 'picow/build/picow.uf2', null, null, null]]);
  assert.deepEqual(r.data.log.slice(r.data.log.indexOf('Program plan (the FPGA nodes first, then the microcontrollers):') + 1), [
    '  picow: picow/build/picow.uf2 made from picow/build/picow.hex, for you to copy to its RPI-RP2 drive',
    `picow: picow/build/picow.uf2 made (${n} blocks of 256 bytes): Silinx does not write it on the board, you copy it there.`,
    'picow: hold the board\'s BOOTSEL button while you plug in its USB cable, then copy picow.uf2 to the RPI-RP2 drive that appears: the board starts the program.',
    'picow: the program takes the place of the board\'s MicroPython or CircuitPython, if it has one: copying that one\'s own .uf2 the same way puts it back.',
    'Program summary (each board in turn):', '  picow: picow/build/picow.uf2 made, not written on its board: copy it to its RPI-RP2 drive',
    'Program: 0 node(s) programmed, 0 failed, 0 not programmed, 1 given as a .uf2 (picow).']);
  const image = readUf2(fs.readFileSync(uf2)), hex = readHex(await P.readFile('drop', 'picow/build/picow.hex'));
  assert.deepEqual([[...image.families], image.segments.length], [[0xe48bff56], 1]);
  assert.deepEqual([...image.segments[0].bytes.subarray(0, hex.segments[0].bytes.length)], [...hex.segments[0].bytes]);
  // (a new build: the old .uf2 gone, never taken for the new program's)
  await ok('run_process', { project: 'drop', process: 'firmware', node: 'picow' });
  assert.equal(fs.existsSync(uf2), false);
  // (its .hex cut short: refused, no .uf2)
  await P.writeFile('drop', 'picow/build/picow.hex', (await P.readFile('drop', 'picow/build/picow.hex')).replace(':00000001FF\n', ''));
  const bad = await call('program_board', { project: 'drop', device: 'picow' });
  assert.equal(bad.isError, true);
  assert.deepEqual([bad.data.errors, bad.data.given, fs.existsSync(uf2)], [['picow: its firmware picow/build/picow.hex: no end-of-file record: the file is cut short', 'the device(s) picow not programmed'], [], false]);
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
