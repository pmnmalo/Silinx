// The MCP's set_project_properties (#6808), as Project Properties: the project's own name, out of Design Properties (the
// device's), renamed as rename_project does; no Project Mode since #6906 (the bench deciding what the project is); its
// refusals.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-project-properties-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };
const lines = t => t.split('\n').filter(l => !/^\[End of untrusted/.test(l) && l);

test('#6808 set_project_properties: the name, as rename_project', async () => {
  await ok('new_project', { name: 'pp1', start: 'single', board: 'basys2' });
  const r = await ok('set_project_properties', { project: 'pp1', name: 'pp1b' });
  assert.deepEqual([r.data.project, r.data.renamed], ['pp1b', 'pp1']);
  assert.equal(lines(r.text).length, 1);
  assert.equal((await P.readProject('pp1b')).name, 'pp1b');
  await fails('set_project_properties', { project: 'pp1b', name: '9bad' }, (await call('rename_project', { project: 'pp1b', to: '9bad' })).text.replace(/^rename_project: /, ''));
  const same = await ok('set_project_properties', { project: 'pp1b', name: 'pp1b' });
  assert.equal(same.text, 'pp1b: unchanged.');
});

test('#6906 no Project Mode: set_project_properties and set_design_properties take no mode; what the project is its bench\'s (edit_circuit: a device placed raises it, one taken off makes it what its bench then holds, #7925)', async () => {
  await ok('new_project', { name: 'pc', start: 'circuit' });
  await fails('set_project_properties', { project: 'pc', mode: 'board', board: 'basys2' }, 'unknown mode, board');
  await fails('set_design_properties', { project: 'pc', mode: 'board' }, 'unknown mode');
  const r = await ok('edit_circuit', { project: 'pc', path: 'bench.circ.json', operations: [{ op: 'add', type: 'fpga-basys2', at: [0, 30] }] });
  assert.ok(lines(r.text).includes('pc: on its bench now: Digilent Basys2 (basys2).'), r.text);
  assert.equal((await P.readProject('pc')).board, 'basys2');
  assert.equal((await ok('project_info', { project: 'pc' })).data.devices.length, 1);
  // (taken off its bench: nothing deleted, nothing moved (Pedro's correction); no device left, a circuit, what it is its
  // bench's, format 6, #7925)
  const off = await ok('edit_circuit', { project: 'pc', path: 'bench.circ.json', operations: [{ op: 'delete', id: 'F1' }] });
  assert.deepEqual(lines(off.text).filter((l) => / now\b/.test(l)), []);
  const pj = await P.readProject('pc');
  assert.deepEqual([pj.board, pj.constraints, (await ok('project_info', { project: 'pc' })).data.devices.length], [null, null, 0]);
});

test('#6808 set_project_properties: its refusals', async () => {
  await ok('new_project', { name: 'pr', start: 'circuit' });
  await fails('set_project_properties', { project: 'pr' }, 'give name');
  await fails('set_project_properties', { project: 'pr', board: 'basys2' }, 'unknown board');
});
