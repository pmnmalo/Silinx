// A function of a Zynq's PS program moved into the PL and back in its project (#9246, step 3: core/zynq-pl-move.js over the
// server's store): a device beside a terminal (regs-zynq) and one alone; the program, its HLS source and the bench written, no
// other file changed; moved back with no edit, every file as before, byte for byte (the bench by what it holds), with one in the HLS source, the edit in the
// program; the bench's run the same before, with it in the PL and after. Every refusal's exact words, nothing written by one.
// functionAt and functionPlace: the function on a line of the program, its driver's comments its own.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import '../server/zynq-ps-spawn.js';
import { functionAt, functionPlace, moveToPl } from '../core/zynq-partition.js';
import { moveFunction } from '../core/zynq-pl-move.js';
import { zynqBoardsSaid } from '../core/zynq-ps.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-zynq-pl-move-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const BENCH = 'bench.circ.json', MAIN = 'zybo/ps/main.c', GCD = 'zybo/gcd.c';
const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.content[0].text); return r; };

const PROGRAM = `#include <stdint.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
#define STEP 1

static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }

/* the greatest common divisor */
uint8_t gcd(uint8_t a, uint8_t b) {
  while (a != b) { if (a > b) a -= b; else b -= a; }   // Euclid's
  return a;
}
uint8_t inc(uint8_t a) { return a + STEP; }
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14;
  put('A' + gcd(48, 36)); put('A' + gcd(35, 14)); put('A' + inc(1)); put('\\n');
  return 0;
}
`;
// (the bench by what it holds: a command writes its keys in Silinx's order)
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x));
const texts = async (name) => Object.fromEntries(await Promise.all((await P.fileTree(name)).filter((f) => !f.startsWith('build/')).map(async (f) => { const t = await P.readFile(name, f); return [f, f === BENCH ? canon(JSON.parse(t)) : t]; })));
const psFn = async (name) => JSON.parse(await P.readFile(name, BENCH)).parts.find((p) => p.label === 'zybo').psFn;
async function project(name, program = PROGRAM) {
  await ok('new_project_from_example', { example: 'regs-zynq', name });
  await P.writeFile(name, MAIN, program);
  return texts(name);
}
const run = async (name) => { const data = (await ok('simulate', { project: name, time_ns: 1e6 })).structuredContent; return [data.warnings, data.errors, data.terminals]; };
const LOOP = `${MAIN}:9: Silinx HLS: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)`;

test('#9246 functionAt, functionPlace: the function of a line, its driver\'s comments its own; none on another line', () => {
  const at = (t) => t.split('\n').map((_, i) => { const f = functionAt(t, i + 1); return f && `${f.name}${f.pl ? ' in the PL' : ''}`; });
  assert.deepEqual(at(PROGRAM), [null, null, null, null, 'put', null, null, 'gcd', 'gcd', 'gcd', 'gcd', 'inc', ...Array(5).fill('main'), null]);
  const m = moveToPl(PROGRAM, 'gcd').program, lines = m.split('\n'), first = lines.findIndex((l) => l.startsWith('/* silinx:pl gcd:')), last = lines.findIndex((l) => l === '/* silinx:pl gcd end */');
  assert.deepEqual(at(m).slice(first - 1, last + 2), [null, ...Array(last - first + 1).fill('gcd in the PL'), 'inc']);
  assert.deepEqual(['gcd', 'inc', 'lcm'].map((f) => functionPlace(m, f)), ['pl', 'ps', null]);
});

test('#9246 moved into the PL and back: the files written, no other; the bench\'s run the same; back with no edit, byte for byte', async () => {
  const was = await project('a'), ran = [[], [], { term: 'MHC\n' }];
  assert.deepEqual(await run('a'), ran);
  const r = await moveFunction(P, 'a', { fn: 'gcd', to: 'pl' });
  assert.deepEqual(r, { device: 'zybo', function: 'gcd', to: 'pl', program: MAIN, source: GCD, warnings: [LOOP],
    lines: ['zybo: gcd moved into the PL: its C in zybo/gcd.c, for Silinx HLS; in zybo/ps/main.c, a driver of its registers at 0x43C10000'] });
  const now = await texts('a');
  assert.deepEqual(Object.keys({ ...was, ...now }).filter((f) => was[f] !== now[f]).sort(), [BENCH, GCD, MAIN]);
  assert.equal(await psFn('a'), GCD);
  assert.deepEqual(await run('a'), ran);
  const b = await moveFunction(P, 'a', { fn: 'gcd', to: 'ps' });
  assert.deepEqual(b, { device: 'zybo', function: 'gcd', to: 'ps', program: MAIN, source: GCD, warnings: [],
    lines: ['zybo: gcd moved back into the PS: its C in zybo/ps/main.c, as zybo/gcd.c had it; zybo/gcd.c sent to the trash'] });
  assert.deepEqual(await texts('a'), was);
  assert.deepEqual(await run('a'), ran);
});

test('#9246 the HLS source edited, moved back: the edit in the program; a second function refused while one is in the PL, moved after', async () => {
  await project('b');
  await moveFunction(P, 'b', { fn: 'gcd', to: 'pl', device: 'ZYBO', file: MAIN });
  const refused = async (args, message) => { const at = await texts('b'); await assert.rejects(moveFunction(P, 'b', args), { message }); assert.deepEqual(await texts('b'), at); };
  await refused({ fn: 'inc', to: 'pl' }, 'zybo: its program\'s function gcd is in the PL (zybo/gcd.c): one function a device, for now; move it back first');
  await refused({ fn: 'inc', to: 'ps' }, 'zybo/ps/main.c: inc is in the PS: nothing to move back');
  const hls = await P.readFile('b', GCD);
  await P.writeFile('b', GCD, hls.replace('return a;', 'return a + 1;'));
  await moveFunction(P, 'b', { fn: 'gcd', to: 'ps' });
  assert.equal(await P.readFile('b', MAIN), PROGRAM.replace('  return a;', '  return a + 1;'));
  assert.deepEqual([await psFn('b'), (await P.fileTree('b')).includes(GCD)], [undefined, false]);
  await moveFunction(P, 'b', { fn: 'inc', to: 'pl' });
  assert.equal(await psFn('b'), 'zybo/inc.c');
});

test('#9246 what is refused, each with its words, nothing written', async () => {
  await project('c', PROGRAM.replace('int main', 'uint32_t bad(uint32_t *p) { return *p; }\nuint8_t counter(uint8_t a) { return a; }\nint main'));
  const refused = async (args, message) => { const at = await texts('c'); await assert.rejects(moveFunction(P, 'c', args), { message }); assert.deepEqual(await texts('c'), at); };
  await refused({ fn: 'lcm', to: 'pl' }, 'no function lcm in zybo\'s PS program (zybo/ps/main.c)');
  await refused({ fn: 'gcd', to: 'pl', device: 'b2' }, 'no device \'b2\' with a processing system on the bench (zybo)');
  await refused({ fn: 'gcd', to: 'pl', file: 'zybo/counter.vhd' }, 'zybo/counter.vhd is no C file of zybo\'s PS program (zybo/ps/main.c)');
  await refused({ fn: 'main', to: 'pl' }, 'zybo/ps/main.c:15: main is the program itself: it stays in the PS');
  await refused({ fn: 'bad', to: 'pl' }, 'zybo/ps/main.c:13: bad takes \'p\', a pointer: only integers of 8 to 64 bits by value are moved\nzybo/ps/main.c:13: bad uses a pointer: the PL does not reach the program\'s memory');
  await refused({ fn: 'counter', to: 'pl' }, 'zybo: the function counter in the PL makes a module counter, the name of the device\'s own: rename one of them');
  await P.writeFile('c', 'zybo/helper.v', 'module gcd_core(input wire a, output wire b); assign b = a; endmodule\n');
  await refused({ fn: 'gcd', to: 'pl' }, 'the function gcd in the PL makes a module gcd_core, which the project has already (zybo/helper.v): rename one of them');
  await P.deleteFile('c', 'zybo/helper.v');
  await P.writeFile('c', GCD, 'int f(int a) { return a; }\n');
  await refused({ fn: 'gcd', to: 'pl' }, 'zybo/gcd.c is in the project already: the function\'s HLS source would be written there');
  await P.deleteFile('c', GCD);
  await moveFunction(P, 'c', { fn: 'gcd', to: 'pl' });
  await refused({ fn: 'gcd', to: 'pl' }, `${MAIN}: gcd is in the PL already`);
  await P.deleteFile('c', GCD);
  await refused({ fn: 'gcd', to: 'ps' }, 'zybo: no HLS source zybo/gcd.c in the project: gcd\'s C is there, not in zybo/ps/main.c');
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'g' });
  await assert.rejects(moveFunction(P, 'g', { fn: 'f', to: 'pl' }), { message: `the project has no device with a processing system (a Zynq board's: ${zynqBoardsSaid()})` });
});

test('#9246 a Zynq device alone on its project\'s bench: moved and moved back, its setting on its part, none in silinx.json', async () => {
  await project('one');
  const b = JSON.parse(await P.readFile('one', BENCH));
  b.parts = b.parts.filter((p) => p.type !== 'terminal');
  delete b.cables;
  await P.writeFile('one', BENCH, JSON.stringify(b, null, 2));
  const was = await texts('one');
  await moveFunction(P, 'one', { fn: 'gcd', to: 'pl' });
  assert.equal(await psFn('one'), GCD);
  assert.equal('psFn' in JSON.parse(await P.readFile('one', 'silinx.json')), false);
  assert.equal((await P.readProject('one')).psFn, GCD);
  await moveFunction(P, 'one', { fn: 'gcd', to: 'ps' });
  assert.equal(await P.readFile('one', MAIN), was[MAIN]);
  assert.equal(await psFn('one'), undefined);
});

test('#9246 the same on the PYNQ-Z1: the function moved into its PL and back, the bench\'s run the same, the files as before', async () => {
  await project('pynq');
  await ok('change_device', { project: 'pynq', device: 'zybo', board: 'pynq-z1' });
  await P.writeFile('pynq', MAIN, PROGRAM.replace('0xE0001000u', '0xE0000000u'));   // (its USB serial port on the PS's UART0)
  const was = await texts('pynq'), ran = [[], [], { term: 'MHC\n' }];
  assert.deepEqual(await run('pynq'), ran);
  const r = await moveFunction(P, 'pynq', { fn: 'gcd', to: 'pl' });
  assert.deepEqual([r.lines, r.warnings], [['zybo: gcd moved into the PL: its C in zybo/gcd.c, for Silinx HLS; in zybo/ps/main.c, a driver of its registers at 0x43C10000'], [LOOP]]);
  assert.deepEqual(await run('pynq'), ran);
  await moveFunction(P, 'pynq', { fn: 'gcd', to: 'ps' });
  assert.deepEqual(await texts('pynq'), was);
});
