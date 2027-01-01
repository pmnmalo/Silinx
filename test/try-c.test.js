// Try it a C function of an Arduino's sketch (#6592, #6541's phase 3b: core/try-c.js, core/try-c-build.js): the functions
// offered (scalar parameters and result: setup, loop and the others left out), the arguments typed, the sketch built by
// Silinx's avr-gcc (the real package, the tests' shared copy) with a caller in place of its setup() and loop(), the
// function called after the core's init(): its result (an int, an unsigned long, a float, a negative char, none), the
// globals and the pins it changed, its cycles, exactly; one that does not return; the refusals; the MCP's try_it.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { cFunctions, noFunction, parseArguments, tryCFunction } from '../core/try-c.js';
import { buildTryProgram } from '../core/try-c-build.js';
import { scratchEnv } from './server-helpers.js';

const was = process.env.SILINX_AVR_GCC_DIR;
process.env.SILINX_AVR_GCC_DIR = was ?? path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);
const { serverAvrGcc } = await import('../server/avr-gcc.js');

const INO = [
  'int count = 0;', 'long total;',
  'int add(int a, int b) { count++; digitalWrite(13, HIGH); return a + b; }',
  'unsigned long mul(unsigned long a, byte b) { total = a * b; return total; }',
  'float half(float x) { return x / 2; }',
  'char neg(char c) { return -c; }',
  'void led(bool on) { pinMode(12, OUTPUT); digitalWrite(12, on); }',
  'void forever(int n) { while (n) count++; }',
  'int *ptr(int *p) { return p; }',
  'void setup() { pinMode(13, OUTPUT); }', 'void loop() {}', ''].join('\n');
let gcc;
const tryIt = (fn, args, o = {}) => tryCFunction({ build: x => buildTryProgram(gcc, x), board: 'arduino-uno', files: { 'm.ino': INO }, main: 'm.ino', file: 'm.ino', fn, args, ...o });

before(async () => { gcc = await serverAvrGcc({ log: () => {} }); });
after(() => { if (was === undefined) delete process.env.SILINX_AVR_GCC_DIR; else process.env.SILINX_AVR_GCC_DIR = was; });

test('#6592 the functions offered: scalar parameters and result; setup, loop and a pointer\'s left out', () => {
  // (a static one: the caller's file cannot call it, and the reason says so, #11103)
  assert.deepEqual(cFunctions('static int s(int x) { return x; }\nint f(void) { return s(1); }\n', 'a.c').map(f => f.name), ['f']);
  assert.equal(noFunction('static int s(int x) { return x; }\n', 'a.c', 's'), 's is static: only a.c can call it, take its static off to try it');
  assert.deepEqual(cFunctions(INO, 'm.ino').map(f => [f.name, f.ret, f.params.map(p => p.type).join(' ')]),
    [['add', 'int', 'int int'], ['mul', 'unsigned long', 'unsigned long byte'], ['half', 'float', 'float'], ['neg', 'char', 'char'], ['led', 'void', 'bool'], ['forever', 'void', 'int']]);
  assert.deepEqual(parseArguments('3, -1, 0x10, 2.5, true'), { args: [3, -1, 16, 2.5, 1] });
  assert.deepEqual(parseArguments('3, x'), { error: 'x: an argument is a number (3, -1, 0x10, 2.5, true)' });
});

test('#6592 a function called: its result, the globals and the pins it changed, its cycles', { timeout: 300000 }, async () => {
  const add = await tryIt('add', [200, 100]);
  assert.deepEqual(add.lines, ['add(200, 100) returned 300 after 108 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: D13 z → 1.']);
  assert.deepEqual([add.result, add.returned, add.cycles], [300, true, 108]);
  assert.deepEqual((await tryIt('mul', [100000, 3])).lines, ['mul(100000, 3) returned 300000 after 61 cycle(s).', 'Globals changed: total 0 → 300000.', 'Pins changed: none.']);
  assert.equal((await tryIt('half', [5])).result, 2.5);
  assert.equal((await tryIt('neg', [5])).result, -5);
  const led = await tryIt('led', [1]);
  assert.equal(led.lines[0].replace(/\d+ cycle/, 'N cycle'), 'led(1) returned after N cycle(s).');
  assert.deepEqual(led.lines.slice(2), ['Pins changed: D12 z → 1.']);
  const f = await tryIt('forever', [1], { maxCycles: 2000 });
  assert.deepEqual([f.returned, f.lines[0]], [false, 'forever(1) did not return within 2000 cycles: stopped.']);
});

test('#6592 the refusals: no such function, the arguments\' count, a PIC24\'s C, a sketch that does not build', { timeout: 300000 }, async () => {
  assert.deepEqual(await tryIt('ptr', [1]), { error: 'no function \'ptr\' of scalar parameters in m.ino (its functions: add, mul, half, neg, led, forever)' });
  assert.deepEqual(await tryIt('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  assert.deepEqual(await tryIt('add', [1, 2], { board: 'explorer-1632' }), { error: 'a C function is tried on an Arduino\'s sketch (not explorer-1632)' });
  const bad = await tryCFunction({ build: x => buildTryProgram(gcc, x), board: 'arduino-uno', files: { 'm.ino': `${INO}\nint oops() { return nope; }\n` }, main: 'm.ino', file: 'm.ino', fn: 'add', args: [1, 2] });
  assert.match(bad.error, /^its program does not build: .*'nope' was not declared in this scope/);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-try-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6592 the MCP\'s try_it with a sketch\'s C function and its arguments', { timeout: 300000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  assert.equal((await call('new_project', { name: 'tc', board: 'arduino-uno' })).isError, false);
  await P.writeFile('tc', 'uno/m.ino', INO);
  // (a project not trusted, made by an assistant: tried all the same, its avr-gcc Silinx's in WebAssembly, in its sandbox,
  // as its Build and the bench's run build it, #7946, #9167: refused before)
  const said = ['add(200, 100) returned 300 after 108 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: D13 z → 1.'];
  const untrusted = await call('try_it', { project: 'tc', file: 'uno/m.ino', routine: 'add', arguments: [200, 100] });
  assert.equal(untrusted.isError, false, untrusted.content[0].text);
  assert.deepEqual(untrusted.content[0].text.split('\n'), said);
  await P.trustProject('tc');
  const r = await call('try_it', { project: 'tc', file: 'uno/m.ino', routine: 'add', arguments: [200, 100] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n'), said);
  assert.deepEqual([r.structuredContent.result, r.structuredContent.node], [300, 'uno']);
});
