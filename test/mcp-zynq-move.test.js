// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's move_function (#9246, server/mcp-zynq-move.js, core/zynq-pl-move.js), as the editor's Move Function to the PL and
// Move Function Back to the PS: regs-zynq's program with a function of its own, moved into the PL (its lines, its data, its
// warnings, the files written), the bench run and checked with it there, moved back, the program as it was; a version of the
// project kept before each; a refusal's words, no file changed by it (each step of it failing: test/device-take-back.test.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv, writeConfig } from './server-helpers.js';
import '../server/zynq-ps-spawn.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-zynq-move-'); await writeConfig({ mode: 'silinx' }); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const MAIN = 'zybo/ps/main.c', GCD = 'zybo/gcd.c', project = 'Mv';
const PROGRAM = `#include <stdint.h>
#define UART(a) (*(volatile uint32_t *)(0xE0001000u + (a)))
static void put(char c) { while (UART(0x2C) & 16u) { } UART(0x30) = (uint32_t)c; }
uint8_t gcd(uint8_t a, uint8_t b) {
  while (a != b) { if (a > b) a -= b; else b -= a; }
  return a;
}
int main(void) {
  UART(0) = 0x28; UART(4) = 0x20; UART(0x18) = 124; UART(0x34) = 6; UART(0) = 3; UART(0) = 0x14;
  put('A' + gcd(48, 36)); put('A' + gcd(35, 14)); put('\\n');
  return 0;
}
`;
const files = async () => Object.fromEntries(await Promise.all((await P.fileTree(project)).filter((f) => !f.startsWith('build/')).sort().map(async (f) => [f, String(await P.readFile(project, f))])));
const LOOP = `${MAIN}:5: Silinx HLS: the number of iterations of this loop is not known: its latency is unknown (#pragma HLS LOOP_TRIPCOUNT max=N in it gives the report a bound)`;

test('#9246 move_function: a function into the PL, the bench run with it, and back; a version kept before each; refusals change nothing', async () => {
  await ok('new_project_from_example', { example: 'regs-zynq', name: project });
  await P.writeFile(project, MAIN, PROGRAM);
  const run = async () => { const { data } = await ok('simulate', { project, time_ns: 1e6 }); return [data.warnings, data.errors, data.terminals]; };
  const inPs = await run(), was = await files();
  assert.deepEqual(inPs.slice(0, 2), [[], []]);
  assert.match(JSON.stringify(inPs[2]), /MH/);   // (gcd 12 and 7)

  // refused: its words, no file changed
  for (const [args, words] of [
    [{ function: 'put', to: 'pl' }, `${MAIN}:3: put `], [{ function: 'lcm', to: 'pl' }, `no function lcm in zybo's PS program (${MAIN})`],
    [{ function: 'gcd', to: 'ps' }, `${MAIN}: gcd is in the PS: nothing to move back`], [{ function: 'gcd', to: 'pl', device: 'b2' }, "no device 'b2' with a processing system on the bench (zybo)"],
  ]) {
    const r = await call('move_function', { project, ...args });
    assert.equal(r.isError, true);
    assert.ok(r.text.includes(words), r.text);
    assert.deepEqual(await files(), was);
  }

  const m = await ok('move_function', { project, function: 'gcd', to: 'pl' });
  assert.equal(m.text, `zybo: gcd moved into the PL: its C in ${GCD}, for Silinx HLS; in ${MAIN}, a driver of its registers at 0x43C10000\nWARNING: ${LOOP}`);
  const { untrusted, ...data } = m.data;
  assert.deepEqual(data, { project, device: 'zybo', function: 'gcd', to: 'pl', program: MAIN, source: GCD, warnings: [LOOP] });
  const now = await files();
  assert.deepEqual(Object.keys(now).filter((f) => now[f] !== was[f]), ['bench.circ.json', GCD, MAIN].sort());
  assert.equal(JSON.parse(now['bench.circ.json']).parts.find((p) => p.label === 'zybo').psFn, GCD);
  assert.deepEqual(await run(), inPs, 'the same results with it in the PL');
  assert.match((await call('move_function', { project, function: 'gcd', to: 'pl' })).text, /zybo\/ps\/main\.c: gcd is in the PL already/);

  // back: the program byte for byte, its HLS source gone, the bench as it was before the move
  const b = await ok('move_function', { project, function: 'gcd', to: 'ps' });
  assert.equal(b.text, `zybo: gcd moved back into the PS: its C in ${MAIN}, as ${GCD} had it; ${GCD} sent to the trash`);
  const end = await files();
  assert.deepEqual(Object.keys(end), Object.keys(was));
  for (const f of Object.keys(was)) if (f !== 'bench.circ.json') assert.equal(end[f], was[f], f);
  assert.deepEqual(JSON.parse(end['bench.circ.json']), JSON.parse(was['bench.circ.json']));
  assert.deepEqual(await run(), inPs);
  // (a version before each move, by its reason)
  const v = await ok('versions', { project, action: 'list' });
  assert.ok((v.text.match(/before a function moved to the PL or back/g) ?? []).length >= 2, v.text);
});

test('#9246 compare_function: both versions\' figures, the same from the PL, nothing written; its warnings; a refusal', async () => {
  const was = await files(), r = await ok('compare_function', { project, function: 'gcd' });
  const { untrusted, lines, ...data } = r.data;
  assert.equal(r.text.split('\n')[0], `zybo: gcd in the PS and in the PL, the same 2 calls of ${MAIN}`);
  assert.match(r.text, /steps of Silinx's C interpreter, not Cortex-A9 cycles[\s\S]+without the driver's register accesses[\s\S]+\n {2}the same results in both$/);
  assert.doesNotMatch(r.text, /WARNING|faster|speed/i);
  assert.deepEqual([data.device, data.function, data.source, data.calls, data.differences, data.warnings, data.pl.clockHz], ['zybo', 'gcd', GCD, 2, [], [], 50e6]);
  assert.deepEqual(await files(), was);
  await ok('move_function', { project, function: 'gcd', to: 'pl' });
  assert.equal((await ok('compare_function', { project, function: 'gcd' })).text, r.text);
  await ok('move_function', { project, function: 'gcd', to: 'ps' });
  const put = await call('compare_function', { project, function: 'put' });
  assert.equal(put.isError, true);
  assert.match(put.text, /^compare_function: zybo\/ps\/main\.c:3: put /);
});

test('#10440 move_function there and back on a bench saved before its Zybo Z7\'s Pmods\' pins moved: its mark added and its wire\'s end on the same pin, JE1, nothing else', async () => {
  const at = async () => JSON.parse(await P.readFile(project, 'bench.circ.json')), old = await at(), f = old.parts.find((p) => p.label === 'zybo');
  delete f.pinout;
  // (JE1 was at the part's own point; it is 5 to the right and 1 up: core/circuit-boards.js ZYBO_PMODS)
  old.wires = [{ id: 'w1', points: [[f.x, f.y], [f.x, f.y + 9]], color: 'blue' }];
  await P.writeFile(project, 'bench.circ.json', JSON.stringify(old, null, 2));
  await ok('move_function', { project, function: 'gcd', to: 'pl' });
  await ok('move_function', { project, function: 'gcd', to: 'ps' });
  const now = await at();
  assert.deepEqual(now, { ...old, parts: old.parts.map((p) => (p === f ? { ...p, pinout: 2 } : p)), wires: [{ ...old.wires[0], points: [[f.x + 5, f.y - 1], [f.x, f.y + 9]] }] });
});
