// The MCP's list_projects (#8874): the projects of the workspace folder, the place the Start page's Where Projects Are Kept shows (#8918)
// (the application's one place), named as the MCP names its paths (data.workspace '<workspace>'); each project kept in it;
// none, said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-list-place-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}

test('#8874 list_projects: the workspace folder\'s projects, named; none, said', async () => {
  const none = await call('list_projects');
  assert.equal(none.isError, false, none.text);
  assert.equal(none.text, 'No project in the workspace (new_project_from_example makes one).');
  assert.deepEqual(none.data, { workspace: '<workspace>', projects: [] });
  assert.equal((await call('new_project', { name: 'p8874' })).isError, false);
  const one = await call('list_projects');
  assert.equal(one.data.workspace, '<workspace>');
  assert.ok(fs.existsSync(path.join(P.workspaceDir(), 'p8874')));   // (the workspace folder's)
  assert.deepEqual(one.data.projects.map(p => [p.name, p.stored]), [['p8874', 'folder']]);
  assert.match(one.text, /^p8874: .*; Kept in the workspace folder\.$/);
});

test('#8874 #8918 list_projects\' description says the place it lists (the Start page\'s Where Projects Are Kept)', async () => {
  const tools = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/list', params: {} })).result.tools;
  assert.match(tools.find(t => t.name === 'list_projects').description, /workspace folder \(the place the Start page's Where Projects Are Kept shows\)/);
});
