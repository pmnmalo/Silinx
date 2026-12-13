// The MCP server (#6157, #6159), as the Design pane's badges and menus: a drawing's hardware views on its device only.
// related_view's gate-level schematic and convert_module refused on a node that is no device (a processor board's
// shield) and on a microcontroller's drawing, with their words; an FPGA's as before. convert_module refuses a bench circuit's
// generated HDL module as the other drawings' (its drawing its base, #6159).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-device-views-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.deepEqual([r.isError, r.text.split('\n')[0]], [true, `${name}: ${message}`]); };
const FSM = JSON.stringify({ name: 'ctl', lang: 'vhdl', states: [{ id: 's0', name: 'S0', x: 100, y: 100 }, { id: 's1', name: 'S1', x: 300, y: 100 }], initial: 's0', inputs: [{ name: 'go', width: 1 }], outputs: [{ name: 'led', width: 1 }],
  transitions: [{ from: 's0', to: 's1', cond: 'go' }, { from: 's1', to: 's0', cond: '' }], moore: { s1: { led: '1' } } });

test('#6157 related_view schematic: refused on a shield (a node that is no device) and on a microcontroller\'s drawing; an FPGA\'s as before', async () => {
  await ok('new_project_from_example', { name: 'uno', example: 'blinky-arduino' });
  await fails('related_view', { project: 'uno', path: 'bench.circ.json', view: 'schematic' }, 'bench.circ.json: no hardware view on a node that is no device (a circuit, a shield: its drawing alone)');
  await ok('write_file', { project: 'uno', path: 'uno/ctl.fsm.json', text: FSM });
  await fails('related_view', { project: 'uno', path: 'uno/ctl.fsm.json', view: 'schematic' }, 'uno/ctl.fsm.json: no hardware view on a microcontroller (its program is made from it)');
  await ok('new_project_from_example', { name: 'fpga', example: 'traffic-fpga' });
  assert.equal(JSON.parse((await ok('related_view', { project: 'fpga', path: 'basys2/src/traffic.fsm.json', view: 'schematic' })).text.replace(/\n\[End of untrusted[\s\S]*$/, '')).name, 'traffic');
});

// (the bench of a multi-device project at its root, #7426: a drawing alone, no FPGA's, though it is in no node's folder; the
// interface's the same, web/js/design-system.js fileDevices: its HDL made, src/bench.vhd, the System's FPGA ran no more)
test('#7426 related_view schematic: refused on a multi-device project\'s bench at its root', async () => {
  await ok('new_project_from_example', { name: 'multi', example: 'i2c-avr' });
  await fails('related_view', { project: 'multi', path: 'bench.circ.json', view: 'schematic' }, 'bench.circ.json: no hardware view on a node that is no device (a circuit, a shield: its drawing alone)');
});

test('#6160 a shield\'s circuit saved: no HDL file written (a node that is no device); convert_module finds no module of it', async () => {
  await ok('new_project_from_example', { name: 'uno2', example: 'blinky-arduino' });
  const t = await call('read_file', { project: 'uno2', path: 'bench.circ.json' });
  const w = await ok('write_file', { project: 'uno2', path: 'bench.circ.json', text: t.text.replace(/\n\[End of untrusted[\s\S]*$/, '') });
  assert.ok(!/shield\.vhd/.test(w.text), w.text);
  assert.ok(!fs.existsSync(`${process.env.SILINX_WORKSPACE}/uno2/shield/shield.vhd`), 'no HDL file');
  await fails('convert_module', { project: 'uno2', module: 'shield', to: 'schematic' }, 'no module \'shield\' in the project\'s HDL files');
});

// (the circuit on the bench, src/, #8042: a circuit is not a source of an FPGA, its folder refuses it)
test('#6159 convert_module: a bench circuit\'s generated HDL module refused (its circuit its base), as the other drawings\'; an HDL module converted as before', async () => {
  await ok('new_project_from_example', { name: 'fpga2', example: 'traffic-fpga' });
  await fails('new_source', { project: 'fpga2', type: 'circuit', name: 'bench', template: 'gates' }, 'Digital Electronic Circuit: not a source of an FPGA');
  await ok('new_source', { project: 'fpga2', type: 'circuit', name: 'bench', template: 'gates', node: 'bench' });
  assert.ok(!fs.existsSync(`${process.env.SILINX_WORKSPACE}/fpga2/src/bench.vhd`), 'a bench circuit has no HDL file (#8219)');
  await fails('convert_module', { project: 'fpga2', module: 'bench', to: 'schematic' }, '\'bench\' is made from src/bench.circ.json already: a module of the bench, its HDL made from that drawing');
  assert.match((await ok('convert_module', { project: 'fpga2', module: 'timer', to: 'schematic' })).text, /^'timer' converted to the schematic basys2\/src\/timer\.sch\.json/);
});
