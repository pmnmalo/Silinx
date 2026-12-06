// The MCP server on the EDGE Spartan 6 (#7364's phase 3; #2674: what the interface does): list_devices lists the board and
// its XC6SLX9-2 in TQG144; a project from an example on it implements with the Silinx toolchain (its Spartan-6 back end on
// the TQG144's description and pads, the -2 grade's timing) to a bitstream, with no warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-edge-spartan6-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
const { readBit6 } = await import('../packages/silinx-fpga/src/fpga/s6/bitstream.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };

test('list_devices: the EDGE Spartan 6 and its XC6SLX9-2 in TQG144', async () => {
  const r = await ok('list_devices');
  assert.deepEqual(r.data.boards.filter(b => b.id === 'edge-spartan6').map(b => [b.id, b.device, b.experimental]), [['edge-spartan6', 'xc6slx9tqg144-2', undefined]]);
  assert.match((await ok('list_devices', { family: 'spartan6' })).text, /^ {4}xc6slx9: .*tqg144.*-2/m);
});

test('run_process bitstream on the EDGE Spartan 6: the Silinx toolchain\'s Spartan-6 flow on the TQG144 at -2, its bitstream, no warning', { timeout: 600000 }, async () => {
  await ok('new_project_from_example', { name: 'edge', example: 'blinky-fpga', board: 'edge-spartan6' });
  const r = await ok('run_process', { project: 'edge', process: 'bitstream', toolchain: 'silinx', log_lines: 400 });
  assert.equal(r.data.ok, true, r.text);
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
  const log = r.data.log.join('\n');
  assert.match(log, /Device: xc6slx9tqg144-2: the Spartan-6: synthesis, /);
  assert.match(log, /^Packed and placed \d+ sites by nextpnr in /m);
  assert.match(log, /All signals are completely routed\./);
  assert.match(log, /All constraints were met\./);
  assert.match(log, /Bitstream: build\/\w+\.bit \(\d+ bytes, every feature in the bit database\)/);
  // the bitstream's header the TQG144's part, the XC6SLX9's IDCODE; its PROM bitstream (StartUpClk Cclk) and no .bin (its
  // flash is openFPGALoader's, from the .bit)
  const top = (await P.readProject('edge')).top, build = path.join(P.projectDir('edge'), 'build');
  const bit = readBit6(fs.readFileSync(path.join(build, `${top}.bit`)));
  assert.deepEqual([bit.header.b, bit.device.device], ['6slx9tqg144', 'xc6slx9']);
  assert.equal(readBit6(fs.readFileSync(path.join(build, `${top}_prom.bit`))).startupClk, 'Cclk');
  assert.ok(!fs.existsSync(path.join(build, `${top}_prom.bin`)));
  assert.equal(r.data.log.at(-1), `Bitstream: <workspace>/edge/build/${top}.bit`);
});
