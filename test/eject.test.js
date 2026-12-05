// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Eject (#7193, core/eject.js): a drawing's generated HDL file made a source of its own. Its name <module>_copy, then
// _copy2… (taken by a module or by a file); its text the generated one with its module renamed and without its
// silinx-sync line, a line saying where it came from (VHDL and Verilog); the MCP's eject on traffic's state diagram, by
// the drawing then by its HDL file: the new source registered and compiled beside the drawing's, the drawing and its HDL
// as they were; a file that is no drawing's HDL refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { ejectName, ejectHdl } from '../core/eject.js';
import { readStamp } from '../core/hdl-cache.js';
import { compile } from '../core/compile.js';
import { scratchEnv } from './server-helpers.js';

test('#7193 ejectName: <module>_copy, then _copy2… free of the names taken (any case)', () => {
  assert.equal(ejectName('traffic', ['top']), 'traffic_copy');
  assert.equal(ejectName('traffic', ['Traffic_Copy']), 'traffic_copy2');
  assert.equal(ejectName('traffic', ['traffic_copy', 'traffic_copy2']), 'traffic_copy3');
});

test('#7193 ejectHdl: its module renamed, its sync line gone, its source said; a file of that name taken: the next; none to eject refused', () => {
  const text = 'entity m is\nend m;\narchitecture a of m is begin end a;\n-- silinx-sync drawing:0123456789abcdef hdl:0123456789abcdef (generated from the drawing: edit it, not this file)\n';
  const r = ejectHdl({ path: 'src/m.vhd', text, lang: 'vhdl', module: 'm', drawing: 'src/m.fsm.json', taken: ['m'], files: ['src/m.vhd', 'src/m_copy.vhd'] });
  assert.equal(r.path, 'src/m_copy2.vhd');
  assert.equal(r.module, 'm_copy2');
  assert.equal(r.text.split('\n')[0], "-- m_copy2: ejected from src/m.fsm.json's HDL (src/m.vhd): a source of its own, no longer made from it");
  assert.match(r.text, /entity m_copy2 is\nend m_copy2;\narchitecture a of m_copy2 is/);
  assert.equal(readStamp(r.text).drawing, null, 'no sync line');
  assert.deepEqual(ejectHdl({ path: 'src/x.vhd', text, lang: 'vhdl', module: 'x' }), { error: "src/x.vhd: no drawing's HDL to eject" });
  const v = ejectHdl({ path: 'm.v', text: 'module m(input a, output y); assign y = a; endmodule\n', lang: 'verilog', module: 'm', drawing: 'm.fsm.json' });
  assert.equal(v.path, 'm_copy.v');
  assert.match(v.text, /^\/\/ m_copy: ejected/);
  assert.match(v.text, /module m_copy\(input a/);
});

let tmp, P, handle;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { tmp = await scratchEnv('silinx-eject-'); P = await import('../server/projects.js'); ({ handle } = await import('../server/mcp.js')); });
after(() => tmp && fs.rm(tmp, { recursive: true, force: true }));
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };

test('#7193 the MCP: eject traffic\'s state diagram\'s VHDL, by the drawing then by its file: a source of its own, compiled; the drawing as it was', async () => {
  await P.createProject({ name: 'Ej', template: 'traffic-fpga' });
  await P.trustProject('Ej');
  const drawing0 = await P.readFile('Ej', 'basys2/src/traffic.fsm.json'), hdl0 = await P.readFile('Ej', 'basys2/src/traffic.vhd');
  const r = await call('eject', { project: 'Ej', path: 'basys2/src/traffic.fsm.json' });
  assert.equal(r.isError, false, r.text);
  assert.equal(r.text, 'basys2/src/traffic.vhd ejected as basys2/src/traffic_copy.vhd: the module traffic_copy, a source of its own, no longer made from basys2/src/traffic.fsm.json (rename it with rename_module).');
  const { untrusted, ...data } = r.data;   // eslint-disable-line no-unused-vars
  assert.deepEqual(data, { project: 'Ej', from: 'basys2/src/traffic.vhd', drawing: 'basys2/src/traffic.fsm.json', path: 'basys2/src/traffic_copy.vhd', module: 'traffic_copy' });
  assert.ok((await P.readProject('Ej')).files.some((f) => f.path === 'basys2/src/traffic_copy.vhd' && f.role === 'design'), 'registered');
  assert.equal(await P.readFile('Ej', 'basys2/src/traffic.fsm.json'), drawing0);
  assert.equal(await P.readFile('Ej', 'basys2/src/traffic.vhd'), hdl0);
  const lib = compile([{ path: 'basys2/src/traffic_copy.vhd', text: await P.readFile('Ej', 'basys2/src/traffic_copy.vhd') }]);
  assert.deepEqual(lib.errors, []);
  assert.ok(lib.modules.has('traffic_copy'));
  const c = await call('check_syntax', { project: 'Ej' });
  assert.doesNotMatch(c.text, /ERROR/, c.text);
  // (again: _copy2)
  assert.equal((await call('eject', { project: 'Ej', path: 'basys2/src/traffic.vhd' })).data.module, 'traffic_copy2');
  const no = await call('eject', { project: 'Ej', path: 'basys2/src/top.vhd' });
  assert.equal(no.isError, true);
  assert.equal(no.text, "eject: basys2/src/top.vhd: no drawing's HDL to eject (give a drawing, or the HDL file made from it)");
});
