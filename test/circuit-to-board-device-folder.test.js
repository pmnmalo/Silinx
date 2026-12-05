// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Circuit project given a board (Change Mode's Circuit → Board, server/mcp-mode.js on core/mode-change.js) with device
// folders on (#7013, #7316): its drawings moved into its device's folder (basys2/src/…), its drawings' HDL paths
// followed, its bench's part named by the folder, its board's constraints written there; nothing at the root. With
// device folders off (the tests of before), at the root as before (test/mcp-mode.test.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { tmp = await scratchEnv('silinx-circuit-to-board-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { setMode } = await import('../server/mcp-mode.js');
let id = 0;
const ok = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};
const there = (p, f) => fs.existsSync(path.join(P.projectDir(p), f));
const lines = (t) => t.split('\n').filter((l) => !/^\[End of untrusted/.test(l) && l);

test('#7316 Circuit → Board with device folders: its files and its board\'s constraints in its device\'s folder, its drawings followed, nothing at the root; Check Syntax as before', async () => {
  await ok('new_project', { name: 'c1', start: 'circuit' });
  await ok('write_file', { project: 'c1', path: 'src/traffic.fsm.json', text: fs.readFileSync('examples/traffic-fpga/src/traffic.fsm.json', 'utf8') });
  await ok('set_top', { project: 'c1', top: 'traffic' });
  const r = await setMode({ project: 'c1', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(r.text), ['c1: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench/bench.circ.json',
    '  its files moved into its device\'s folder, basys2/ (src)', '  its constraints file basys2/constraints/top.ucf, to be written']);
  assert.deepEqual([r.data.moved, r.data.lost], [[{ from: 'src', to: 'basys2/src' }], []]);
  const pj = await P.readProject('c1');
  assert.deepEqual([pj.board, pj.constraints, pj.files.map((f) => f.path)], ['basys2', 'basys2/constraints/top.ucf', ['basys2/src/traffic.vhd']]);
  assert.ok(there('c1', 'basys2/constraints/top.ucf') && there('c1', 'basys2/src/traffic.fsm.json'), 'its files in basys2/');
  assert.ok(!there('c1', 'src') && !there('c1', 'constraints'), 'nothing at the root');
  assert.equal(JSON.parse(fs.readFileSync(path.join(P.projectDir('c1'), 'basys2/src/traffic.fsm.json'), 'utf8')).generatedFile, 'basys2/src/traffic.vhd', 'its HDL path followed');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('c1'), 'bench/bench.circ.json'), 'utf8')).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['basys2']);
  // (opened again: not moved again)
  const again = await ok('project_info', { project: 'c1' });
  assert.equal(again.data.mode, 'board');
  assert.ok(!there('c1', 'src'));
  const s = await ok('check_syntax', { project: 'c1' });
  assert.deepEqual([s.data.warnings ?? [], s.data.errors ?? []], [[], []], s.text);
});

// #7342: an empty circuit given a board (no file to move): its device's folder named all the same, its bench's part by it,
// its constraints file there; opened again, not moved
test('#7342 Circuit → Board of an empty circuit with device folders: its constraints in its device\'s folder, its bench\'s part named by it', async () => {
  await ok('new_project', { name: 'c2', start: 'circuit' });
  const r = await setMode({ project: 'c2', mode: 'board', board: 'basys2' });
  assert.deepEqual(lines(r.text), ['c2: a single device now (nothing lost).', '  its board basys2', '  its board placed on its bench bench/bench.circ.json', '  its constraints file basys2/constraints/top.ucf, to be written']);
  assert.deepEqual([r.data.moved, r.data.lost], [[], []]);
  assert.equal((await P.readProject('c2')).constraints, 'basys2/constraints/top.ucf');
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(P.projectDir('c2'), 'bench/bench.circ.json'), 'utf8')).parts.filter((p) => p.type === 'fpga-basys2').map((p) => p.label), ['basys2']);
  assert.ok(!there('c2', 'constraints'), 'nothing at the root');
  await ok('project_info', { project: 'c2' });
  assert.equal((await P.readProject('c2')).constraints, 'basys2/constraints/top.ucf', 'not moved as it opens');
});
