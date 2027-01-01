// Try it a C function of a PIC32 (#11103): the program built by @silinx/mips-gcc with a caller in place of its main(), run on
// silinx-pic24's PIC32MX to the function's entry and its return: its result as GCC returns it (v0, v1:v0 for a double, each
// against JavaScript's arithmetic), the globals and the pins it changed, its cycles, the compiler's warning; a function that
// does not return, stopped; the errors; the MCP's try_it with a project's file, no trust asked.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import './mips-gcc-lib.mjs';
import { buildPic32Try, tryPic32Function } from '../core/try-c-pic32.js';

const tmp = await scratchEnv('silinx-try-c-pic32-');
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { serverMipsGcc } = await import('../server/mips-gcc.js');
const { handle } = await import('../server/mcp.js');
const { call, ok } = mcpTools(handle);

const C = `#warning check me
#include <xc.h>
#include <stdint.h>
volatile unsigned total;
uint8_t hits;
int add(int a, int b) { total += a; hits++; return a + b; }
signed char low(int x) { return x; }
char plain(int x) { return x; }
uint16_t half(uint16_t x) { return x + 1; }
float sq(float x) { return x * x; }
double third(double x) { return x / 3; }
int depth(int n) { return n ? depth(n - 1) + n : hits; }
void led(int on) {
  DDPCONbits.JTAGEN = 0;
  TRISACLR = 1;
  if (on) LATASET = 1; else LATACLR = 1;
}
void forever(void) { for (;;) hits++; }
void sleepy(void) { __asm__ volatile ("wait"); }
static int hidden(int x) { return x * 2; }
int main(void) { for (;;) add(1, hidden(2)); }
`;
const RUN = { timeout: 300000 };
async function tried(fn, args, more = {}, text = C) {
  const gcc = await serverMipsGcc(), files = { 'main.c': text };
  return tryPic32Function({ build: o => buildPic32Try(gcc, { files, device: 'pic32mx360f512l', harness: o.harness, dir: 'pic32/' }), files, file: 'main.c', fn, args, ...more });
}

test('#11103 its result by its type, against JavaScript\'s; the globals it changed, its warning, its cycles', RUN, async () => {
  const r = await tried('add', [40000, 2]);
  assert.deepEqual([r.name, r.returned, r.result, r.globals, r.pins, r.warnings], ['add', true, 40002, [{ name: 'total', before: 0, after: 40000 }, { name: 'hits', before: 0, after: 1 }].sort((a, b) => r.globals.findIndex((g) => g.name === a.name) - r.globals.findIndex((g) => g.name === b.name)), [], ['WARNING: pic32/main.c:1:2: #warning check me [-Wcpp]']]);
  assert.ok(r.cycles > 4 && r.cycles < 60, String(r.cycles));
  assert.equal(r.lines[0], `add(40000, 2) returned 40002 after ${r.cycles} cycle(s).`);
  for (const [fn, args, want] of [['add', [-7, 2], -5], ['low', [200], 200 - 256], ['plain', [200], 200 - 256], ['half', [65535], 0], ['sq', [1.5], 2.25], ['third', [1], 1 / 3], ['depth', [10], 55]]) {
    const x = await tried(fn, args);
    assert.deepEqual([x.returned, x.result], [true, want], fn);
  }
});

test('#11103 the pin it changed; a function that does not return stopped at the limit; the errors', RUN, async () => {
  const on = await tried('led', [1]);
  assert.deepEqual([on.returned, on.result, on.pins, on.globals, on.warnings.length], [true, null, [{ pin: 'RA0', before: null, after: 1 }], [], 1]);
  const f = await tried('forever', [], { maxCycles: 5000 });
  assert.equal(f.returned, false);
  assert.match(f.lines[0], /^forever\(\) did not return within \d+ cycles: stopped\.$/);
  // (WAIT with no interrupt to end it: no further than the limit)
  const w = await tried('sleepy', [], { maxCycles: 20000 });
  assert.deepEqual([w.returned, w.cycles], [false, 20001]);
  assert.deepEqual(await tried('hidden', [2]), { error: 'hidden is static: only main.c can call it, take its static off to try it' });
  assert.deepEqual(await tried('nope', []), { error: 'no function \'nope\' of scalar parameters in main.c (its functions: add, low, plain, half, sq, third, depth, led, forever, sleepy)' });
  assert.deepEqual(await tried('add', [1]), { error: 'add takes 2 argument(s) (int a, int b), not 1' });
  assert.match((await tried('add', [1, 2], {}, C.replace('return a + b', 'return a + z'))).error, /^its program does not build: ERROR: pic32\/main\.c:6:\d+: 'z' undeclared/);
});

test('#11103 the C function of a program whose main is in assembly, a .s or a .S', RUN, async () => {
  const gcc = await serverMipsGcc();
  const main = '/* main */\n    .text\n    .global main\n    .ent main\nmain: b main   # main\n    .end main\n    .data\n    .asciz "main"\n';
  for (const f of ['main.s', 'main.S']) {
    const files = { [f]: f === 'main.S' ? main.replace(/#.*/g, '') : main, 'b.c': 'int inc(int x) { return x + 1; }\n' };
    const r = await tryPic32Function({ build: o => buildPic32Try(gcc, { files, device: 'pic32mx360f512l', harness: o.harness, dir: 'pic32/' }), files, file: 'b.c', fn: 'inc', args: [2] });
    assert.deepEqual([r.error, r.result, r.warnings], [undefined, 3, []], f);
  }
});

test('#11103 the MCP\'s try_it with a PIC32\'s .c: the same lines, no warning; its errors', RUN, async () => {
  await ok('new_project', { name: 'p', start: 'single', board: 'explorer-1632-pic32' });
  const text = C.replace('#warning check me\n', '');
  await ok('write_file', { project: 'p', path: 'pic32/main.c', text });
  const r = await ok('try_it', { project: 'p', file: 'pic32/main.c', routine: 'add', arguments: [3, 4] });
  assert.deepEqual([r.data.result, r.data.warnings, r.data.node], [7, [], 'pic32']);
  assert.match(r.text, /^add\(3, 4\) returned 7 after \d+ cycle\(s\)\.\nGlobals changed: /);
  const no = await call('try_it', { project: 'p', file: 'pic32/main.c', routine: 'nope' });
  assert.equal(no.isError, true);
  assert.match(no.text, /no function 'nope' of scalar parameters in main\.c/);
});
