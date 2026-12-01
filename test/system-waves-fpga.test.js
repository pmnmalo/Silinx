// An FPGA node's waves in a Simulate run (#6651, the bench's Simulate on one time scale): its top's every output recorded
// (core/system-sim-compiled.js recordedPins: its links' first, then the others, each bit; its clock and inputs left out),
// its linked inputs as their links reach them; the MCP's simulate of uart-avr: the FPGA's LEDs, display and tx in the VCD
// beside the Uno's pins and each UART link's bytes, on one time scale; an Emulate run's FPGA its linked pins alone.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { recordedPins } from '../core/system-sim-compiled.js';
import { readVcd } from '../core/vcd.js';
import { scratchEnv } from './server-helpers.js';

const JSON_ = { modules: { top: { ports: {
  clk: { direction: 'input', bits: [2] }, rx: { direction: 'input', bits: [3] }, tx: { direction: 'output', bits: [4] },
  led: { direction: 'output', bits: [5, 6, 7] }, sda: { direction: 'inout', bits: [8] },
} } } };

test('#6651 recordedPins: its links\' pins first, then every other output and inout, each bit; no input, no clock', () => {
  assert.deepEqual(recordedPins(JSON_, 'top', ['led[1]'], 'clk'), ['led[1]', 'tx', 'led[0]', 'led[2]', 'sda']);
  assert.deepEqual(recordedPins(JSON_, 'top', [], 'clk'), ['tx', 'led[0]', 'led[1]', 'led[2]', 'sda']);
  // (a top not in the netlist: its links' pins alone)
  assert.deepEqual(recordedPins(JSON_, 'nope', ['tx']), ['tx']);
});

let tmp;
before(async () => { tmp = await scratchEnv('silinx-waves-fpga-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('#6651 the MCP\'s simulate of uart-avr: the FPGA\'s every output, its rx, the Uno\'s pins and the links\' bytes in one VCD', async () => {
  const { handle } = await import('../server/mcp.js');
  const P = await import('../server/projects.js');
  let id = 0;
  const call = async (name, args) => (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  assert.equal((await call('new_project_from_example', { example: 'uart-avr', name: 'wf' })).isError, false);
  const r = await call('simulate', { project: 'wf', time_ns: 3e6 });
  assert.equal(r.isError, false, r.content[0].text);
  const vcd = readVcd(fs.readFileSync(path.join(P.projectDir('wf'), r.structuredContent.vcd), 'utf8'));
  const of = (scope) => [...vcd.signals.keys()].filter((n) => n.split('.').at(-2) === scope).map((n) => n.split('.').pop());
  const fpga = of('fpga');
  assert.equal(new Set(fpga).size, fpga.length, `each pin once (${fpga.join(' ')})`);
  // (its tx and rx, linked; its LEDs, its display's segments and digits, not linked: each bit)
  for (const p of ['tx', 'rx', 'led[0]', 'led[7]', 'seg[0]', 'an[0]']) assert.ok(fpga.includes(p), `${p} among ${fpga.join(' ')}`);
  assert.ok(!fpga.includes('clk'), 'no clock');
  // (the links' lines and their bytes, the Uno's pins beside: one time scale, the VCD's)
  assert.deepEqual(of('links').filter((n) => /_byte$/.test(n)).length, of('links').length / 2);
  assert.ok(of('uno').includes('D1'));
  assert.equal(vcd.timescale, '1ps');
  assert.deepEqual(r.structuredContent.warnings, []);
});
