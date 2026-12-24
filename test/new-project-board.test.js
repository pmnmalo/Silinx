// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A project made through POST /api/projects with a board and no device (#8241, server/projects.js createProject): the
// board's own device and its constraints' format, as the MCP's new_project_from_example and new_project give them; an
// example's own board given: its device (its variant) kept; a device given: that device. The browser edition's the same
// (#10276, web/js/project-store.js create), in its storage and in the picked folder (an empty project's: test/stores-table.test.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratchEnv, startApp } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';

let tmp, srv;
before(async () => {
  tmp = await scratchEnv('silinx-new-project-board-');
  srv = await startApp();
});
after(async () => { await srv?.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { resolveBoard } = await import('../core/devices.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return r.structuredContent;
}
const post = async (body) => { const r = await srv.call('POST', '/projects', body); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const part = (d) => [d.family, d.part, d.package];
const ICE = ['ice40', 'ice40up5k', 'sg48'];

test('#8241 an FPGA example on another board, no device: the board\'s device and constraints, as the MCP\'s; checked with no warnings', async () => {
  const pj = await post({ name: 'Ib', template: 'blinky-fpga', board: 'icebreaker' });
  assert.deepEqual(part(pj.device), ICE);
  assert.equal(pj.constraints, 'icebreaker/constraints/top.pcf');
  const tree = await P.fileTree('Ib');
  assert.ok(tree.includes('icebreaker/constraints/top.pcf'), tree.join(', '));
  assert.ok(!tree.some((f) => f.endsWith('.ucf')), 'no UCF left: ' + tree.join(', '));
  // (the MCP's copy of the same example on the same board: the same device and constraints file)
  await call('new_project_from_example', { example: 'blinky-fpga', name: 'IbM', board: 'icebreaker' });
  const m = await P.readProject('IbM');
  assert.deepEqual([part(m.device), m.constraints], [ICE, pj.constraints]);
  const c = await call('check_syntax', { project: 'Ib' });
  assert.deepEqual([c.errors, c.warnings], [[], []]);
});

test('#8241 the example\'s own board given alone: its device kept; a device given: that one', async () => {
  const ex = JSON.parse(fs.readFileSync(new URL('../examples/blinky-fpga/silinx.json', import.meta.url), 'utf8'));
  const same = await post({ name: 'Same', template: 'blinky-fpga', board: ex.board });
  assert.deepEqual(part(same.device), part(ex.device));
  const n2 = resolveBoard('nexys2').device;
  const nx = await post({ name: 'Nx', template: 'blinky-fpga', board: 'nexys2' });
  assert.deepEqual(part(nx.device), part(n2), 'the Nexys2\'s default device');
  assert.equal(nx.constraints, 'nexys2/constraints/top.ucf');
  const given = { family: 'spartan3e', part: 'xc3s1200e', package: 'fg320', speed: '-4' };
  const g = await post({ name: 'Given', template: 'blinky-fpga', board: 'nexys2', device: given });
  assert.deepEqual(part(g.device), part(given));
});

test('#8241 an empty project with a board alone: the board\'s device and constraints, as the MCP\'s new_project; no board: the default chip', async () => {
  const pj = await post({ name: 'Ie', board: 'icebreaker' });
  assert.deepEqual(part(pj.device), ICE);
  assert.equal(pj.constraints, 'icebreaker/constraints/top.pcf');
  await call('new_project', { name: 'IeM', board: 'icebreaker' });
  const m = await P.readProject('IeM');
  assert.deepEqual([part(m.device), m.constraints], [ICE, pj.constraints]);
  const nb = await post({ name: 'Nb' });
  assert.deepEqual([part(nb.device), nb.constraints], [['spartan3e', 'xc3s250e', 'cp132'], 'xc3s250e/constraints/top.ucf']);
});

// an example as the browser edition's bundle holds it: its description and its files' texts
function bundled(name) {
  const dir = fileURLToPath(new URL(`../examples/${name}`, import.meta.url)), files = {};
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    const rel = path.relative(dir, path.join(e.parentPath, e.name)).replaceAll(path.sep, '/');
    if (e.isFile() && !e.name.startsWith('.') && rel !== 'silinx.json') files[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  }
  return { json: JSON.parse(fs.readFileSync(path.join(dir, 'silinx.json'), 'utf8')), files };
}

test('#10276 regression: the browser edition\'s copy of an example on a board alone is the server\'s: its device, its constraints, its sources', async () => {
  const stores = { browser: browserStore(memStorage()), folder: folderStore(fakeDirectory('ws')) };
  const examples = { 'blinky-fpga': bundled('blinky-fpga'), 'gates-fpga': bundled('gates-fpga') };
  let n = 0;
  for (const template of Object.keys(examples)) for (const board of ['icebreaker', 'nexys2', 'mimas-v2', examples[template].json.board]) {
    assert.ok(resolveBoard(board), board);
    const name = `B${++n}`;
    await post({ name, template, board });
    const s = await P.readProject(name), sources = Object.fromEntries(await Promise.all(s.files.map(async (f) => [f.path, await P.readFile(name, f.path)])));
    for (const [kind, store] of Object.entries(stores)) {
      const ops = projectOps(() => store, examples);
      await ops.create({ name, template, board });
      const b = await ops.project(name), { files } = await store.load(name), at = `${template} on ${board}, ${kind}`;
      assert.deepEqual([b.board, b.device, b.constraints, b.top, b.stimuli], [s.board, s.device, s.constraints, s.top, s.stimuli], at);
      assert.deepEqual(Object.fromEntries(b.files.map((f) => [f.path, files[f.path]])), sources, at);
    }
  }
});
