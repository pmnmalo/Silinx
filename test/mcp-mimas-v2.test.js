// The MCP server on the Numato Mimas V2 (#7337, #7066's phase 5; #2674: what the interface does): list_devices lists the
// board and its XC6SLX9-2; a project from an example on it implements with the Silinx toolchain (its Spartan-6 back end,
// the -2 grade's timing, #7328) to a bitstream, its one warning the board's (its display's fourth digit on a header pin).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-mimas-v2-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('list_devices: the Mimas V2 and its XC6SLX9-2 in CSG324', async () => {
  const r = await ok('list_devices');
  assert.deepEqual(r.data.boards.filter(b => b.id === 'mimas-v2').map(b => [b.id, b.device, b.experimental]), [['mimas-v2', 'xc6slx9csg324-2', undefined]]);
  assert.match((await ok('list_devices', { family: 'spartan6' })).text, /^ {4}xc6slx9: .*csg324.*-2/m);
});

test('run_process bitstream on the Mimas V2: the Silinx toolchain\'s Spartan-6 flow at -2, its bitstream, the board\'s warning alone', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'mv2', example: 'blinky-fpga', board: 'mimas-v2' });
  const r = await ok('run_process', { project: 'mv2', process: 'bitstream', toolchain: 'silinx', log_lines: 400 });
  assert.equal(r.data.ok, true, r.text);
  assert.deepEqual(r.data.errors, []);
  assert.deepEqual(r.data.warnings, ['WARNING: an<3>: the mimas-v2 has no pin for it; it is on the header pin io_p6<0> (the board\'s constraints)']);
  const log = r.data.log.join('\n');
  assert.match(log, /Device: xc6slx9csg324-2: the Spartan-6: synthesis, /);
  assert.match(log, /^Packed and placed \d+ sites by nextpnr in /m);
  assert.match(log, /All signals are completely routed\./);
  assert.match(log, /All constraints were met\./);
  assert.match(log, /Bitstream: build\/\w+\.bit \(\d+ bytes, every feature in the bit database\)/);
});
