// #12230 by the MCP server: a drawing another program changed just before or while rename_file moves it (alone, or with its
// folder): its HDL is made from it as it is now, and said; one nobody changed: nothing made, nothing said.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-renamed-drawing-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { ok } = mcpTools(handle);
const A = 'basys2/src/traffic.fsm.json', B = 'basys2/src/lights.fsm.json', V = 'basys2/src/traffic.vhd';
const changed = async (name) => { const f = path.join(process.env.SILINX_WORKSPACE, name, A); fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replaceAll('"NIGHT"', '"DARK"')); };
const SAID = (f, v) => `${v} updated from ${f} (the drawing was changed outside Silinx)`;

test('#12230 a drawing changed by another program as it is renamed: its HDL is the drawing\'s, said', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'One' });
  await changed('One');
  const r = await ok('rename_file', { project: 'One', from: A, to: B });
  assert.equal(r.text, `Rename: ${A} → ${B}.\n${SAID(B, V)}`);
  assert.match(await P.readFile('One', V), /S_DARK/);
  assert.match(await P.readFile('One', B), /"DARK"/);
});

test('#12230 its folder renamed: the same', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Folder' });
  await changed('Folder');
  const r = await ok('rename_file', { project: 'Folder', from: 'basys2/src', to: 'basys2/hdl' });
  assert.ok(r.text.endsWith(`\n${SAID('basys2/hdl/traffic.fsm.json', 'basys2/hdl/traffic.vhd')}`), r.text);
  assert.match(await P.readFile('Folder', 'basys2/hdl/traffic.vhd'), /S_DARK/);
});

test('#12230 a drawing nobody changed: its HDL as it was, nothing said', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Same' });
  const was = await P.readFile('Same', V);
  assert.equal((await ok('rename_file', { project: 'Same', from: A, to: B })).text, `Rename: ${A} → ${B}.`);
  assert.equal(await P.readFile('Same', V), was);
});
