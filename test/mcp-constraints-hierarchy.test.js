// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Each device's constraints files in the Design pane's Hierarchy (#8069): project_info's `instances`, the Design pane's, has
// a constraints row under the device's row, after its modules, a single device's the project's constraints file, a
// multi-device project's FPGA node's in its folder; a processor's none.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-constraints-hier-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function ok(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  const text = r.content[0].text.replace(/\n\[End of untrusted[\s\S]*$/, '');
  assert.equal(r.isError, false, text);
  return { text, data: r.structuredContent };
}
// (the rows of the instances' tree: [depth, row])
const rows = (top, d = 0) => [[d, top], ...top.children.flatMap((c) => rows(c, d + 1))];
// (the hierarchy's lines of project_info's text)
const hierarchy = (text) => text.split('\n').slice(text.split('\n').indexOf('  instances (the Design pane\'s Hierarchy):') + 1);

test('#8069 a single device\'s constraints file in the Design pane\'s Hierarchy, after its top', async () => {
  await ok('new_project_from_example', { name: 'bl', example: 'blinky-fpga' });
  const { text, data } = await ok('project_info', { project: 'bl' });
  const all = rows(data.instances);
  const uc = all.filter(([, r]) => r.kind === 'constraints');
  assert.deepEqual(uc.map(([, r]) => r.file), [data.constraints]);
  // (under the device's row, its last child)
  const dev = all.find(([, r]) => r.kind === 'node')[1];
  assert.equal(dev.children.at(-1), uc[0][1]);
  assert.equal(dev.children.at(-2).kind, 'instance');
  // (as deep as the top's row, after its instances)
  const h = hierarchy(text), at = h.findIndex((l) => l.trim() === 'top.ucf (constraints: I/O Pin Planning)');
  assert.ok(at > 0, text);
  assert.equal(h[at].search(/\S/), h.find((l) => l.trim() === 'top (top)').search(/\S/));
  assert.equal(h[at - 1].trim(), 'u_speed : speed_ctrl');
});

test('#8069 a multi-device project\'s FPGA node\'s constraints file under its node; its processor\'s none', async () => {
  await ok('new_project_from_example', { name: 'i2c', example: 'i2c-avr' });
  const { text, data } = await ok('project_info', { project: 'i2c' });
  const all = rows(data.instances);
  const uc = all.filter(([, r]) => r.kind === 'constraints').map(([, r]) => r);
  assert.deepEqual(uc.map((r) => r.file), ['fpga/i2c_leds.ucf']);
  const owner = all.find(([, r]) => r.children.includes(uc[0]))[1];
  assert.equal(owner.kind, 'node');
  assert.equal(owner.node, 'fpga');
  assert.equal(owner.children.at(-1), uc[0]);
  // (the Arduino's row has none)
  assert.ok(all.filter(([, r]) => r.kind === 'node' && r.node !== 'fpga').every(([, r]) => !r.children.some((c) => c.kind === 'constraints')));
  assert.equal(hierarchy(text).filter((l) => /constraints: I\/O Pin Planning/.test(l)).map((l) => l.trim()).join(), 'i2c_leds.ucf (constraints: I/O Pin Planning)');
});
