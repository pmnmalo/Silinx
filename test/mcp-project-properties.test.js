// The MCP's set_project_properties (#6808), as Project Properties: the project's own name and mode, out of Design
// Properties (the device's): its name renamed as rename_project does, its Project Mode changed as set_design_properties'
// mode does (Circuit → Board with its board), both in one call (the mode first, then the name); its refusals.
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
  await ok('new_project', { name: 'pp1', mode: 'board', board: 'basys2' });
  const r = await ok('set_project_properties', { project: 'pp1', name: 'pp1b' });
  assert.deepEqual([r.data.project, r.data.renamed], ['pp1b', 'pp1']);
  assert.equal(lines(r.text).length, 1);
  assert.equal((await P.readProject('pp1b')).name, 'pp1b');
  await fails('set_project_properties', { project: 'pp1b', name: '9bad' }, (await call('rename_project', { project: 'pp1b', to: '9bad' })).text.replace(/^rename_project: /, ''));
  const same = await ok('set_project_properties', { project: 'pp1b', name: 'pp1b' });
  assert.equal(same.text, 'pp1b: unchanged.');
});

test('#6808 set_project_properties: the mode (Circuit → Board with its board), then the name in the same call', async () => {
  await ok('new_project', { name: 'pc', mode: 'circuit' });
  const r = await ok('set_project_properties', { project: 'pc', mode: 'board', board: 'basys2', name: 'pcb' });
  assert.deepEqual(lines(r.text).slice(0, 2), ['pc: Board now (nothing lost).', '  its board basys2']);
  assert.match(lines(r.text).at(-1), /pcb/);
  assert.deepEqual([r.data.project, r.data.renamed, r.data.mode, r.data.modeChange.lost], ['pcb', 'pc', 'board', []]);
  const pj = await P.readProject('pcb');
  assert.equal(pj.board, 'basys2');
  assert.equal((await ok('project_info', { project: 'pcb' })).data.mode, 'board');
});

test('#6808 set_project_properties: its refusals', async () => {
  await ok('new_project', { name: 'pr', mode: 'circuit' });
  await fails('set_project_properties', { project: 'pr' }, 'give name or mode');
  await fails('set_project_properties', { project: 'pr', board: 'basys2' }, 'give name or mode');
  await fails('set_project_properties', { project: 'pr', name: 'pr2', board: 'basys2' }, 'board: given with mode only');
  await fails('set_project_properties', { project: 'pr', mode: 'circuit' }, (await call('set_design_properties', { project: 'pr', mode: 'circuit' })).text.replace(/^set_design_properties: /, ''));
  // (a refused mode: the name not changed either)
  await call('set_project_properties', { project: 'pr', mode: 'circuit', name: 'pr3' });
  assert.ok(fs.existsSync(P.projectDir('pr')) && !fs.existsSync(P.projectDir('pr3')));
});
