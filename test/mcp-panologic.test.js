// The MCP server on the Pano Logic G1 (#10099, #2674), the one FPGA board with no drawing (#10667): new_project and
// new_project_from_example make a project on it, set_design_properties moves one to it; its bench holds the board's chip
// alone, checked, its example compiled; every result's warnings too.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-panologic-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const ok = async (name, args = {}) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal(r.isError, false, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
};
const said = (text) => text.split('\n').filter((l) => /WARNING|ERROR/.test(l));
const bench = (name) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'bench.circ.json'), 'utf8'));
const chips = (name) => bench(name).parts.map((p) => [p.type, p.speed, p.module]);

test('#10099 new_project on the Pano Logic G1: its device, no warning', async () => {
  const r = await ok('new_project', { name: 'empty', board: 'panologic-g1' });
  assert.match(r.text, /^Empty project 'empty' made: panologic-g1 \(xc3s1600efg320-5\)\. /);
  assert.deepEqual(said(r.text), []);
  assert.deepEqual((await P.readProject('empty')).device, { family: 'spartan3e', part: 'xc3s1600e', package: 'fg320', speed: '-5' });
});

test('#10099 an example on it: the parts it lacks said, its chip alone on the bench, checked and compiled with no warnings', async () => {
  const r = await ok('new_project_from_example', { name: 'blinky', example: 'blinky-fpga', board: 'panologic-g1' });
  assert.deepEqual(said(r.text), ['WARNING: xc3s1600e/constraints/top.ucf: the Pano Logic G1 has no part for sw<0..3>, btn<1>, led<3..7>, seg<0..6>, dp, an<0..3>: '
    + 'left unconnected (I/O Pin Planning puts them on a connector\'s pins)']);
  assert.deepEqual(chips('blinky'), [['chip:xc3s1600e-fg320', '-5', 'top']]);
  assert.deepEqual(said((await ok('check_drawing', { project: 'blinky', file: 'bench.circ.json' })).text), []);
  const c = await ok('check_syntax', { project: 'blinky' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
});

test('#10099 a Nexys2\'s project moved to it: its board on the bench the chip now, no warning', async () => {
  await ok('new_project_from_example', { name: 'moved', example: 'gates-fpga', board: 'nexys2' });
  const r = await ok('set_design_properties', { project: 'moved', board: 'panologic-g1', update_constraints: true });
  assert.match(r.text, /its bench bench\.circ\.json: its Digilent Nexys2 the XC3S1600E FG320 now, where it was/);
  assert.deepEqual(said(r.text), []);
  assert.deepEqual(chips('moved').map((x) => x[0]), ['chip:xc3s1600e-fg320']);
});
