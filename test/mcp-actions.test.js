// The MCP server's families of tools as one tool with an `action` argument (#5520, server/mcp-actions.js): git, set_fsm,
// hls, link, versions, contribution. Each family's schema (its actions, the arguments they share given once, its
// annotations); a call runs the action's own tool, with its own schema's checks (an argument of another action refused)
// and its untrusted label; no action or an unknown one refused with the schema's message; the old names still answer,
// deprecated, with the same result and a warning; a family whose actions define an argument differently refused at load.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = fs.realpathSync(await scratchEnv('silinx-mcp-actions-')); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const P = await import('../server/projects.js');
const { handle, TOOLS, resolveTool } = await import('../server/mcp.js');
const { actionTool } = await import('../server/mcp-actions.js');
let rpc = 0;
const call = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++rpc, method: 'tools/call', params: { name, arguments: args } })).result; return { text: r.content[0].text, data: r.structuredContent, isError: r.isError }; };
const tool = name => TOOLS.find(t => t.name === name);
const FAMILIES = {
  git: { repositories: 'git_repositories', clone: 'git_clone', init: 'git_init', status: 'git_status', commit: 'git_commit', push: 'git_push', pull: 'git_pull', log: 'git_log', diff: 'git_diff', checks: 'git_checks', pull_request: 'git_pull_request', branch: 'git_branch', switch: 'git_switch', merge: 'git_merge' },
  set_fsm: { outputs: 'set_fsm_outputs', look: 'set_fsm_look', condition: 'set_fsm_condition', encoding: 'set_fsm_encoding', arrange: 'set_fsm_arrange', style: 'set_fsm_style' },
  hls: { simulation: 'c_simulation', cosimulation: 'c_cosimulation', synthesis_report: 'c_synthesis_report', generated: 'c_generated' },
  link: { make: 'project_link', open: 'open_link', list: 'short_links', delete: 'delete_short_link' },
  versions: { save: 'save_version', list: 'list_versions', diff: 'version_diff', restore: 'restore_version' },
  contribution: { preview: 'merge_preview', merge: 'merge_contribution', undo: 'undo_merge' },
};

test('#5520 each family: its actions, the old tools behind them, action first and required, its arguments the actions\'', () => {
  for (const [name, actions] of Object.entries(FAMILIES)) {
    const t = tool(name);
    assert.deepEqual(Object.fromEntries(Object.entries(t.actions).map(([a, x]) => [a, x.name])), actions, name);
    assert.deepEqual(t.inputSchema.properties.action.enum, Object.keys(actions), name);
    assert.equal(Object.keys(t.inputSchema.properties)[0], 'action', name);
    assert.equal(t.inputSchema.required[0], 'action', name);
    assert.equal(t.inputSchema.additionalProperties, false, name);
    const own = new Set(Object.values(t.actions).flatMap(x => Object.keys(x.inputSchema.properties)));
    assert.deepEqual(Object.keys(t.inputSchema.properties).filter(k => k !== 'action').sort(), [...own].sort(), name);
    // (the action's tools are not listed: tools/list holds the family alone)
    assert.equal(JSON.stringify(t).includes('"actions"'), false, name);
    for (const old of Object.values(actions)) assert.equal(tool(old), undefined, old);
  }
  // (project required where every action takes one; git's clone and repositories take none)
  assert.deepEqual(tool('versions').inputSchema.required, ['action', 'project']);
  assert.deepEqual(tool('git').inputSchema.required, ['action']);
  // (the annotations: read-only only when every action is; destructive when one is)
  assert.deepEqual(tool('hls').annotations, { readOnlyHint: true });
  assert.deepEqual(tool('contribution').annotations, { readOnlyHint: false, destructiveHint: true, idempotentHint: false });
  assert.equal(tool('git').annotations.openWorldHint, true);
});

test('#5520 a call runs its action\'s tool: the same result as the old name\'s, which warns; no action, an unknown one, another action\'s argument refused', async () => {
  await P.createProject({ name: 'fam', template: 'traffic-fpga' });
  const now = await call('versions', { action: 'list', project: 'fam' });
  assert.equal(now.isError, false);
  assert.match(now.text, /^No versions of 'fam' yet \(versions save keeps one\)\./);
  // (a project's text: labelled untrusted, as the action's tool was)
  assert.ok(now.data.untrusted);
  const old = await call('list_versions', { project: 'fam' });
  assert.equal(old.isError, false);
  assert.equal(old.text.split('\n')[0], 'WARNING: list_versions is deprecated: versions with action list (#5520).');
  assert.equal(old.text.split('\n')[1], now.text.split('\n')[0]);
  assert.deepEqual(resolveTool('git_status', { project: 'fam' }).args, { project: 'fam' });
  assert.equal(resolveTool('git_status', { project: 'fam' }).tool.name, 'git_status');
  assert.equal(resolveTool('no_such_tool', {}), null);
  // (the schema's messages, the family named)
  assert.deepEqual(await call('versions', { project: 'fam' }), { text: 'versions: missing action', data: undefined, isError: true });
  assert.deepEqual(await call('versions', { action: 'keep', project: 'fam' }), { text: 'versions: action: one of save, list, diff, restore', data: undefined, isError: true });
  assert.deepEqual(await call('versions', { action: 'diff', project: 'fam' }), { text: 'versions: missing version', data: undefined, isError: true });
  assert.deepEqual(await call('versions', { action: 'list', project: 'fam', version: '1' }), { text: 'versions: unknown version', data: undefined, isError: true });
  // (a tool's own error: the family named)
  const none = await call('versions', { action: 'restore', project: 'fam', version: '9' });
  assert.equal(none.isError, true);
  assert.match(none.text, /^versions: no version 9 of 'fam' \(versions list: the versions kept\)/);
});

test('#5520 a family whose actions define an argument differently, not given once for all: refused when it is made', () => {
  const t = (name, path) => ({ name, inputSchema: { type: 'object', properties: { path: { type: 'string', description: path } }, required: [] }, annotations: { readOnlyHint: true }, run: () => ({ text: name }) });
  assert.throws(() => actionTool({ name: 'f', title: 'F', description: 'F.', actions: { a: t('f_a', 'A file.'), b: t('f_b', 'Another file.') } }), /^Error: f: its actions define path differently: give it in properties$/);
  const f = actionTool({ name: 'f', title: 'F', description: 'F.', actions: { a: t('f_a', 'A file.'), b: t('f_b', 'Another file.') }, properties: { path: { type: 'string', description: 'a, b: a file.' } } });
  assert.deepEqual(f.inputSchema, { type: 'object', properties: { action: { type: 'string', enum: ['a', 'b'] }, path: { type: 'string', description: 'a, b: a file.' } }, required: ['action'], additionalProperties: false });
  assert.deepEqual(f.annotations, { readOnlyHint: true });
});
