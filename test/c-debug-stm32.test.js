// An STM32's C program in a System's Simulate (#7068, after #7069's PIC24 and #6618's Arduino sketch): its firmware the
// .hex its Build made, its Build's ELF kept beside it (build/nodes/<id>/firmware.elf.b64) read when the run is made, if
// its loaded bytes are the .hex's (programDebug: its globals, its C lines; none with no ELF, another firmware or a source
// edited since); the MCP's simulate on a Nucleo-F401RE's project built by clang (as the browser edition builds it): a
// breakpoint on a C line, Step Out, Continue, the call stack by its functions; its globals and its registers in the VCD;
// no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { programDebug } from '../core/program-vars.js';
import { stm32HexDebug, stm32NodeDebug } from '../core/stm32-debug.js';
import { debugElfPath, elfText } from '../core/c-debug.js';
import { nodeStm32 } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';
import { clangRun } from './stm32-lib.mjs';
import { scratchEnv } from './server-helpers.js';

const MAIN = `#include "stm32.h"
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  for (;;) {
    bump(3);
    GPIOA->ODR ^= 1;
  }
}
`;
const NODE = { id: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', firmware: 'nucleo/nucleo.hex' };

/** The node's sources built by clang: { hex, elf }. */
async function build(texts) {
  const files = Object.keys(texts);
  const prog = nodeStm32(NODE, files);
  const r = await buildStm32Node(NODE, prog, async f => texts[f], clangRun);
  assert.equal(r.ok, true, r.error);
  return r;
}

test('#7068 programDebug: an STM32 node with C, its Build\'s ELF beside its .hex its variables and lines; none with no ELF or another firmware', async () => {
  const { hex, elf } = await build({ 'nucleo/main.c': MAIN });
  const stored = { 'nucleo/main.c': MAIN, [debugElfPath('nucleo')]: elfText(elf) };
  const read = async p => { if (!(p in stored)) throw new Error(`no ${p}`); return stored[p]; };
  const d = await programDebug(NODE, ['nucleo/main.c'], read, hex);
  assert.deepEqual([d.file, d.vars.map(v => [v.name, v.size]), d.code], ['nucleo/main.c', [['count', 4], ['flag', 1]], {}]);
  assert.deepEqual([...new Set(d.lines.map(l => l.line))].sort((a, b) => a - b), [5, 6, 7, 8, 9, 10, 11, 12]);
  assert.ok(d.lines.every(l => l.file === 'nucleo/main.c' && !(l.addr & 1)));
  assert.deepEqual(d.routines.filter(r => ['bump', 'main'].includes(r.name)).map(r => r.name).sort(), ['bump', 'main']);
  // (another firmware: none; the ELF missing: none)
  const other = await build({ 'nucleo/main.c': MAIN.replace('bump(3)', 'bump(5)') });
  assert.equal(await programDebug(NODE, ['nucleo/main.c'], read, other.hex), null);
  assert.equal(await stm32HexDebug(NODE, ['nucleo/main.c'], read, other.hex), null);
  delete stored[debugElfPath('nucleo')];
  assert.equal(await programDebug(NODE, ['nucleo/main.c'], read, hex), null);
});

test('#9232 another processor\'s ELF, its machine and its RAM given: read as an ARM\'s; with neither given, none', async () => {
  const { hex, elf } = await build({ 'nucleo/main.c': MAIN });
  const files = ['nucleo/main.c'], arm = stm32NodeDebug(NODE, files, elf), riscv = elf.slice();
  riscv[18] = 243;
  const cpu = { machine: 243, ram: [0x20000000, 0x20018000] }, read = bytes => async () => elfText(bytes);
  assert.deepEqual(stm32NodeDebug(NODE, files, riscv, cpu), arm);
  assert.deepEqual(await stm32HexDebug(NODE, files, read(riscv), hex, cpu), arm);
  assert.deepEqual([stm32NodeDebug(NODE, files, riscv), await stm32HexDebug(NODE, files, read(riscv), hex)], [null, null]);
  assert.deepEqual([stm32NodeDebug(NODE, files, elf, cpu), await stm32HexDebug(NODE, files, read(elf), hex, cpu)], [null, null]);
  // (its globals are those in its RAM)
  const elsewhere = stm32NodeDebug(NODE, files, riscv, { machine: 243, ram: [0x3fc80000, 0x3fce0000] });
  assert.deepEqual([elsewhere.vars, elsewhere.lines], [[], arm.lines]);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-stm32-c-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7068 the MCP: Simulate stops at a line of an STM32\'s C, Step Out, Continue, its call stack; its globals and registers in the VCD', { timeout: 180000 }, async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  const { readVcd } = await import('../core/vcd.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project', { name: 'sc', board: 'nucleo-f401re' })).isError, false);
  // (built as the browser edition's Build: its .hex, its ELF kept)
  await P.writeFile('sc', 'nucleo/main.c', MAIN);
  const { hex, elf } = await build({ 'nucleo/main.c': MAIN });
  await P.writeFile('sc', 'nucleo/nucleo.hex', hex);
  await P.writeFile('sc', debugElfPath('nucleo'), elfText(elf));
  assert.equal((await call('set_process_properties', { project: 'sc', simulation: { breakpoints: [{ file: 'nucleo/main.c', line: 5 }] } })).isError, false);
  const r = await call('simulate', { project: 'sc', time_ns: 1e6, debug: ['out', 'continue'] });
  assert.equal(r.isError, false, r.content[0].text);
  const said = r.content[0].text.split('\n').filter(l => /Call stack/.test(l)).map(l => l.replace(/^Simulate Bench: Call stack: /, ''));
  // (main called by Silinx's start-up, its Reset_Handler)
  assert.deepEqual(said, ['bump (nucleo/main.c:5) ← main (nucleo/main.c:11) ← Reset_Handler.', 'main (nucleo/main.c:12) ← Reset_Handler.',
    'bump (nucleo/main.c:5) ← main (nucleo/main.c:11) ← Reset_Handler.']);
  assert.deepEqual([r.structuredContent.warnings, r.structuredContent.errors], [[], []]);
  const sigs = readVcd(fs.readFileSync(path.join(P.projectDir('sc'), r.structuredContent.vcd), 'utf8')).signals;
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.vars.')), ['sc.nucleo.vars.count', 'sc.nucleo.vars.flag']);
  assert.deepEqual([...sigs.keys()].filter(k => k.includes('.regs.')).map(k => k.replace('sc.nucleo.regs.', '')),
    [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR', 'xPSR']);
});
