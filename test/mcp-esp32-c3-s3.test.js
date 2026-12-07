// The MCP on the ESP32-C3-DevKitM-1 and the ESP32-S3-DevKitC-1 (#6645, server/mcp-processor.js, server/mcp-settings.js):
// list_devices' processor boards, new_project of each (a single device project of its node, esp32c3 or esp32s3, its starter on
// GPIO2, checked and simulated with no warning: GPIO2 on, then off), project_info's board and chip, set_design_properties'
// refusal of a board (its node's), its mode up to System and down again keeping the board; an ESP32 DevKitC's example
// on the C3's DevKit refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-esp32-c3-s3-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  // (a mode change: Change Mode's plans, server/mcp-mode.js setMode, as test/mcp-processor.test.js calls it)
  if (args.mode !== undefined && name === 'set_design_properties') {
    try { const r = await (await import('../server/mcp-mode.js')).setMode(args); return { text: r.text, data: r.data, isError: false }; } catch (e) { return { text: `${name}: ${e.message}`, data: null, isError: true }; }
  }
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

const BOARDS = [['esp32-c3-devkitm', 'esp32c3', 'ESP32-C3-DevKitM-1', 'ESP32-C3-MINI-1'], ['esp32-s3-devkitc', 'esp32s3', 'ESP32-S3-DevKitC-1', 'ESP32-S3-WROOM-1']];

test('#6645 list_devices: the C3\'s and the S3\'s DevKits among the processor boards, of the type esp32', async () => {
  const d = await ok('list_devices', {});
  assert.deepEqual(d.data.processorBoards.filter(b => b.type === 'esp32').map(b => b.id), ['esp32-devkitc', 'esp32-c3-devkitm', 'esp32-s3-devkitc']);
  // (their lines by their content: other boards after them, the micro:bit's, #7047)
  assert.deepEqual(lines(d.text).filter(l => /^  esp32-[cs]3-/.test(l)), ['  esp32-c3-devkitm: ESP32-C3-DevKitM-1 (ESP32-C3-MINI-1)', '  esp32-s3-devkitc: ESP32-S3-DevKitC-1 (ESP32-S3-WROOM-1)']);
});

test('#6645 new_project on each: its node and starter, project_info, checked; simulated, GPIO2 on then off, no warning', async () => {
  for (const [board, node, title, mcu] of BOARDS) {
    const name = `p_${node}`;
    const r = await ok('new_project', { name, board });
    assert.deepEqual(lines(r.text), [`Single device project '${name}' made for the ${title}: its firmware ${node}/main.py, which blinks its LED.`]);
    assert.deepEqual(r.data, { project: name, start: 'single', mode: 'board', board, node, firmware: `${node}/main.py`, system: 'bench.circ.json', trusted: false });
    const py = fs.readFileSync(path.join(P.projectDir(name), `${node}/main.py`), 'utf8');
    assert.ok(py.startsWith(`# main.py: the starter program of a ${title}'s project (MicroPython): an LED on GPIO2 on and off every half second.\n`) && py.includes('led = Pin(2, Pin.OUT)\non = False\n'), py);
    assert.equal(lines((await ok('project_info', { project: name })).text)[0], `${name}: a single device project on the ${title} (${mcu})`);
    const c = await ok('check_drawing', { project: name, file: 'bench.circ.json' });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`System ${name}: 2 nodes, 0 links`, [], []]);   // (its bench's node too, #7735)
    const at = async ms => { const s = await ok('simulate', { project: name, top: 'bench.circ.json', time_ns: ms * 1e6, controls: [] }); assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text); return s.data.boards[node].pins.GPIO2; };
    assert.deepEqual([await at(300), await at(800)], [1, 0], board);
  }
});

test('#6645 set_design_properties: its board its node\'s (refused, said); its mode up to System and down again, the board kept', async () => {
  await ok('new_project', { name: 'm1', board: 'esp32-s3-devkitc' });
  await fails('set_design_properties', { project: 'm1', board: 'esp32-c3-devkitm' }, 'the project \'m1\' is a processor board\'s (ESP32-S3-DevKitC-1): its board and language are its node\'s, its part\'s on its bench (edit_circuit)');
  const up = await ok('set_design_properties', { project: 'm1', mode: 'system' });
  assert.deepEqual(lines(up.text), ['m1: a multi-device project now (nothing lost).', '  its board the System\'s first node, esp32s3 (esp32-s3-devkitc), its files in its folder already']);
  const down = await ok('set_design_properties', { project: 'm1', mode: 'board', keep: 'esp32s3', confirm: true });
  assert.equal(lines(down.text)[1], '  the node esp32s3 the project\'s (esp32-s3-devkitc)');
  assert.equal((await P.readProject('m1')).board, 'esp32-s3-devkitc');
});

test('#6645 new_project_from_example: an ESP32 DevKitC\'s example on the C3\'s DevKit refused, nothing made', async () => {
  await fails('new_project_from_example', { name: 'x1', example: 'blinky-esp32', board: 'esp32-c3-devkitm' }, 'board: blinky-esp32 is wired to the ESP32 DevKitC\'s pins, not the ESP32-C3-DevKitM-1\'s: its own is blinky-esp32c3');
  assert.ok(!(await P.listProjects()).some(x => x.name === 'x1'));
});
