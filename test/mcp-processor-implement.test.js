// The MCP's Implement of a processor node (#6542, #6541's phase 1): run_process firmware is Implement's Build (the same
// server/avr-compile.js job as the interface's Build), get_report memory its View Memory Report (the report the build
// wrote, build/nodes/<id>/memory.txt; a single device project's board's by default): an Arduino's starter assembled, a Pico's
// MicroPython program checked and measured (a syntax error by file and line), the report before any Build, refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { AVR_BLINK_HEX } from '../core/processor-board.js';
import { readFirmware } from '../core/avr-firmware.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-proc-impl-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l));
// (the starter's .hex, its .asm assembled: its flash's bytes, 30)
assert.equal(readFirmware('b.hex', AVR_BLINK_HEX).size, 30);
// a single device project of the board `board`, trusted by its user (a compiler runs on a trusted project's text only, #2830)
const board = async (name, b) => { await ok('new_project', { name, board: b }); await P.trustProject(name); };

test('#6542 an Arduino\'s Build (run_process firmware) and its memory report (get_report memory), as the interface\'s', async () => {
  await board('ub', 'arduino-uno');
  const none = await ok('get_report', { project: 'ub', report: 'memory' });
  assert.equal(none.text, 'No memory report yet for uno of \'ub\': run_process firmware with node uno (Implement\'s Build).');
  assert.deepEqual([none.data.node, none.data.report, none.data.available], ['uno', 'memory', false]);
  const r = await ok('run_process', { project: 'ub', process: 'firmware', node: 'uno' });
  assert.deepEqual([r.data.errors, r.data.warnings, r.data.toolchain], [[], [], 'avr-asm']);
  const rep = await ok('get_report', { project: 'ub', report: 'memory' });
  assert.deepEqual(lines(rep.text).slice(0, 7), ['Memory Report: uno', 'Device: ATmega328P (Arduino Uno)', '',
    `Flash: ${readFirmware('b.hex', AVR_BLINK_HEX).size} of 32256 bytes (0%)`, 'RAM: not known (2048 bytes): an assembly program\'s is what it uses at run time', '', 'No warnings.']);
  assert.deepEqual([rep.data.node, rep.data.path, rep.data.available], ['uno', 'build/nodes/uno/memory.txt', true]);
  // (its node named: the same)
  assert.equal((await ok('get_report', { project: 'ub', report: 'memory', node: 'uno' })).text, rep.text);
  // (#9166: no node named, a single device project's board, as get_report memory takes it)
  const lone = await ok('run_process', { project: 'ub', process: 'firmware' });
  assert.deepEqual([lone.data.errors, lone.data.warnings, lone.data.toolchain], [[], [], 'avr-asm']);
  assert.match(lone.text, /Process "firmware" of <node uno> completed successfully \(Silinx's AVR assembler\)\.$/);
});

test('#6542 a Pico\'s MicroPython program: Build checks and measures it; a syntax error by file and line', async () => {
  await board('pb', 'pico');
  const main = fs.readFileSync(path.join(P.projectDir('pb'), 'pico/main.py'), 'utf8');
  const r = await ok('run_process', { project: 'pb', process: 'firmware', node: 'pico' });
  assert.deepEqual([r.data.errors, r.data.warnings, r.data.toolchain], [[], [], 'micropython']);
  const rep = await ok('get_report', { project: 'pb', report: 'memory' });
  assert.deepEqual(lines(rep.text).slice(3, 5), [`File system: ${main.length} of 1441792 bytes (0%), 1 file(s) on MicroPython's file system`,
    'RAM: not known (270336 bytes): its objects live in MicroPython\'s heap at run time']);
  fs.writeFileSync(path.join(P.projectDir('pb'), 'pico/main.py'), 'while True\n    pass\n');
  const bad = await call('run_process', { project: 'pb', process: 'firmware', node: 'pico' });
  assert.equal(bad.isError, true);
  assert.deepEqual(bad.data.locations.map(l => [l.severity, l.file, l.line]), [['error', 'pico/main.py', 1]]);
  assert.match(bad.data.errors[0], /^ERROR: pico\/main\.py:1:1: SyntaxError: invalid syntax/);
});

test('#6542 get_report memory refused with no processor node to name', async () => {
  await ok('new_project', { name: 'fb', board: 'basys2' });
  const r = await call('get_report', { project: 'fb', report: 'memory' });
  assert.equal(r.isError, true);
  assert.equal(r.text, 'get_report: node: the memory report is a processor node\'s (its id)');
});
