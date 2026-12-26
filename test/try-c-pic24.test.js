// Try it a C function of a PIC24 (#6652, #6541's phase 3: core/try-c-pic24.js, server/xc16-try.js): the caller made in
// place of the program's main(), XC16's commands (each unit with its main renamed, the caller, the link, the .hex), the
// function called on the emulated PIC24 from its entry to its return: its result (an int, a long, a negative char, a
// float, none), the globals and the pins it changed, its cycles, exactly; one that does not return; the refusals; built
// on the local server by XC16 (its stand-in: test/fixtures/xc16-stub, whose program is try-stub.mjs's: XC16 is not in the
// repository), its warnings said, a trusted project's only; the HTTP route the code editor calls, the MCP's try_it.
// With the real XC16 (this computer's, or its image: SILINX_TEST_COMPILERS, the ISE runner's nightly), the same C tried
// (skipped, said why, when there is none and none was asked for).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pic24Globals, pic24Harness, tryPic24Function } from '../core/try-c-pic24.js';
import { cFunctions } from '../core/try-c.js';
import { XC16_DEVICES, xc16Script, xc16TryCommands } from '../core/xc16-compile.js';
import { TRY_C, stubTryBuild, pic30Elf } from './fixtures/xc16-stub/try-stub.mjs';
import { scratchEnv, writeConfig, startApp, ROOT } from './server-helpers.js';
import { assertThere, compilersConfig, skipWithout } from './compilers-lib.mjs';
import { asAssembly } from './xc16-example-build.mjs';

const STUB = path.join(ROOT, 'test/fixtures/xc16-stub/v2.10/bin');
const WIN = process.platform === 'win32' ? 'the stand-in for XC16 is a script run by its #! line, not on Windows' : false;
const tryIt = (fn, args, o = {}) => tryPic24Function({ build: x => stubTryBuild(x.harness), board: 'explorer-1632', files: { 'main.c': TRY_C }, file: 'main.c', fn, args, ...o });

test('#6652 the caller in place of main(): the function called with its arguments typed, its result kept', () => {
  const [add, , , half, led] = cFunctions(TRY_C, 'main.c');
  assert.equal(pic24Harness(add, [200, -100.7]), ['// Silinx\'s Try it (#6652): the function called by XC16\'s start-up code\'s main(), the program\'s own not run',
    '#include <stdint.h>', '#include <stdbool.h>', 'int add(int a, int b);',
    'int main(void) { volatile int __silinx_r = add((int)(200L), (int)(-100L)); (void) __silinx_r; for (;;) ; }', ''].join('\n'));
  assert.match(pic24Harness(half, [2.5]), /volatile float __silinx_r = half\(\(float\)\(2\.5\)\);/);
  assert.match(pic24Harness(led, [1]), /^int main\(void\) \{ led\(\(bool\)\(1L\)\); for \(;;\) ; \}$/m);
});

test('#6652 XC16\'s commands: each unit with its main() renamed, the caller, the link as Compile Firmware\'s, the .hex; its script', () => {
  const device = XC16_DEVICES['explorer-1632'];
  const cmds = xc16TryCommands({ id: 'pic', device, units: ['src/main.c', 'src/delay.s'], harness: '__silinx_try.c', bin: '/x/bin', root: '/x' });
  const cc = ['-mcpu=24FJ1024GB610', '-omf=elf', '-O1', '-Wall', '-c'];
  assert.deepEqual(cmds, [
    ['/x/bin/xc16-gcc', [...cc, '-Dmain=__silinx_user_main', '-o', 'out/u0.o', 'src/main.c']],
    ['/x/bin/xc16-gcc', [...cc, '-Dmain=__silinx_user_main', '-o', 'out/u1.o', 'src/delay.s']],
    ['/x/bin/xc16-gcc', [...cc, '-o', 'out/try.o', '__silinx_try.c']],
    ['/x/bin/xc16-gcc', ['-mcpu=24FJ1024GB610', '-omf=elf', '-o', 'out/pic.elf', 'out/u0.o', 'out/u1.o', 'out/try.o', '-T', '/x/support/PIC24F/gld/p24FJ1024GB610.gld', '-Wl,--heap=512,-Map=out/pic.map']],
    ['/x/bin/xc16-bin2hex', ['out/pic.elf', '-a', '-omf=elf']],
  ]);
  const sh = xc16Script({ id: 'pic', device, units: ['src/main.c'], harness: '__silinx_try.c', commands: xc16TryCommands }).split('\n');
  assert.deepEqual(sh.slice(9), [
    '"$XC16_BIN/xc16-gcc" -mcpu=24FJ1024GB610 -omf=elf -O1 -Wall -c -Dmain=__silinx_user_main -o out/u0.o src/main.c || exit $?',
    '"$XC16_BIN/xc16-gcc" -mcpu=24FJ1024GB610 -omf=elf -O1 -Wall -c -o out/try.o __silinx_try.c || exit $?',
    '"$XC16_BIN/xc16-gcc" -mcpu=24FJ1024GB610 -omf=elf -o out/pic.elf out/u0.o out/try.o -T "$XC16_ROOT/support/PIC24F/gld/p24FJ1024GB610.gld" -Wl,--heap=512,-Map=out/pic.map || exit $?',
    '"$XC16_BIN/xc16-bin2hex" out/pic.elf -a -omf=elf', '']);
  // (Compile Firmware's script as it was: its link, then its .hex)
  assert.deepEqual(xc16Script({ id: 'pic', device, units: ['src/main.c'] }).split('\n').slice(9), [
    '"$XC16_BIN/xc16-gcc" -mcpu=24FJ1024GB610 -omf=elf -O1 -g -Wall -o out/pic.elf src/main.c -T "$XC16_ROOT/support/PIC24F/gld/p24FJ1024GB610.gld" -Wl,--heap=512,-Map=out/pic.map || exit $?',
    '"$XC16_BIN/xc16-bin2hex" out/pic.elf -a -omf=elf', '']);
});

test('#6652 the globals: the ELF\'s objects of data memory, their C names; a function\'s, a program section\'s, a long long\'s left out', () => {
  const elf = pic30Elf([{ name: '_count', value: 0x800, size: 2, type: 1, section: 2 }, { name: '_add', value: 0x20a, size: 0, type: 2, section: 1 },
    { name: '_table', value: 0x900, size: 2, type: 1, section: 1 }, { name: '_big', value: 0x802, size: 8, type: 1, section: 2 }, { name: '__heap', value: 0x810, size: 2, type: 1, section: 2 }]);
  assert.deepEqual(pic24Globals(elf), [{ name: 'count', addr: 0x800, size: 2 }]);
});

test('#6652 a function called: its result (int, long, negative char, float, none), the globals and the pins it changed, its cycles', async () => {
  const add = await tryIt('add', [200, 100]);
  assert.deepEqual(add.lines, ['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.']);
  assert.deepEqual([add.name, add.result, add.returned, add.cycles, add.globals, add.pins, add.warnings], ['add', 300, true, 5, [{ name: 'count', before: 0, after: 1 }], [], []]);
  assert.deepEqual((await tryIt('sum', [100000, -3])).lines, ['sum(100000, -3) returned 99997 after 7 cycle(s).', 'Globals changed: total 0 → 99997.', 'Pins changed: none.']);
  assert.equal((await tryIt('neg', [5])).result, -5);
  assert.equal((await tryIt('half', [5])).result, 2.5);
  assert.deepEqual((await tryIt('led', [1])).lines, ['led(1) returned after 7 cycle(s).', 'Globals changed: none.', 'Pins changed: RA2 z → 1.']);
  const f = await tryIt('forever', [1], { maxCycles: 2000 });
  assert.deepEqual([f.returned, f.result, f.lines[0]], [false, null, 'forever(1) did not return within 2000 cycles: stopped.']);
});

test('#6652 the refusals: not a PIC24\'s, no such function, the arguments\' count, a program that does not build, a function left out', async () => {
  assert.deepEqual(await tryIt('add', [1, 2], { board: 'arduino-uno' }), { error: 'a C function of XC16\'s is tried on a PIC24\'s or a dsPIC33\'s device (not arduino-uno)' });
  assert.deepEqual(await tryIt('ptr', [1]), { error: 'no function \'ptr\' of scalar parameters in main.c (its functions: add, sum, neg, half, led, forever)' });
  assert.deepEqual(await tryIt('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  assert.deepEqual(await tryIt('add', [1, 2], { build: () => ({ ok: false, log: 'ERROR: pic/main.c:3:5: \'nope\' undeclared\nWARNING: pic/main.c:2:1: unused' }) }),
    { error: 'its program does not build: ERROR: pic/main.c:3:5: \'nope\' undeclared' });
  assert.deepEqual(await tryIt('add', [1, 2], { build: x => ({ ...stubTryBuild(x.harness), elf: pic30Elf([]) }) }), { error: 'add: not in its program (inlined or left out by the linker)' });
});

// ---- on the local server: XC16's stand-in, the HTTP route, the MCP -----------------------------------------------------

let tmp, P;
before(async () => { tmp = await scratchEnv('silinx-try-pic24-'); await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } }); P = await import('../server/projects.js'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));
let made = 0;
async function project(main = TRY_C) {
  const name = `tp${++made}`;
  await P.createProject({ name, template: 'uart-fpga-pic24' });
  await asAssembly(P, name, 'uart-fpga-pic24', 'lcd_uart');   // (its program as these tests knew it: in assembly, #7898)
  await P.writeFile(name, 'pic/main.c', main);
  return name;
}

test('#6652 on the local server: built by XC16 in build/nodes/pic/try/ (the firmware\'s left), the editor\'s text, its warnings', { skip: WIN }, async () => {
  const { tryPic24 } = await import('../server/xc16-try.js');
  const name = await project();
  const r = await tryPic24(name, { file: 'pic/main.c', fn: 'add', args: [2, 3] });
  assert.deepEqual([r.node, r.lines, r.warnings], ['pic', ['add(2, 3) returned 5 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.'], []]);
  const dir = path.join(P.projectDir(name), 'build/nodes/pic/try');
  const runs = fs.readFileSync(path.join(dir, 'xc16-gcc.runs'), 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual(runs.map(a => a.slice(-1)[0]), ['src/main.c', '__silinx_try.c', '-Wl,--heap=512,-Map=out/pic.map']);
  assert.match(fs.readFileSync(path.join(dir, '__silinx_try.c'), 'utf8'), /add\(\(int\)\(2L\), \(int\)\(3L\)\)/);
  assert.equal(fs.existsSync(path.join(P.projectDir(name), 'build/nodes/pic/firmware')), false);
  // (the editor's text, not saved: its warning said by the project's file and line)
  const w = await tryPic24(name, { file: 'pic/main.c', fn: 'neg', args: [7], text: `#warning check me\n${TRY_C}` });
  assert.deepEqual([w.result, w.warnings], [-7, ['WARNING: pic/main.c:1:2: #warning check me']]);
  assert.equal(fs.readFileSync(path.join(P.projectDir(name), 'pic/main.c'), 'utf8'), TRY_C);
});

test('#6652 the server\'s refusals: an error of XC16, not a .c, no PIC24 node, no XC16', { skip: WIN }, async () => {
  const { tryPic24 } = await import('../server/xc16-try.js');
  const name = await project(`${TRY_C}#error not yet\n`);
  assert.deepEqual(await tryPic24(name, { file: 'pic/main.c', fn: 'add', args: [1, 2] }), { node: 'pic', error: 'its program does not build: ERROR: pic/main.c:13:2: #error not yet' });
  await assert.rejects(tryPic24(name, { file: 'pic/lcd_uart.asm', fn: 'add', args: [] }), { status: 400, message: 'pic/lcd_uart.asm: a function is tried in its C (a .c file)' });
  await assert.rejects(tryPic24(name, { file: 'fpga/uart.vhd', fn: 'add', args: [] }), { status: 400, message: 'fpga/uart.vhd is in no PIC24\'s nor dsPIC33\'s folder of the project \'' + name + '\'' });
  const none = { available: false, reason: 'no XC16 installed here' };
  await assert.rejects(tryPic24(name, { file: 'pic/main.c', fn: 'add', args: [1, 2], tool: none }), { status: 400, message: 'Try it a PIC24\'s or a dsPIC33\'s C needs XC16 on the local server or the ISE machine: no XC16 installed here' });
});

test('#6652 the code editor\'s route: POST /projects/:p/try-c, its body checked', { skip: WIN }, async () => {
  const name = await project();
  const app = await startApp();
  try {
    const r = await app.call('POST', `/projects/${name}/try-c`, { file: 'pic/main.c', fn: 'sum', args: [1, 2], text: TRY_C });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.deepEqual([r.body.result, r.body.lines[0]], [3, 'sum(1, 2) returned 3 after 7 cycle(s).']);
    const bad = await app.call('POST', `/projects/${name}/try-c`, { file: 'pic/main.c', fn: 'sum', args: ['1'] });
    assert.equal(bad.status, 400);
  } finally { await app.close(); }
});

test('#6652 the MCP\'s try_it with a PIC24\'s C function: a trusted project\'s, its lines', { skip: WIN }, async () => {
  const { handle } = await import('../server/mcp.js');
  let id = 0;
  const call = async (n, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: n, arguments: args } })).result;
  await call('tool_sets', { enable: ['verify'] });
  assert.equal((await call('new_project_from_example', { example: 'uart-fpga-pic24', name: 'tpm' })).isError, false);
  await asAssembly(P, 'tpm', 'uart-fpga-pic24', 'lcd_uart');
  await P.writeFile('tpm', 'pic/main.c', `#warning check me\n${TRY_C}`);
  const no = await call('try_it', { project: 'tpm', file: 'pic/main.c', routine: 'add', arguments: [200, 100] });
  assert.equal(no.isError, true);
  assert.equal(no.content[0].text, 'try_it: project \'tpm\' was made through the MCP server (by an assistant): XC16 runs only once you trust it (Trust Project, in the console when the project opens)');
  await P.trustProject('tpm');
  const r = await call('try_it', { project: 'tpm', file: 'pic/main.c', routine: 'add', arguments: [200, 100] });
  assert.equal(r.isError, false, r.content[0].text);
  assert.deepEqual(r.content[0].text.split('\n'), ['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.', 'WARNING: pic/main.c:1:2: #warning check me']);
  assert.deepEqual([r.structuredContent.result, r.structuredContent.node, r.structuredContent.cycles], [300, 'pic', 5]);
  const wrong = await call('try_it', { project: 'tpm', file: 'pic/main.c', routine: 'add', arguments: [1] });
  assert.deepEqual([wrong.isError, wrong.content[0].text], [true, 'try_it: add takes 2 argument(s) (int a, int b), not 1']);
});

// ---- the real XC16: this computer's, or its image (SILINX_TEST_COMPILERS, test/compilers-lib.mjs) -----------------------

const REAL = WIN ? { available: false, reason: WIN } : await (await import('../server/xc16-compile.js')).detectXc16({ mode: 'silinx', ...compilersConfig() });

test('#6652 the real XC16: the same C\'s functions tried, no warning; their results, globals, pins and cycles (XC16 2.10\'s -O1 code)', { skip: WIN || skipWithout(REAL, 'XC16'), timeout: 600000 }, async () => {
  assertThere(REAL, 'XC16');
  const { tryPic24 } = await import('../server/xc16-try.js');
  await writeConfig({ mode: 'silinx', ...compilersConfig() });
  try {
    const name = await project();
    const t = (fn, args) => tryPic24(name, { file: 'pic/main.c', fn, args, tool: REAL });
    const add = await t('add', [200, 100]);
    assert.deepEqual([add.lines, add.warnings], [['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.'], []]);
    assert.deepEqual((await t('sum', [100000, -3])).lines, ['sum(100000, -3) returned 99997 after 7 cycle(s).', 'Globals changed: total 0 → 99997.', 'Pins changed: none.']);
    assert.deepEqual([(await t('neg', [5])).result, (await t('half', [5])).result], [-5, 2.5]);
    assert.deepEqual((await t('led', [1])).lines, ['led(1) returned after 11 cycle(s).', 'Globals changed: none.', 'Pins changed: RA2 z → 1.']);
  } finally { await writeConfig({ mode: 'silinx', paths: { xc16: STUB }, xc16: { mode: 'local' } }); }
});

// #9167: an untrusted project's PIC24 C function waits for trust only when Microchip's XC16 of this computer would build it
// (as its Build: nativeRefusal, #7946); Silinx's XC16 in WebAssembly, in its sandbox, gets past the gate (here to its
// own refusal, not there)
test('#9167 Try it a PIC24\'s C on an untrusted project: refused for this computer\'s XC16 only, as its Build', { skip: WIN }, async () => {
  const { handle } = await import('../server/mcp.js');
  const { tryPic24 } = await import('../server/xc16-try.js');
  let id = 0;
  const call = async (n, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name: n, arguments: args } })).result;
  assert.equal((await call('new_project_from_example', { example: 'uart-fpga-pic24', name: 'tpu' })).isError, false);
  await asAssembly(P, 'tpu', 'uart-fpga-pic24', 'lcd_uart');
  await P.writeFile('tpu', 'pic/main.c', TRY_C);
  const args = { file: 'pic/main.c', fn: 'add', args: [1, 2] };
  await assert.rejects(tryPic24('tpu', { ...args, tool: { available: true, via: 'local', bin: STUB } }),
    { status: 403, message: 'project \'tpu\' was made through the MCP server (by an assistant): XC16 runs only once you trust it (Trust Project, in the console when the project opens)' });
  await assert.rejects(tryPic24('tpu', { ...args, tool: { available: false, via: 'silinx', reason: 'not kept yet' } }),
    { status: 400, message: 'Try it a PIC24\'s or a dsPIC33\'s C needs XC16 on the local server or the ISE machine: not kept yet' });
});
