// The MCP server's tool sets (#5520, server/mcp-sets.js): every tool in one set; a session lists the core set, a set
// enabled by tool_sets (the client told: notifications/tools/list_changed, once per change) or by SILINX_MCP_TOOLS; a call
// of a tool whose set is not enabled names the set (an old name too); a set left out again; core never; a call with no
// session's state has every set.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-sets-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle, TOOLS } = await import('../server/mcp.js');
const { SETS, CORE, setOf, initialSets, allSets } = await import('../server/mcp-sets.js');
const NAMES = SETS.map(s => s.name);
let rpc = 0;

// a session: its state, and the notifications it was sent
function session(env = {}) {
  const state = { initialized: true, sets: initialSets(env, () => assert.fail('no warning')) }, sent = [];
  const send = (method, params) => handle({ jsonrpc: '2.0', id: ++rpc, method, ...(params ? { params } : {}) }, state, { notify: m => sent.push(m) });
  const list = async () => (await send('tools/list')).result.tools.map(t => t.name);
  return { state, sent, send, list, call: (name, args) => send('tools/call', { name, arguments: args }) };
}
const LIST_CHANGED = { jsonrpc: '2.0', method: 'notifications/tools/list_changed' };

test('#5520 every tool in one set; the core set first, with tool_sets', () => {
  const all = SETS.flatMap(s => s.tools);
  assert.deepEqual([...new Set(all)].length, all.length, 'a tool in two sets');
  assert.deepEqual(TOOLS.map(t => t.name).filter(n => !setOf(n)), [], 'a tool in no set');
  assert.deepEqual(all.filter(n => !TOOLS.some(t => t.name === n)), [], 'a set names no such tool');
  assert.equal(SETS[0].name, CORE);
  assert.deepEqual(NAMES, ['core', 'files', 'wizards', 'drawings', 'schematic', 'circuits', 'verify', 'board', 'git', 'sharing', 'versions', 'teaching']);
  for (const t of ['tool_sets', 'list_projects', 'new_project', 'read_file', 'write_file', 'new_source', 'check_syntax', 'simulate', 'run_process', 'get_report']) assert.equal(setOf(t), CORE, t);
  // (the sets' names in tool_sets' own description and schema)
  const ts = TOOLS.find(t => t.name === 'tool_sets');
  assert.match(ts.description, new RegExp(`Sets: ${NAMES.join(', ')}\\.$`));
  assert.deepEqual(ts.inputSchema.properties.enable.items.enum, [...NAMES, 'all', 'system']);   // (a set of before, #6590)
  assert.deepEqual(ts.inputSchema.properties.disable.items.enum, NAMES.slice(1));
});

test('#5520 a session: the core set listed; another set\'s tool refused, its set named; enabled, the client told once; left out again', async () => {
  const s = session();
  const core = TOOLS.filter(t => SETS[0].tools.includes(t.name)).map(t => t.name);
  assert.deepEqual(await s.list(), core);
  assert.deepEqual((await s.call('git', { action: 'status', project: 'nope' })).error, { code: -32602, message: 'unknown tool \'git\': it is in the tool set \'git\', not enabled: tool_sets with enable ["git"] lists it' });
  assert.deepEqual((await s.call('git_status', { project: 'nope' })).error, { code: -32602, message: 'unknown tool \'git_status\': it is in the tool set \'git\', not enabled: tool_sets with enable ["git"] lists it' });
  assert.deepEqual((await s.call('no_such_tool', {})).error, { code: -32602, message: 'unknown tool \'no_such_tool\'' });
  // (tool_sets alone: the sets, none changed, nothing sent)
  const ls = (await s.call('tool_sets', {})).result;
  assert.equal(ls.isError, false);
  assert.equal(ls.content[0].text.split('\n')[0], 'Tool sets enabled: core.');
  assert.equal(ls.content[0].text.split('\n')[9], '[ ] git: a project in a GitHub repository: git');
  assert.deepEqual(ls.structuredContent.sets.map(x => [x.name, x.enabled]), NAMES.map(n => [n, n === CORE]));
  assert.equal(ls.structuredContent.changed, false);
  assert.deepEqual(s.sent, []);
  // (enabled: listed, the client told)
  const on = (await s.call('tool_sets', { enable: ['git'] })).result;
  assert.equal(on.content[0].text.split('\n')[0], 'Tool sets enabled: core, git (the client told: tools/list changed).');
  assert.deepEqual(s.sent, [LIST_CHANGED]);
  assert.deepEqual(await s.list(), TOOLS.map(t => t.name).filter(n => core.includes(n) || n === 'git'));
  const st = (await s.call('git', { action: 'status', project: 'nope' })).result;
  assert.equal(st.isError, true);
  assert.match(st.content[0].text, /^git: no project 'nope' in the workspace/);
  // (enabled again: nothing changed, nothing sent)
  assert.equal((await s.call('tool_sets', { enable: ['git'] })).result.content[0].text.split('\n')[0], 'Tool sets enabled: core, git.');
  assert.deepEqual(s.sent, [LIST_CHANGED]);
  // (left out again: refused again, the client told; core cannot be)
  assert.equal((await s.call('tool_sets', { disable: ['git'] })).result.content[0].text.split('\n')[0], 'Tool sets enabled: core (the client told: tools/list changed).');
  assert.deepEqual(s.sent, [LIST_CHANGED, LIST_CHANGED]);
  assert.equal((await s.call('git', { action: 'status', project: 'nope' })).error.code, -32602);
  const bad = (await s.call('tool_sets', { disable: ['core'] })).result;
  assert.deepEqual([bad.isError, bad.content[0].text], [true, `tool_sets: disable[0]: one of ${NAMES.slice(1).join(', ')}`]);
  // (all: every tool listed)
  await s.call('tool_sets', { enable: ['all'] });
  assert.deepEqual(await s.list(), TOOLS.map(t => t.name));
  assert.equal(s.sent.length, 3);
});

test('#5520 SILINX_MCP_TOOLS: the sets a session starts with ("all", names by commas, any case); an unknown name said', async () => {
  assert.deepEqual([...initialSets({})], [CORE]);
  assert.deepEqual([...initialSets({ SILINX_MCP_TOOLS: 'all' })], NAMES);
  assert.deepEqual([...initialSets({ SILINX_MCP_TOOLS: ' git, Sharing ' })], ['core', 'git', 'sharing']);
  const warned = [];
  assert.deepEqual([...initialSets({ SILINX_MCP_TOOLS: 'git,nope' }, m => warned.push(m))], ['core', 'git']);
  assert.deepEqual(warned, [`SILINX_MCP_TOOLS: no tool set 'nope' (${NAMES.join(', ')}, all)`]);
  const s = session({ SILINX_MCP_TOOLS: 'versions' });
  assert.ok((await s.list()).includes('versions'));
  assert.ok(!(await s.list()).includes('git'));
  // (a session's state made on its first request: core and the environment's)
  const fresh = {};
  await handle({ jsonrpc: '2.0', id: ++rpc, method: 'ping' }, fresh);
  assert.ok(fresh.sets.has(CORE));
});

test('#6590 #7925 the tool set system of before: gone, its edit_system and check_system removed (no set holds them), its try_routine in core (try_routine, try_it\'s since #7785); enabled or in SILINX_MCP_TOOLS, those two, with a warning', async () => {
  assert.deepEqual(['edit_system', 'check_system', 'try_it'].map(setOf), [undefined, undefined, 'core']);
  const s = session();
  const on = (await s.call('tool_sets', { enable: ['system'] })).result;
  assert.equal(on.isError, false);
  assert.deepEqual(on.content[0].text.split('\n').slice(0, 2), ['Tool sets enabled: core, circuits (the client told: tools/list changed).',
    'WARNING: the tool set \'system\' is gone (#6590): its tools are in core and circuits.']);
  assert.deepEqual(on.structuredContent.sets.filter(x => x.enabled).map(x => x.name), ['core', 'circuits']);
  assert.deepEqual(s.sent, [LIST_CHANGED]);
  const listed = await s.list();
  assert.deepEqual(['edit_circuit', 'edit_system', 'check_system', 'try_it', 'git'].map(n => listed.includes(n)), [true, false, false, true, false]);
  const warned = [];
  assert.deepEqual([...initialSets({ SILINX_MCP_TOOLS: 'system,git' }, m => warned.push(m))], ['core', 'circuits', 'git']);
  assert.deepEqual(warned, ['SILINX_MCP_TOOLS: the tool set \'system\' is gone (#6590): its tools are in core and circuits']);
});

test('#5520 a call with no session\'s state: every set', async () => {
  assert.deepEqual([...allSets()], NAMES);
  const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/list' })).result.tools;
  assert.equal(r.length, TOOLS.length);
  const st = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name: 'git', arguments: { action: 'status', project: 'nope' } } })).result;
  assert.match(st.content[0].text, /^git: no project 'nope' in the workspace/);
});
