// #12238: two drawings of a project that name the same HDL file (a drawing renamed, its old file written again by another
// program): every run, whose check makes that file from each in turn, warns of them, naming the one it uses; not the project's
// opening; none once one is removed, the HDL file staying with the other, whichever it is. None on any example.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { mcpTools } from './mcp-tools.js';
import { scratchEnv } from './server-helpers.js';
import { hdlStays } from '../core/project-entries.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-drawings-one-hdl-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { checkDrawings } = await import('../core/drawing-sync.js');
const { ok } = mcpTools(handle);
const A = 'basys2/src/traffic.fsm.json', Z = 'basys2/src/zlights.fsm.json', V = 'basys2/src/traffic.vhd';
const TWICE = `WARNING: ${V} is made from 2 drawings, ${A}, ${Z}: this run uses ${Z}. Remove from the project those you do not want, and run again.`;
const warned = (text) => text.split('\n').filter((l) => /^(WARNING|ERROR)/.test(l));

async function twoOf(project) {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: project });
  await ok('rename_file', { project, from: A, to: Z });
  fs.writeFileSync(path.join(P.projectDir(project), A), (await P.readFile(project, Z)).replaceAll('"NIGHT"', '"DARK"'));
}

test('check_syntax and simulate warn of the two drawings, at every run; the project\'s opening does not', async () => {
  await twoOf('Two');
  assert.deepEqual((await checkDrawings(P, 'Two')).messages.filter((m) => /^WARNING/.test(m)), []);
  for (const tool of ['check_syntax', 'simulate', 'check_syntax']) assert.deepEqual(warned((await ok(tool, { project: 'Two' })).text), [TWICE], tool);
  assert.match(await P.readFile('Two', V), /S_NIGHT/);   // (the one it says)
});

test('one removed: the HDL file stays, the other\'s, and nothing is warned', async () => {
  for (const [project, gone, left, state] of [['DropZ', Z, A, 'S_DARK'], ['DropA', A, Z, 'S_NIGHT']]) {
    await twoOf(project);
    assert.equal((await ok('remove_from_project', { project, path: gone })).text.split('\n')[0], `Removed ${gone} from the project (the file is kept in the project folder).`);
    assert.ok((await P.readProject(project)).files.some((f) => f.path === V), `${V} in the project, ${left}'s`);
    assert.deepEqual(warned((await ok('check_syntax', { project })).text), []);
    assert.ok((await P.readFile(project, V)).includes(state), `made from ${left}`);
  }
});

test('a drawing alone: its HDL file goes with it, as before', async () => {
  await ok('new_project_from_example', { example: 'traffic-fpga', name: 'Alone' });
  await ok('remove_from_project', { project: 'Alone', path: A });
  assert.ok(!(await P.readProject('Alone')).files.some((f) => f.path === V));
});

test('hdlStays: another drawing in the project only, not one removed, excluded or not JSON', () => {
  const t = (g) => JSON.stringify({ generatedFile: g });
  assert.equal(hdlStays({}, 'm.vhd', ['a.fsm.json'], { 'a.fsm.json': t('m.vhd'), 'b.fsm.json': t('m.vhd') }), true);
  assert.equal(hdlStays({}, 'm.vhd', ['a.fsm.json', 'b.fsm.json'], { 'a.fsm.json': t('m.vhd'), 'b.fsm.json': t('m.vhd') }), false);
  assert.equal(hdlStays({ excluded: ['b.fsm.json'] }, 'm.vhd', ['a.fsm.json'], { 'b.fsm.json': t('m.vhd') }), false);
  assert.equal(hdlStays({}, 'm.vhd', ['a.fsm.json'], { 'b.fsm.json': t('other.vhd'), 'c.fsm.json': '{', 'notes.json': t('m.vhd') }), false);
});

test('no example is warned of', async () => {
  const names = fs.readdirSync(new URL('../examples/', import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  let n = 0;
  for (const [i, example] of names.entries()) {
    await ok('new_project_from_example', { example, name: `x${i}` });
    const r = await checkDrawings(P, `x${i}`, { make: true });
    assert.deepEqual(r.results.filter((x) => x.twice), [], example);
    n++;
  }
  assert.ok(n > 100, `${n} examples`);
});
