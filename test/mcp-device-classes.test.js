// list_devices says each device's class (#7899): of every FPGA and co-design board, every processor board and every family;
// its text marks a co-design device's, an FPGA's as before.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { BOARDS, FAMILIES } from '../core/devices.js';
import { MCU_BOARDS } from '../core/bench-doc.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-classes-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
async function ok(args) {
  const r = (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_devices', arguments: args } })).result;
  assert.ok(!r.isError, r.content[0].text);
  return { text: r.content[0].text, data: r.structuredContent };
}

test('#7899 list_devices: every board and family with its class; the Zynq-7000\'s the co-design devices, marked in the text', async () => {
  const { text, data } = await ok({});
  assert.deepEqual([data.boards.length, data.processorBoards.length, data.families.length], [BOARDS.length, MCU_BOARDS.length, FAMILIES.length]);
  const zynq = data.boards.filter((b) => b.class === 'codesign').map((b) => b.id);
  assert.deepEqual(zynq, ['zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7']);
  assert.ok(data.boards.every((b) => b.class === (zynq.includes(b.id) ? 'codesign' : 'fpga')));
  assert.ok(data.processorBoards.every((b) => b.class === 'mcu'));
  assert.deepEqual(data.families.filter((f) => f.class !== 'fpga').map((f) => [f.id, f.class]), [['zynq', 'codesign']]);
  const marked = text.split('\n').filter((l) => l.includes('[Co-design device]'));
  assert.deepEqual(marked.map((l) => l.trim().split(/[: ]/)[0]), ['zybo-z7', 'arty-z7', 'pynq-z1', 'pynq-z2', 'cora-z7', 'Zynq-7000']);
  assert.match(text, /^ {2}basys2: Digilent Basys2 \(/m);
});

test('#7899 list_devices of one family: its class', async () => {
  assert.deepEqual((await ok({ family: 'zynq' })).data.families.map((f) => f.class), ['codesign']);
  assert.deepEqual((await ok({ family: 'ice40' })).data.families.map((f) => f.class), ['fpga']);
});
