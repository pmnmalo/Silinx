// The MCP on the Black Pill (#10122, server/mcp-processor.js): list_devices names it among the processor boards, of the type
// stm32; circuit_parts its part's pins; new_project of it (a single device project of its node, blackpill, its starter in C on
// its LED), checked; its firmware built by its Build and tried with no warning: PC13 toggled every half second; its KEY
// pressed by try_it, read by a program with the pin's pull-up; a Blue Pill's example on it refused, its own named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { clangRun } from './stm32-lib.mjs';
import { nodeStm32 } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-blackpill-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);
const BOARD = 'blackpill';
// (its firmware built here by clang, as the browser edition does, whatever this computer has)
async function build(project) {
  const node = { id: BOARD, kind: 'mcu', board: BOARD, firmware: `${BOARD}/build/${BOARD}.hex` };
  const r = await buildStm32Node(node, nodeStm32(node, await P.fileTree(project)), (f) => P.readFile(project, f), clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  await P.writeFile(project, node.firmware, r.hex);
}
const state = async (ms, controls = []) => {
  const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  return s.data.boards[BOARD];
};

test('#10122 list_devices and circuit_parts: the Black Pill, of the type stm32, its pins', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'stm32');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  blackpill: Black Pill (STM32F411CE)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['PB12', 'PA0', 'PC13', 'PB10', '3V3', '5V'].filter((n) => !p.text.includes(n)), []);
});

test('#10122 new_project: its node and its starter in C, checked; built and tried, its LED\'s pin 1 then 0; its KEY pressed; no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'BK1', name: BOARD, kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: BOARD, system: 'bench.circ.json', firmware: 'blackpill/build/blackpill.hex', trusted: false });
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the Black Pill (STM32F411CE)');
  await build('x');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  assert.deepEqual([(await state(300)).pins.PC13, (await state(800)).pins.PC13], [1, 0]);
  await ok('write_file', { project: 'x', path: 'blackpill/main.c', text: '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->PUPDR |= 1UL;\n'
    + '  GPIOC->MODER |= 1UL << 26;\n  for (;;) GPIOC->BSRR = (GPIOA->IDR & 1UL) ? 1UL << 13 : 1UL << 29;\n}\n' });
  await build('x');
  assert.deepEqual([(await state(20)).pins.PC13, (await state(20, [{ node: BOARD, control: 'KEY', on: true, at_ns: 5e6 }])).pins.PC13], [1, 0]);
});

test('#10122 new_project_from_example: a Blue Pill\'s on it refused, its own named; its own made for it', async () => {
  const no = await call('new_project_from_example', { name: 'n1', example: 'blinky-bluepill', board: BOARD });
  assert.deepEqual([no.isError, no.text], [true, 'new_project_from_example: board: blinky-bluepill is wired to the Blue Pill\'s pins, not the Black Pill\'s: its own is blinky-blackpill']);
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-blackpill' });
  assert.match(lines(s.text)[0], /^Single device project 'n2' made from the example blinky-blackpill for the Black Pill: its (firmware|program) /);
});
