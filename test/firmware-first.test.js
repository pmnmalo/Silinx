// A microcontroller's firmware built before it runs (#7787, core/bench-plan.js firmwareFirst, server/firmware-first.js):
// the plan's entries built first (not built; out of date by its last build's record) and those left (up to date; a .hex
// with no record, written by hand: never overwritten; an FPGA's; a micro:bit's; the nodes that do not run); the MCP's
// simulate of the examples with no .hex: an AVR's assembly, a PIC24's assembly, an MSP430's C (msp430-elf-gcc in
// WebAssembly), an STM32's C (clang-arm in WebAssembly, the project untrusted): each built first, its lines exact, then
// run; the second run builds nothing; a source edited builds it again; a build that fails stops the run, said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { XC16_OPEN_NAME } from '../core/xc16-pin.js';
import './xc16-example-build.mjs';   // (Silinx's XC16 kept in the tests' shared folder)
import { systemBuildPlan, buildRecord, firmwareFirst, firmwareFirstLine, NO_RECORD } from '../core/bench-plan.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);

let tmp;
before(async () => { tmp = await scratchEnv('silinx-firmware-first-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// an example's project with its .hex taken away (as the examples ship none)
async function example(ex) {
  await ok('new_project_from_example', { example: ex, name: ex });
  for (const f of (await P.fileTree(ex)).filter(x => /\.hex$/.test(x))) await P.deleteFile(ex, f);
}
const simulate = project => ok('try_it', { project, bench: true, time_ns: 10e6, controls: [] });

const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'uno/a.hex', interfaces: [] };
const FPGA = { id: 'fpga', kind: 'fpga', board: 'basys2', variant: '250', module: 'top', interfaces: [] };

test('#7787 firmwareFirst: not built and out of date by its record built first; up to date, a .hex with no record, an FPGA, the nodes that do not run left', () => {
  const sys = { nodes: [UNO, { ...UNO, id: 'b', firmware: 'b/a.hex' }, FPGA] };
  const files = ['uno/a.asm', 'b/a.asm', 'fpga/top.vhd'];
  // (no .hex yet: built first, its line)
  const none = systemBuildPlan(sys, { files, exists: files });
  assert.deepEqual(firmwareFirst(none).map(e => [e.id, e.state, e.build]), [['uno', 'not built', 'avr-asm'], ['b', 'not built', 'avr-asm']]);
  assert.deepEqual(firmwareFirst(none).map(firmwareFirstLine), ['Building uno\'s firmware first (no uno/a.hex yet)', 'Building b\'s firmware first (no b/a.hex yet)']);
  assert.deepEqual(firmwareFirst(none, ['b', 'fpga']).map(e => e.id), ['b']);
  assert.deepEqual(firmwareFirst(none, ['fpga']), []);
  // (a .hex with no record outside build/, made outside Silinx, #10453: run as it is; in build/ too; one recorded and its source changed since: built first; one up to date: left)
  const hashes = { 'uno/a.asm': 'new', 'b/a.asm': 'same' };
  const records = { b: buildRecord({ ...UNO, id: 'b', firmware: 'b/a.hex' }, ['b/a.asm'], { 'b/a.asm': 'same' }) };
  const there = systemBuildPlan(sys, { files: [...files, 'uno/a.hex', 'b/a.hex'], hashes, records });
  assert.deepEqual(there.nodes.filter(e => e.kind === 'mcu').map(e => [e.id, e.state, e.reason]), [['uno', 'given', 'its .hex uno/a.hex, made outside Silinx'], ['b', 'up to date', null]]);
  assert.deepEqual(firmwareFirst(there), []);
  const built = systemBuildPlan({ nodes: [{ ...UNO, firmware: 'uno/build/a.hex' }] }, { files: ['uno/a.asm', 'uno/build/a.hex'], hashes });
  assert.deepEqual([built.nodes.map(e => [e.state, e.reason]), firmwareFirst(built)], [[['out of date', NO_RECORD]], []]);
  const edited = systemBuildPlan(sys, { files: [...files, 'uno/a.hex', 'b/a.hex'], hashes: { ...hashes, 'b/a.asm': 'edited' }, records });
  assert.deepEqual(firmwareFirst(edited).map(firmwareFirstLine), ['Building b\'s firmware first (b/a.asm changed since its last build)']);
});

test('#7787 a node with no firmware named: its default image, its record matched (its firmware the image its build made)', () => {
  const n = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] };
  const files = ['uno/a.asm', 'uno/build/a.hex'];
  const records = { uno: buildRecord({ ...n, firmware: 'uno/build/a.hex' }, ['uno/a.asm'], { 'uno/a.asm': 'h' }) };
  const plan = systemBuildPlan({ nodes: [n] }, { files, hashes: { 'uno/a.asm': 'h' }, records });
  assert.deepEqual(plan.nodes.map(e => [e.state, e.image]), [['up to date', 'uno/build/a.hex']]);
  assert.deepEqual(firmwareFirst(plan), []);
});

test('#7787 simulate regs-avr with no .hex: its assembly built first, run; again: nothing built; its .asm edited: built again; an error stops the run', async () => {
  await example('regs-avr');
  const BUILT = ['Building uno\'s firmware first (no uno/build/regs.hex yet)', 'uno: its program uno/regs.asm for arduino-uno, by Silinx\'s AVR assembler.',
    'uno: its firmware uno/build/regs.hex, 106 bytes of the flash.', 'Memory of uno (ATmega328P, Arduino Uno):', '  Flash: 106 of 32256 bytes (0%)',
    '  RAM: not known (2048 bytes): an assembly program\'s is what it uses at run time'];
  const s = await simulate('regs-avr');
  assert.deepEqual(lines(s.text).slice(0, 7), [...BUILT, 'Try it: bench: 10 ms simulated.']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.ok(lines(s.text).includes('spi (registers of pwm_regs): 3 access(es): write clear = 0x01; write duty = 0x00; read count → 0x0000'), s.text);
  assert.ok((await P.fileTree('regs-avr')).includes('uno/build/regs.hex'));
  // (up to date: run as it is)
  assert.equal(lines((await simulate('regs-avr')).text)[0], 'Try it: bench: 10 ms simulated.');
  // (its source edited since: built again)
  await P.writeFile('regs-avr', 'uno/regs.asm', `${await P.readFile('regs-avr', 'uno/regs.asm')}; edited\n`);
  assert.equal(lines((await simulate('regs-avr')).text)[0], 'Building uno\'s firmware first (uno/regs.asm changed since its last build)');
  // (an error in it: the run does not start, its lines said)
  await P.writeFile('regs-avr', 'uno/regs.asm', `${await P.readFile('regs-avr', 'uno/regs.asm')}  bogus r1\n`);
  const bad = await call('try_it', { project: 'regs-avr', bench: true, time_ns: 10e6, controls: [] });
  assert.equal(bad.isError, true);
  const said = lines(bad.text);
  assert.equal(said[0], 'try_it: Building uno\'s firmware first (uno/regs.asm changed since its last build)');
  assert.match(said.at(-1), /^Try it: bench: uno: its firmware uno\/build\/regs\.hex did not build: its program did not assemble \(1 error\(s\), 0 warning\(s\)\)$/);
  assert.ok(said.some(l => /^ERROR: .*uno\/regs\.asm/.test(l)), bad.text);
});

test('#7787 a .hex written by hand beside the sources, no record: run as it is, never overwritten', async () => {
  await example('blinky-arduino');
  // (its assembly's .hex of another program: not the sketch's)
  const hex = ':00000001FF\n';
  await P.writeFile('blinky-arduino', 'uno/build/blinky.hex', hex);
  await simulate('blinky-arduino');
  assert.equal(await P.readFile('blinky-arduino', 'uno/build/blinky.hex'), hex);
});

test('#7787 #7898 simulate blinky-pic24 with no .hex: its C built first by Silinx\'s XC16 (in WebAssembly: the project made through the MCP, not trusted), run', { timeout: 300000 }, async () => {
  await example('blinky-pic24');
  const s = await simulate('blinky-pic24');
  assert.deepEqual(lines(s.text).slice(0, 3), ['Building pic\'s firmware first (no pic/build/blinky.hex yet)',
    `pic: its program (2 C and assembly file(s) of pic/) for the PIC24FJ1024GB610 (Explorer 16/32), by ${XC16_OPEN_NAME}, -O1 (XC16's free licence: -O0 to -O2), in build/nodes/pic/firmware/.`, 'pic: its firmware pic/build/blinky.hex, 462 program word(s).']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.ok(lines(s.text).some(l => /^pic's Explorer 16\/32: LEDs D3; .*LCD "Knight rider"/.test(l)), s.text);
});

test('#7787 simulate blinky-g2et with no .hex: its C built first by msp430-elf-gcc in WebAssembly, run', async () => {
  await example('blinky-g2et');
  const s = await simulate('blinky-g2et');
  const said = lines(s.text).filter(l => !/^msp430-gcc: /.test(l));   // (its download's, once)
  assert.equal(said[0], 'Building g2et\'s firmware first (no g2et/build/g2et.hex yet)');
  assert.match(said[1], /^g2et: its program \(3 C and assembly file\(s\) of g2et\/\) for the MSP430G2553 \(MSP-EXP430G2ET\), by Silinx's msp430-elf-gcc /);
  assert.match(said[2], /^g2et: its firmware g2et\/build\/g2et\.hex, \d+ bytes of the flash\.$/);
  assert.ok(said.includes('Try it: bench: 10 ms simulated.'), s.text);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});

test('#7787 simulate blinky-nucleo with no .hex, the project untrusted: its C built first by clang-arm in WebAssembly, run', async () => {
  await example('blinky-nucleo');
  const s = await simulate('blinky-nucleo');
  assert.deepEqual(lines(s.text).slice(0, 2), ['Building nucleo\'s firmware first (no nucleo/build/nucleo.hex yet)',
    'nucleo: its program (3 C and assembly file(s) of nucleo/) for the STM32F401RE (Nucleo-F401RE), by clang and lld in WebAssembly on this computer.']);
  assert.match(lines(s.text)[2], /^nucleo: its firmware nucleo\/build\/nucleo\.hex, \d+ byte\(s\) of flash\.$/);
  assert.ok(lines(s.text).includes('Try it: bench: 10 ms simulated.'), s.text);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});
