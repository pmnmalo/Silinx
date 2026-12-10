// What a project starts with in the MCP's outputs (#7734, after #6906's no project modes): project_info, list_projects,
// new_project and new_project_from_example give `start` (circuit, single, multi), new_project's own words, and
// list_examples each example's `starts`; their `mode` and `modes` (circuit, board, system) kept, the deprecated names,
// for the clients of before. Every start: an empty Circuit project, an empty single device, an empty multi-device project,
// a processor board's, an example of each start.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-start-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
// (a project's start and its deprecated mode, as project_info and list_projects give them)
const said = async (name) => {
  const info = (await ok('project_info', { project: name })).data;
  const listed = (await ok('list_projects')).data.projects.find(p => p.name === name);
  return { info: [info.start, info.mode], listed: [listed.start, listed.mode] };
};

test('#7734 new_project: its start in its data, its mode the deprecated name; the Circuit project\'s text in its start\'s words', async () => {
  const c = await ok('new_project', { name: 'c1', start: 'circuit' });
  assert.equal(c.text, 'Empty Circuit project \'c1\' made (a design and simulation project). Add its drawings with new_source, then set_top.');
  assert.deepEqual([c.data.start, c.data.mode], ['circuit', 'circuit']);
  const s = await ok('new_project', { name: 's1', start: 'single', board: 'basys2' });
  assert.deepEqual([s.data.start, s.data.mode], ['single', 'board']);
  const m = await ok('new_project', { name: 'm1', start: 'multi' });
  assert.deepEqual([m.data.start, m.data.mode], ['multi', 'system']);
  const a = await ok('new_project', { name: 'a1', start: 'single', board: 'arduino-uno' });
  assert.deepEqual([a.data.start, a.data.mode], ['single', 'board']);
});

test('#7734 project_info and list_projects: each project\'s start, its mode kept beside it', async () => {
  assert.deepEqual(await said('c1'), { info: ['circuit', 'circuit'], listed: ['circuit', 'circuit'] });
  assert.deepEqual(await said('s1'), { info: ['single', 'board'], listed: ['single', 'board'] });
  // (begun with start multi, its bench still empty: no device on it, read so, format 6, #7925)
  assert.deepEqual(await said('m1'), { info: ['circuit', 'circuit'], listed: ['circuit', 'circuit'] });
  // (a processor board's single device project: a System of one node, a single device all the same, #5756)
  assert.deepEqual(await said('a1'), { info: ['single', 'board'], listed: ['single', 'board'] });
});

test('#7734 new_project_from_example: an example of each start, its start in its data and project_info\'s', async () => {
  const c = await ok('new_project_from_example', { name: 'xc', example: 'traffic-circuit' });
  assert.deepEqual([c.data.start, c.data.mode], ['circuit', 'circuit']);
  await ok('new_project_from_example', { name: 'xs', example: 'blinky-fpga' });
  assert.deepEqual(await said('xs'), { info: ['single', 'board'], listed: ['single', 'board'] });
  const a = await ok('new_project_from_example', { name: 'xa', example: 'blinky-arduino' });
  assert.deepEqual([a.data.start, a.data.mode], ['single', 'board']);
  await ok('new_project_from_example', { name: 'xm', example: 'uart-avr' });
  assert.deepEqual(await said('xm'), { info: ['multi', 'system'], listed: ['multi', 'system'] });
});

test('#7734 list_examples: each example\'s starts, its modes the deprecated names; start filters by them', async () => {
  const all = (await ok('list_examples')).data.examples;
  const of = n => all.find(e => e.name === n);
  assert.deepEqual([of('traffic-circuit').starts, of('traffic-circuit').modes], [['circuit'], ['circuit']]);
  assert.deepEqual([of('blinky-fpga').starts, of('blinky-fpga').modes], [['single'], ['board']]);
  assert.deepEqual([of('blinky-arduino').starts, of('blinky-arduino').modes], [['single'], ['board']]);
  assert.deepEqual([of('uart-avr').starts, of('uart-avr').modes], [['multi'], ['system']]);
  for (const start of ['circuit', 'single', 'multi']) {
    const some = (await ok('list_examples', { start })).data.examples;
    assert.ok(some.length > 0, start);
    assert.ok(some.every(e => e.starts.includes(start)), start);
  }
  // (its deprecated argument, mode, still answering: #6906's alias, warned)
  const old = await ok('list_examples', { mode: 'system' });
  assert.match(old.text, /^WARNING: mode is deprecated \(#6906\): give start/);
  assert.ok(old.data.examples.every(e => e.starts.includes('multi')));
  // (none of that start and Board Type: said in the start's words)
  const none = await ok('list_examples', { start: 'circuit', board_type: 'avr' });
  assert.equal(none.text, 'No example of that start and Board Type.');
});
