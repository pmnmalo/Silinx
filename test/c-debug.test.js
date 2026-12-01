// An Arduino sketch's debugger (#6618, #6541's phase 4b: core/elf-dwarf.js, core/c-debug.js, core/program-vars.js): its
// sketch built by Silinx's avr-gcc with -g (the real package, the tests' shared copy; its .hex the same as without), its
// ELF's line table (its .ino's lines, their instructions; a function the linker left out skipped), its symbols (C++
// names demangled), its ELF kept as text; an ELF not the firmware's refused; then the MCP: Build keeps it, Simulate stops
// at a breakpoint on a line of the .ino, Step Into a function, Step Over, Step Out, Run to Cursor, each stop's call stack
// (the core's main with no line, the start-up code's call of it left out), its globals in the memory.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { dwarfLines, elfSymbols, elfSections, demangled } from '../core/elf-dwarf.js';
import { sketchDebug, elfText, elfFromText, debugElfPath } from '../core/c-debug.js';
import { readFirmware } from '../core/avr-firmware.js';
import { scratchEnv } from './server-helpers.js';

const was = process.env.SILINX_AVR_GCC_DIR;
process.env.SILINX_AVR_GCC_DIR = was ?? path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
const { serverAvrGcc } = await import('../server/avr-gcc.js');

// (its functions kept: not inlined; line numbers in comments)
const INO = [
  'int count = 0;',                                              // 1
  '__attribute__((noinline)) int add(int a, int b) {',           // 2
  '  count++;',                                                  // 3
  '  return a + b;',                                             // 4
  '}',                                                           // 5
  'int unused(int x) { return x * 3; }',                         // 6
  'void setup() {',                                              // 7
  '  pinMode(13, OUTPUT);',                                      // 8
  '}',                                                           // 9
  'void loop() {',                                               // 10
  '  int s = add(count, 2);',                                    // 11
  '  digitalWrite(13, s & 1);',                                  // 12
  '}',                                                           // 13
  ''].join('\n');
let gcc, built;
before(async () => { gcc = await serverAvrGcc({ log: () => {} }); built = await gcc.buildSketch({ files: { 'blink.ino': INO } }); });
after(() => { if (was === undefined) delete process.env.SILINX_AVR_GCC_DIR; else process.env.SILINX_AVR_GCC_DIR = was; });

test('#6618 the sketch built with -g: its .hex the same as without; its ELF\'s lines and symbols; kept as text', { timeout: 300000 }, async () => {
  assert.equal(built.ok, true, built.log);
  assert.equal((await gcc.buildSketch({ files: { 'blink.ino': INO }, debug: false })).hex, built.hex);
  assert.ok(elfSections(built.elf).some(s => s.name === '.debug_line'));
  const ino = dwarfLines(built.elf).filter(r => r.file === 'blink.ino' && r.stmt && !r.end);
  assert.ok(ino.some(r => r.line === 11) && ino.some(r => r.line === 3), JSON.stringify(ino));
  assert.equal(demangled('_Z3addii'), 'add');
  assert.ok(elfSymbols(built.elf).some(s => s.type === 2 && demangled(s.name) === 'add'));
  assert.deepEqual(elfFromText(elfText(built.elf)), built.elf);
  assert.equal(elfFromText('not base64!'), null);
  const d = sketchDebug(built.elf, readFirmware('b.hex', built.hex).program, { 'blink.ino': 'uno/blink.ino' });
  // (its lines its .ino's, the project's path; unused() left out by the linker: no line 6)
  assert.deepEqual([...new Set(d.lines.map(r => r.file))], ['uno/blink.ino']);
  assert.ok(!d.lines.some(r => r.line === 6));
  assert.ok(['add', 'setup', 'loop', 'main', 'digitalWrite'].every(n => d.routines.some(r => r.name === n)));
  assert.deepEqual(d.data.filter(v => v.name === 'count').map(v => v.size), [2]);
  // (an ELF not the firmware's: refused)
  const other = readFirmware('b.hex', built.hex).program.slice();
  other[3] ^= 1;
  assert.equal(sketchDebug(built.elf, other, { 'blink.ino': 'uno/blink.ino' }), null);
  assert.equal(debugElfPath('uno'), 'build/nodes/uno/firmware.elf.b64');
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-c-debug-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6618 the MCP: Build keeps its ELF; Simulate stops at a line of the .ino, its steps, each stop\'s call stack', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'cd', board: 'arduino-uno' })).isError, false);
  await P.trustProject('cd');
  await P.deleteFile('cd', 'uno/blink.asm');
  await P.writeFile('cd', 'uno/blink.ino', INO);
  const b = await call('run_process', { project: 'cd', process: 'firmware', node: 'uno' });
  assert.equal(b.isError, false, b.content[0].text);
  assert.equal(elfFromText(await P.readFile('cd', debugElfPath('uno'))).length, built.elf.length);
  assert.equal((await call('set_process_properties', { project: 'cd', simulation: { breakpoints: [{ file: 'uno/blink.ino', line: 11 }] } })).isError, false);
  const r = await call('simulate', { project: 'cd', time_ns: 1e7, debug: ['into', 'over', 'out', 'over', 'cursor:3', 'continue'] });
  assert.equal(r.isError, false, r.content[0].text);
  const said = r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate System: Call stack: /, ''));
  // (Into add: its first line with instructions, 3, its prologue's too; Over in add: to its end's, 5; Out: in loop, the
  // next line that starts there, 12; Over: loop ends, main calls it again, 11; to the cursor's line 3; on to line 11's
  // breakpoint)
  assert.deepEqual(said, [
    'loop (uno/blink.ino:11) ← main.',
    'add (uno/blink.ino:3) ← loop (uno/blink.ino:11) ← main.',
    'add (uno/blink.ino:5) ← loop (uno/blink.ino:11) ← main.',
    'loop (uno/blink.ino:12) ← main.',
    'loop (uno/blink.ino:11) ← main.',
    'add (uno/blink.ino:3) ← loop (uno/blink.ino:11) ← main.',
    'loop (uno/blink.ino:11) ← main.']);
  assert.deepEqual(r.structuredContent.warnings, []);
  assert.match(r.structuredContent.stopped.memory.join('\n'), /\(.*count\+0.*\)/);
});
