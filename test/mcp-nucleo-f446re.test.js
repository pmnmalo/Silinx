// The MCP on the Nucleo-F446RE (#10122, server/mcp-processor.js): list_devices names it among the processor boards, of the type
// stm32; circuit_parts its part's pins; new_project of it (a single device project of its node, nucleof446, its starter in C on
// LD2), checked; its firmware built by its Build and tried with no warning: PA5 toggled; its B1 pressed by try_it; a
// Nucleo-F401RE's example on it refused, its own named.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { clangRun } from './stm32-lib.mjs';
import { nodeStm32 } from '../core/bench-plan.js';
import { buildStm32Node } from '../core/stm32-device-build.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-nucleo-f446re-'); });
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
const BOARD = 'nucleo-f446re', NODE = 'nucleof446';
// (its firmware built here by clang, as the browser edition does, whatever this computer has)
async function build(project) {
  const node = { id: NODE, kind: 'mcu', board: BOARD, firmware: `${NODE}/build/${NODE}.hex` };
  const r = await buildStm32Node(node, nodeStm32(node, await P.fileTree(project)), (f) => P.readFile(project, f), clangRun);
  assert.deepEqual([r.ok, r.warnings], [true, 0], r.lines.join('\n'));
  await P.writeFile(project, node.firmware, r.hex);
}
const state = async (ms, controls = []) => {
  const s = await ok('try_it', { project: 'x', bench: true, time_ns: ms * 1e6, controls });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  return s.data.boards[NODE];
};

test('#10122 list_devices and circuit_parts: the Nucleo-F446RE, of the type stm32, its pins', async () => {
  const d = await ok('list_devices', {});
  assert.equal(d.data.processorBoards.find((b) => b.id === BOARD).type, 'stm32');
  assert.deepEqual(lines(d.text).filter((l) => l.startsWith(`  ${BOARD}`)), ['  nucleo-f446re: Nucleo-F446RE (STM32F446RE)']);
  const p = await ok('circuit_parts', { type: BOARD });
  assert.deepEqual(['PA5', 'PC13', 'PB12', 'PD2', '3V3', '5V'].filter((n) => !p.text.includes(n)), []);
});

test('#10122 new_project: its node and its starter in C, checked; built and tried, LD2 blinking; its B1 pressed; no warning', async () => {
  const r = await ok('new_project', { name: 'x', board: BOARD });
  assert.deepEqual(r.data, { project: 'x', board: BOARD, devices: [{ id: 'NF1', name: NODE, kind: 'mcu', board: BOARD, type: BOARD }], bench: 'bench.circ.json', node: NODE, system: 'bench.circ.json', firmware: 'nucleof446/build/nucleof446.hex', trusted: false });
  assert.equal(lines((await ok('project_info', { project: 'x' })).text)[0], 'x: one device on its bench, the Nucleo-F446RE (STM32F446RE)');
  await build('x');
  const c = await ok('check_drawing', { project: 'x', file: 'bench.circ.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['Bench x: 1 device, 0 cables', [], []]);
  assert.deepEqual([(await state(300)).pins.PA5, (await state(800)).pins.PA5].sort(), [0, 1]);
  await ok('write_file', { project: 'x', path: 'nucleof446/main.c', text: '#include "stm32.h"\nint main(void) {\n  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN | RCC_AHB1ENR_GPIOCEN;\n  GPIOA->MODER |= 1UL << 10;\n'
    + '  for (;;) GPIOA->BSRR = (GPIOC->IDR & (1UL << 13)) ? 1UL << 21 : 1UL << 5;\n}\n' });
  await build('x');
  assert.deepEqual([(await state(20)).pins.PA5, (await state(20, [{ node: NODE, control: 'B1', on: true, at_ns: 5e6 }])).pins.PA5], [0, 1]);
});

test('#10122 new_project_from_example: the Nucleo-F401RE\'s on it refused, its own named; its own made for it', async () => {
  const no = await call('new_project_from_example', { name: 'n1', example: 'blinky-nucleo', board: BOARD });
  assert.deepEqual([no.isError, no.text], [true, 'new_project_from_example: board: blinky-nucleo is wired to the Nucleo-F401RE\'s pins, not the Nucleo-F446RE\'s: its own is blinky-nucleof446']);
  const s = await ok('new_project_from_example', { name: 'n2', example: 'blinky-nucleof446' });
  assert.match(lines(s.text)[0], /^Single device project 'n2' made from the example blinky-nucleof446 for the Nucleo-F446RE: its (firmware|program) /);
});
