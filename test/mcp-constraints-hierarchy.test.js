// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Each device's pins in the Design pane's Hierarchy (#8302 phase 2): project_info's `instances`, the Design pane's, has its
// constraints files as no rows (#8069's gone); a device's top's row has `pins`, its constraints file, said
// `[I/O Pins: <file>]` (the Design pane's [I/O Pins] tag): a single device's, a multi-device project's FPGA node's; a
// module that is not a top, a processor's, none.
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

test('#8302 a single device\'s top row has its pins, no constraints row', async () => {
  await ok('new_project_from_example', { name: 'bl', example: 'blinky-fpga' });
  const { text, data } = await ok('project_info', { project: 'bl' });
  const all = rows(data.instances).map(([, r]) => r);
  assert.deepEqual(all.filter((r) => r.kind === 'constraints'), []);
  assert.deepEqual(all.filter((r) => r.pins).map((r) => [r.module, r.top, r.pins]), [['top', true, data.constraints]]);
  assert.equal(data.constraints, 'basys2/constraints/top.ucf');
  const h = hierarchy(text).map((l) => l.trim());
  assert.ok(h.includes('top (top) [I/O Pins: basys2/constraints/top.ucf]'), text);
  assert.equal(h.filter((l) => /I\/O Pins|\.ucf/.test(l)).length, 1);
});

test('#8302 a multi-device project\'s FPGA node\'s top has its pins; its processor\'s none', async () => {
  await ok('new_project_from_example', { name: 'i2c', example: 'i2c-avr' });
  const { text, data } = await ok('project_info', { project: 'i2c' });
  const all = rows(data.instances).map(([, r]) => r);
  assert.deepEqual(all.filter((r) => r.kind === 'constraints'), []);
  const at = all.filter((r) => r.pins);
  assert.deepEqual(at.map((r) => [r.module, r.pins]), [['i2c_leds', 'fpga/i2c_leds.ucf']]);
  assert.equal(all.find((r) => r.children.includes(at[0])).node, 'fpga');
  assert.deepEqual(hierarchy(text).filter((l) => /I\/O Pins/.test(l)).map((l) => l.trim()), ['i2c_leds (top) [I/O Pins: fpga/i2c_leds.ucf]']);
});
