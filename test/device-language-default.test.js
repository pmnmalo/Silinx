// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A device's HDL language, (default) (#7629, the maintainer's): an FPGA device with no language of its own follows the
// project's Preferred Language (core/preferred-language.js deviceLanguage), its own taken otherwise. The MCP's edit_circuit
// set takes it off (lang and vhdlStandard ''), sets it again; project_info's node then has the project's language, marked
// langDefault, VHDL-93 or Verilog as the project's changes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { deviceLanguage } from '../core/preferred-language.js';

test('#7629 deviceLanguage: its own (its lang and VHDL standard), else the project\'s Preferred Language', () => {
  const pj = (preferredLanguage, vhdlStandard) => ({ preferredLanguage, ...(vhdlStandard ? { vhdlStandard } : {}) });
  assert.equal(deviceLanguage({ lang: 'verilog' }, pj('vhdl', '2008')), 'verilog');
  assert.equal(deviceLanguage({ lang: 'vhdl', vhdlStandard: '2008' }, pj('verilog')), 'vhdl-2008');
  assert.equal(deviceLanguage({ lang: 'vhdl' }, pj('vhdl', '2008')), 'vhdl-93', 'its own VHDL-93, not the project\'s 2008');
  assert.equal(deviceLanguage({}, pj('vhdl', '2008')), 'vhdl-2008', 'none of its own: the project\'s');
  assert.equal(deviceLanguage({}, pj('verilog')), 'verilog');
  assert.equal(deviceLanguage({}, pj('vhdl')), 'vhdl-93');
  assert.equal(deviceLanguage(null, pj('verilog')), 'verilog');
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-lang-default-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#7629 edit_circuit set: a device\'s language taken off (its (default), the project\'s), then its own again', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
  const part = async () => JSON.parse(await P.readFile('Ld', 'bench.circ.json')).parts.find((p) => p.label === 'fpga');
  const node = async () => (await call('project_info', { project: 'Ld' })).structuredContent.deviceDetails.find((n) => n.id === 'fpga');
  await call('new_project_from_example', { example: 'uart-fpga-pico', name: 'Ld' });
  // (the project's VHDL-93; the device's own VHDL-2008)
  await P.updateProject('Ld', (pj) => { const { vhdlStandard, ...rest } = pj; return rest; });
  assert.deepEqual([(await part()).lang, (await part()).vhdlStandard], ['vhdl', '2008']);
  assert.equal(deviceLanguage(await node(), await P.readProject('Ld')), 'vhdl-2008');
  // (default): none of its own, the project's VHDL-93
  await call('edit_circuit', { project: 'Ld', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', lang: '', vhdlStandard: '' }] });
  assert.deepEqual([(await part()).lang, (await part()).vhdlStandard], [undefined, undefined]);
  // (project_info's node: the project's language, marked its default)
  const n = await node();
  assert.deepEqual([n.lang, n.vhdlStandard, n.langDefault], ['vhdl', undefined, true]);
  assert.equal(deviceLanguage(await part(), await P.readProject('Ld')), 'vhdl-93');
  // (the project's Preferred Language changed: the device's follows)
  await P.updateProject('Ld', (pj) => ({ ...pj, preferredLanguage: 'verilog' }));
  assert.equal(deviceLanguage(await part(), await P.readProject('Ld')), 'verilog');
  assert.deepEqual([(await node()).lang, (await node()).langDefault], ['verilog', true]);
  // (its own again)
  await call('edit_circuit', { project: 'Ld', path: 'bench.circ.json', operations: [{ op: 'set', id: 'F1', lang: 'vhdl', vhdlStandard: '2008' }] });
  assert.deepEqual([(await part()).lang, (await part()).vhdlStandard], ['vhdl', '2008']);
  assert.equal(deviceLanguage(await part(), await P.readProject('Ld')), 'vhdl-2008');
  assert.deepEqual([(await node()).lang, (await node()).vhdlStandard, (await node()).langDefault], ['vhdl', '2008', undefined]);
});
