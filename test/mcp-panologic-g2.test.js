// The MCP server on the Pano Logic G2 (#12105, #2674): list_devices has it with its two revisions; new_project makes a project on
// either; a design on its clock, button and LEDs is checked and simulated, in VHDL and in Verilog, its chip alone on the bench (no
// drawing of the board yet); an example's missing parts said; Implement refused, the Silinx toolchain having neither part.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { BLINK } from './panologic-g2-designs.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-panologic-g2-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { call, ok } = mcpTools(handle);
const said = (text) => text.split('\n').filter((l) => /WARNING|ERROR/.test(l));
const chips = (name) => JSON.parse(fs.readFileSync(path.join(P.projectDir(name), 'bench.circ.json'), 'utf8')).parts.map((p) => [p.type, p.speed]);

test('#12105 list_devices: the Pano Logic G2, its two revisions, and both parts', async () => {
  const t = (await ok('list_devices')).text;
  assert.match(t, /^ {2}panologic-g2: Pano Logic G2 \(150 .*100 .*\)/m);
  const d = await ok('list_devices', { family: 'spartan6' });
  for (const part of ['xc6slx100', 'xc6slx150']) assert.ok(JSON.stringify(d.data).includes(part), part);
});

test('#12105 new_project on each revision: its device, its chip alone on the bench, no warning', async () => {
  for (const [variant, part] of [['150', 'xc6slx150'], ['100', 'xc6slx100']]) {
    const r = await ok('new_project', { name: `g2-${variant}`, board: 'panologic-g2', variant });
    assert.match(r.text, new RegExp(`^Empty project 'g2-${variant}' made: panologic-g2 \\(${part}fgg484-2\\)\\. `));
    assert.deepEqual(said(r.text), []);
    assert.deepEqual((await P.readProject(`g2-${variant}`)).device, { family: 'spartan6', part, package: 'fgg484', speed: '-2' });
    assert.deepEqual(chips(`g2-${variant}`), [[`chip:${part}-fgg484`, '-2']]);
  }
});

for (const [lang, d] of Object.entries(BLINK)) test(`#12105 a design on its clock, button and LEDs in ${lang}: checked and simulated, no warnings; Implement refused`, async () => {
  const project = `blink-${lang}`;
  await ok('new_project', { name: project, board: 'panologic-g2', language: lang });
  const root = (await ok('project_info', { project })).text;
  assert.deepEqual(said(root), []);
  await ok('write_file', { project, path: `xc6slx150/src/${d.file}`, text: d.text });
  await ok('write_file', { project, path: `xc6slx150/sim/${d.tb}`, text: d.bench });
  await ok('set_top', { project, top: 'blink' });
  const c = await ok('check_syntax', { project });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('simulate', { project, top: 'tb_blink', time_ns: 5000 });
  assert.match(s.text, /blink done/);
  assert.deepEqual(said(s.text), []);
  const r = await call('run_process', { project, process: 'implement' });
  assert.equal(r.isError, true);
  assert.match(r.text, /not the xc6slx150/);
});

test('#12105 an example on it: the parts it lacks said, compiled with no warnings', async () => {
  const r = await ok('new_project_from_example', { name: 'blinky', example: 'blinky-fpga', board: 'panologic-g2' });
  assert.deepEqual(said(r.text), ['WARNING: xc6slx150/constraints/top.ucf: the Pano Logic G2 has no part for sw<0..3>, btn<1>, led<3..7>, seg<0..6>, dp, an<0..3>: '
    + 'left unconnected (I/O Pin Planning puts them on a connector\'s pins)']);
  const c = await ok('check_syntax', { project: 'blinky' });
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
});
