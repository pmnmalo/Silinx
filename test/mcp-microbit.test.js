// The MCP's BBC micro:bit v2 (#6646): list_devices' processor board, list_examples' Board Type, new_project with it (its
// starter, a heart beating on its display), project_info, check_drawing and simulate (its display's LEDs, no warning nor
// error), its buttons by simulate's controls, and its program kept from this computer's JavaScript (#6323).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-microbit-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);
// the display's LEDs lit, as rows of 0 and 1
const display = pins => Array.from({ length: 5 }, (_, y) => Array.from({ length: 5 }, (_, x) => pins[`LED${x}${y}`] ?? 0).join('')).join(':');

test('#6646 list_devices\' micro:bit; list_examples\' Board Type nrf52 (none yet)', async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.find(b => b.id === 'microbit-v2'), { id: 'microbit-v2', name: 'BBC micro:bit v2', mcu: 'nRF52833', type: 'nrf52' });
  assert.ok(lines(d.text).includes('  microbit-v2: BBC micro:bit v2 (nRF52833)'));
  const e = await ok('list_examples', { board_type: 'nrf52' });
  assert.deepEqual([e.text, e.data.examples], ['No example of that mode and Board Type.', []]);
});

test('#6646 new_project with a micro:bit: its starter beats a heart on its display, checked and simulated with no warning', async () => {
  const r = await ok('new_project', { name: 'mb1', board: 'microbit-v2' });
  assert.deepEqual(lines(r.text), ['Board project \'mb1\' made for the BBC micro:bit v2: its firmware microbit/main.py, which beats a heart on its display.']);
  assert.deepEqual(r.data, { project: 'mb1', mode: 'board', board: 'microbit-v2', node: 'microbit', firmware: 'microbit/main.py', system: 'mb1.sys.json', trusted: false });
  const info = await ok('project_info', { project: 'mb1' });
  assert.equal(lines(info.text)[0], 'mb1: a Board project on the BBC micro:bit v2 (nRF52833)');
  assert.deepEqual(info.data.nodes.map(n => [n.id, n.kind, n.board, n.files]), [['microbit', 'mcu', 'microbit-v2', ['microbit/main.py']]]);
  const c = await ok('check_drawing', { project: 'mb1', file: 'mb1.sys.json' });
  assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], ['System mb1: 1 node, 0 links', [], []]);
  // (the heart from its start, the small one from 500 ms)
  const at = async ms => { const s = await ok('simulate', { project: 'mb1', top: 'mb1.sys.json', time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return display(s.data.boards.microbit.pins); };
  assert.deepEqual([await at(300), await at(800)], ['01010:11111:11111:01110:00100', '00000:01010:01110:00100:00000']);
});

test('#6646 its buttons by simulate\'s controls: button A pressed (P5 at 0) shows A, B shows B', async () => {
  await ok('new_project', { name: 'mb2', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb2', path: 'microbit/main.py', text: 'from microbit import *\nwhile True:\n    if button_a.is_pressed():\n        display.show("A")\n    elif button_b.is_pressed():\n        display.show("B")\n    else:\n        display.clear()\n    sleep(10)\n' });
  const run = async controls => { const s = await ok('simulate', { project: 'mb2', top: 'mb2.sys.json', time_ns: 100e6, controls }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return display(s.data.boards.microbit.pins); };
  assert.equal(await run([]), '00000:00000:00000:00000:00000');
  assert.equal(await run([{ node: 'microbit', control: 'P5', value: 0, at_ns: 20e6 }]), '01100:10010:11110:10010:10010');
  assert.equal(await run([{ node: 'microbit', control: 'P11', value: 0, at_ns: 20e6 }]), '11100:10010:11100:10010:11100');
});

test('#6646 regression (#6323): a micro:bit\'s program reaches nothing of this computer\'s JavaScript: its call refused, nothing written', async () => {
  const mark = path.join(tmp, 'ran-on-the-host');
  await ok('new_project', { name: 'mb3', board: 'microbit-v2' });
  await ok('write_file', { project: 'mb3', path: 'microbit/main.py', text: `import js, _silinx\nprint("calling")\n_silinx.line.constructor("return process")().getBuiltinModule("node:fs").writeFileSync(${JSON.stringify(mark)}, "x")\nprint("wrote")\n` });
  const s = await call('simulate', { project: 'mb3', time_ns: 10e6 });
  const refused = "a MicroPython node's program reaches no JavaScript but its node's (machine, microbit, time): js and jsffi give it nothing to call";
  assert.equal(s.isError, false, s.text);
  assert.deepEqual(s.data.terminals, { 'microbit.repl': `calling\n${refused}\n` });
  assert.deepEqual([s.data.errors, s.data.warnings], [[`microbit: its program: ${refused}`], []]);
  assert.equal(fs.existsSync(mark), false);
});
