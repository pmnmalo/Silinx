// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The project's Library (#7428, the two scopes' phase C): the MCP's new_source node lib writes a Library module in lib/,
// its test bench in lib/sim/; a device's (or the bench's) module refused a Library module's name, on new_source and
// rename_module, the console's message saying so; a device's Modules a Library module's alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-library-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, ''), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, text) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, text); };
const TAKEN = (m, f) => `'${m}' is a Library module (${f}): a device's or the bench's module cannot have its name. Choose another name.`;

test('#7428 new_source node lib: a Library module in lib/, its test bench in lib/sim/; a device\'s and the bench\'s module refused its name', async () => {
  await ok('new_project', { name: 'L7428', board: 'basys2' });
  // (no language for a Library source, #7483)
  const nl = await call('new_source', { project: 'L7428', type: 'module', name: 'common', language: 'vhdl', node: 'lib' });
  assert.deepEqual([nl.isError, nl.text], [true, 'new_source: language: a Library source has no language: a module takes its device\'s when it is part of one']);
  const m = await ok('new_source', { project: 'L7428', type: 'module', name: 'common', node: 'lib' });
  assert.match(m.text, /lib\/common\.vhd/);
  await ok('test_bench_wizard', { project: 'L7428', module: 'common' });
  const tree = await P.fileTree('L7428');
  assert.ok(tree.includes('lib/common.vhd') && tree.includes('lib/sim/tb_common.vhd'), tree.join(', '));
  assert.ok(!tree.some((f) => /^(basys2\/)?(src|sim)\/(tb_)?common\.vhd$/.test(f)), tree.join(', '));
  // (a device's module, the bench's, a drawing's: the Library's name refused, its file named)
  await fails('new_source', { project: 'L7428', type: 'module', name: 'common', language: 'vhdl' }, 'new_source: ' + TAKEN('common', 'lib/common.vhd'));
  await fails('new_source', { project: 'L7428', type: 'module', name: 'Common', node: 'bench' }, 'new_source: ' + TAKEN('Common', 'lib/common.vhd'));
  await fails('new_source', { project: 'L7428', type: 'fsm', name: 'common' }, 'new_source: ' + TAKEN('common', 'lib/common.vhd'));
  // (renamed to it: refused the same way; another module's name as before)
  await ok('new_source', { project: 'L7428', type: 'module', name: 'own', language: 'vhdl' });
  await fails('rename_module', { project: 'L7428', module: 'own', to: 'common' }, 'rename_module: ' + TAKEN('common', 'lib/common.vhd'));
  await ok('new_source', { project: 'L7428', type: 'module', name: 'other', language: 'vhdl' });
  await fails('rename_module', { project: 'L7428', module: 'own', to: 'other' }, "rename_module: A module named 'other' already exists in basys2. Choose another name.");
});
