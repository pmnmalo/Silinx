// What a project begins with and what it holds in the MCP's outputs (#7734; no project type, #7925 A2c): new_project's
// start (circuit, single, multi) only chooses what it begins with; project_info, list_projects, new_project and
// new_project_from_example say what its bench holds (its devices), never a start, a mode or a kind; list_examples each
// example's `starts`, no `modes`. Every start: an empty one with no device, an empty single device, an empty multi-device
// start, a processor board's, an example of each start.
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
// (what a project's bench holds, as project_info and list_projects give it: its devices' boards, no type)
const said = async (name) => {
  const info = (await ok('project_info', { project: name })).data;
  const listed = (await ok('list_projects')).data.projects.find(p => p.name === name);
  for (const k of ['start', 'mode', 'kind']) assert.ok(!(k in info) && !(k in listed), `${name}: ${k}`);
  return { info: info.devices.map(d => d.board), listed: listed.devices.map(d => d.board) };
};
const untyped = (d) => ['start', 'mode', 'kind', 'profile'].filter(k => k in d);

test('#7734 #7925 new_project: no type in its data, its text what its bench holds', async () => {
  const c = await ok('new_project', { name: 'c1', start: 'circuit' });
  assert.equal(c.text, 'Empty project \'c1\' made: no device on its bench. Add its drawings with new_source, then set_top.');
  assert.deepEqual([untyped(c.data), c.data.devices], [[], []]);
  const s = await ok('new_project', { name: 's1', start: 'single', board: 'basys2' });
  assert.deepEqual(untyped(s.data), []);
  const m = await ok('new_project', { name: 'm1', start: 'multi' });
  assert.deepEqual([untyped(m.data), m.data.devices], [[], []]);
  const a = await ok('new_project', { name: 'a1', start: 'single', board: 'arduino-uno' });
  assert.deepEqual(untyped(a.data), []);
});

test('#7734 #7925 project_info and list_projects: each project\'s devices, no type', async () => {
  assert.deepEqual(await said('c1'), { info: [], listed: [] });
  const s1 = await said('s1');
  assert.deepEqual([s1.info.length, s1.listed.length], [1, 1]);
  // (begun with start multi, its bench still empty: no device on it, format 6, #7925)
  assert.deepEqual(await said('m1'), { info: [], listed: [] });
  // (a processor board's project: its board alone on its bench, #5756)
  assert.deepEqual(await said('a1'), { info: ['arduino-uno'], listed: ['arduino-uno'] });
});

test('#7734 #7925 new_project_from_example: an example of each start, no type in its data; its devices in project_info\'s', async () => {
  const c = await ok('new_project_from_example', { name: 'xc', example: 'traffic-circuit' });
  assert.deepEqual(untyped(c.data), []);
  assert.deepEqual(await said('xc'), { info: [], listed: [] });
  await ok('new_project_from_example', { name: 'xs', example: 'blinky-fpga' });
  assert.equal((await said('xs')).info.length, 1);
  const a = await ok('new_project_from_example', { name: 'xa', example: 'blinky-arduino' });
  assert.deepEqual(untyped(a.data), []);
  await ok('new_project_from_example', { name: 'xm', example: 'uart-avr' });
  assert.ok((await said('xm')).info.length >= 2);
});

test('#7734 #7925 list_examples: each example\'s starts, no modes; start filters by them, mode unknown', async () => {
  const all = (await ok('list_examples')).data.examples;
  const of = n => all.find(e => e.name === n);
  assert.deepEqual([of('traffic-circuit').starts, 'modes' in of('traffic-circuit')], [['circuit'], false]);
  assert.deepEqual(of('blinky-fpga').starts, ['single']);
  assert.deepEqual(of('blinky-arduino').starts, ['single']);
  assert.deepEqual(of('uart-avr').starts, ['multi']);
  for (const start of ['circuit', 'single', 'multi']) {
    const some = (await ok('list_examples', { start })).data.examples;
    assert.ok(some.length > 0, start);
    assert.ok(some.every(e => e.starts.includes(start)), start);
  }
  const old = await call('list_examples', { mode: 'system' });
  assert.deepEqual([old.isError, old.text], [true, 'list_examples: unknown mode']);
  // (none of that start and Board Type: said in the start's words)
  const none = await ok('list_examples', { start: 'circuit', board_type: 'avr' });
  assert.equal(none.text, 'No example of that start and Board Type.');
});
