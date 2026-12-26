// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The examples' four-digit display on the UPduino v3's headers (#10933): the pins, the bench, a project made before; the builds in
// test/examples-boards-lib.mjs (ice40BoardTests).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EXAMPLES, exampleUcf } from './examples-lib.mjs';
import { scratchEnv } from './server-helpers.js';
import { mcpTools } from './mcp-tools.js';
import { findBoard, resolveBoard } from '../core/devices.js';
import { UPDUINO_J2, UPDUINO_J3 } from '../core/boards.js';
import { readPins } from '../core/constraints-format.js';
import { checkCircuit } from '../core/circuit-check.js';

const SHOW = EXAMPLES.filter((n) => !['gates-fpga', 'vga-fpga'].includes(n));
const pinsOf = (name) => { const u = exampleUcf(name, { board: 'upduino' }); return { a: readPins(u.device, u.text).assignments, unmatched: u.unmatched }; };
const DISPLAY = { seg: ['J2_19', 'J2_20', 'J2_21', 'J2_22', 'J2_23', 'J2_24', 'J3_6'], an: ['J3_9', 'J3_10', 'J3_11', 'J3_12'] };
const at = (n) => { const [, j, k] = /^J(\d)_(\d+)$/.exec(n); return (j === '2' ? UPDUINO_J2 : UPDUINO_J3)[k - 1]; };

let tmp, P, call;
before(async () => {
  tmp = await scratchEnv('silinx-upduino-display-');
  P = await import('../server/projects.js');
  const { handle } = await import('../server/mcp.js');
  const { ok } = mcpTools(handle);
  call = async (name, args) => (await ok(name, args)).text;
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#10933 the display on header pins no other part of the board has, active low', () => {
  const res = findBoard('upduino').resources;
  for (const [name, on] of Object.entries(DISPLAY)) {
    const r = res.find((x) => x.name === name);
    assert.deepEqual([r.pins, r.group, r.extra, r.verified], [on.map(at), '7-segment', { activeLow: true }, false], name);
  }
  const all = res.flatMap((r) => r.pins);
  assert.equal(new Set(all).size, all.length);
});

test('#10933 every example with a display has its segments and its digits there, no pin twice', () => {
  for (const name of SHOW) {
    const { a, unmatched } = pinsOf(name), locs = Object.values(a).map((x) => x.loc);
    assert.equal(new Set(locs).size, locs.length, name);
    assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((k) => a[`seg<${k}>`].loc), DISPLAY.seg.map(at), name);
    assert.deepEqual([0, 1, 2, 3].map((k) => a[`an<${k}>`].loc), DISPLAY.an.map(at), name);
    assert.deepEqual([a.dp?.loc, unmatched], [undefined, ['dp']], name);
  }
});

test('#10933 New Project: the bench has the four digits, whole, and checks with nothing to say; the point left warned', async () => {
  const said = await call('new_project_from_example', { example: 'clock-fpga', name: 'Clock', board: 'upduino' });
  assert.deepEqual(said.split('\n').filter((l) => /^WARNING/.test(l)), [POINT]);
  const m = JSON.parse(await P.readFile('Clock', 'bench.circ.json'));
  assert.equal(m.parts.filter((p) => p.type === 'seg7-ca').length, 4);
  assert.deepEqual(checkCircuit(m).filter((d) => d.severity !== 'info'), []);
});
const POINT = 'WARNING: upduino/constraints/digital_clock.pcf: the tinyVision.ai UPduino v3 has no part for dp: left unconnected (I/O Pin Planning puts them on a connector\'s pins)';

test('#10933 a project made before, without the display, opened: its constraints, its bench and every file as they were', async () => {
  const project = 'Before', all = async () => Object.fromEntries(await Promise.all((await P.fileTree(project)).map(async (f) => [f, await P.readFile(project, f)])));
  const res = findBoard('upduino').resources, had = [...res];
  try {
    res.splice(0, res.length, ...had.filter((r) => !DISPLAY[r.name]));   // (the board's description until #10933)
    await call('new_project_from_example', { example: 'blinky-fpga', name: project, board: 'upduino' });
  } finally { res.splice(0, res.length, ...had); }
  const files = await all(), pcf = Object.keys(files).find((f) => f.endsWith('.pcf'));
  assert.deepEqual(Object.keys(readPins(resolveBoard('upduino').device, files[pcf]).assignments).filter((n) => /^(seg|an|dp)/.test(n)), []);
  assert.ok(!JSON.parse(files['bench.circ.json']).parts.some((p) => p.type === 'seg7-ca'));
  await call('project_info', { project });
  await call('check_drawing', { project, file: 'bench.circ.json' });
  await call('check_constraints', { project });
  assert.deepEqual(await all(), files);
});
