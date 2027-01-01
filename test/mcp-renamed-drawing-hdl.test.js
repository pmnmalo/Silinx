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

test('#12230 a drawing with errors renamed: its HDL not made, said as the interface does', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Errors' });
  const m = JSON.parse(await P.readFile('Errors', A)), was = await P.readFile('Errors', V);
  m.states[1].name = m.states[0].name;
  fs.writeFileSync(path.join(process.env.SILINX_WORKSPACE, 'Errors', A), JSON.stringify(m));
  const [first, ...rest] = (await ok('rename_file', { project: 'Errors', from: A, to: B })).text.split('\n');
  assert.equal(first, `Rename: ${A} → ${B}.`);
  assert.equal(rest.length, 1);
  assert.ok(rest[0].startsWith(`WARNING: ${V} not updated: ${B} has errors: `), rest[0]);
  assert.equal(await P.readFile('Errors', V), was);
});

test('#12230 the check after the rename fails: the rename done, a warning', async (t) => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Fails' });
  await changed('Fails');
  // (the HDL file cannot be written)
  const f = path.join(process.env.SILINX_WORKSPACE, 'Fails', V), write = fs.promises.writeFile, rename = fs.promises.rename;
  const no = (x) => { if (String(x).startsWith(f)) throw new Error('no space left'); };
  t.mock.method(fs.promises, 'writeFile', async (x, ...a) => { no(x); return write(x, ...a); });
  t.mock.method(fs.promises, 'rename', async (a, b) => { no(b); return rename(a, b); });
  const r = await ok('rename_file', { project: 'Fails', from: A, to: B });
  assert.equal(r.text, `Rename: ${A} → ${B}.\nWARNING: the drawings' HDL files not checked: no space left`);
  assert.match(await P.readFile('Fails', B), /"DARK"/);
});

test('#12230 two drawings of one HDL file, none changed: made from the one renamed, not said changed outside', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Two' });
  const Z = 'basys2/src/zl.fsm.json', { checkDrawings } = await import('../core/drawing-sync.js');
  fs.writeFileSync(path.join(process.env.SILINX_WORKSPACE, 'Two', Z), (await P.readFile('Two', A)).replaceAll('"NIGHT"', '"DARK"'));
  await checkDrawings(P, 'Two');
  const r = await ok('rename_file', { project: 'Two', from: A, to: B });
  assert.equal(r.text, `Rename: ${A} → ${B}.\n${V} updated from ${B}`);
});
