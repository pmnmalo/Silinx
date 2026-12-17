// MCP (#6812): set_process_properties' `emulator`, Try it's Watch and oscilloscope as the project keeps them
// (server/mcp-emulator-view.js): blinky-fpga's Watch and its scope's channels and settings saved for its top, said;
// one part changed, the others kept; a channel cleared; another module's apart; each refusal (a setting out of its
// range, a key that is no setting, given with another property).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-emu-view-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
const call = async (name, args) => {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { isError: !!r.isError, text: r.content[0].text, data: unlabelled(r.structuredContent) };
};
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const fails = async (name, args, message) => { const r = await call(name, args); assert.equal(r.isError, true, r.text); assert.equal(r.text, `${name}: ${message}`); };

test('#6812 set_process_properties emulator: the Watch and the oscilloscope kept for a module, said; changed in part; refused', async () => {
  await ok('new_project_from_example', { name: 'bb', example: 'blinky-fpga' });
  const r = await ok('set_process_properties', { project: 'bb', emulator: { watch: ['led', 'u_knight.pattern'], scope: { ch1: 'tick', ch2: 'led(0)', tdiv: 1e-5, edge: 'fall' } } });
  assert.equal(r.text, 'bb: Try it on top: Watch led, u_knight.pattern; oscilloscope CH1 tick, CH2 led(0), 10 µs/div, CH1 1 V/div, CH2 1 V/div, trigger CH1 falling at 1.5 V, auto.');
  assert.deepEqual(r.data, { project: 'bb', module: 'top', watch: ['led', 'u_knight.pattern'], scope: { ch1: 'tick', ch2: 'led(0)', tdiv: 1e-5, vdiv: 1, vdiv2: 1, on1: true, on2: true, pos1: 2, pos2: 2, source: 1, level: 1.5, edge: 'fall', mode: 'auto' } });
  assert.deepEqual((await P.readProject('bb')).emulator, { top: { watch: ['led', 'u_knight.pattern'], scope: { ch1: 'tick', ch2: 'led(0)', tdiv: 1e-5, edge: 'fall' } } });
  // its scope alone: the Watch kept; CH2 cleared; the trigger's level
  const s = await ok('set_process_properties', { project: 'bb', emulator: { scope: { ch2: null, level: 2, mode: 'single' } } });
  assert.equal(s.text, 'bb: Try it on top: Watch led, u_knight.pattern; oscilloscope CH1 tick, CH2 none, 10 µs/div, CH1 1 V/div, CH2 1 V/div, trigger CH1 falling at 2 V, single.');
  assert.deepEqual((await P.readProject('bb')).emulator.top, { watch: ['led', 'u_knight.pattern'], scope: { ch1: 'tick', tdiv: 1e-5, edge: 'fall', level: 2, mode: 'single' } });
  // another module's apart; an empty Watch dropped
  await ok('set_process_properties', { project: 'bb', emulator: { module: 'other', watch: ['x'] } });
  await ok('set_process_properties', { project: 'bb', emulator: { module: 'other', watch: [] } });
  assert.deepEqual(Object.keys((await P.readProject('bb')).emulator), ['top']);
  // refused, nothing written
  await fails('set_process_properties', { project: 'bb', emulator: { scope: { tdiv: 3e-6 } } }, 'emulator: scope.tdiv: a time base of 1e-8, 2e-8, 5e-8, 1e-7, 2e-7, 5e-7, 0.000001, 0.000002, 0.000005, 0.00001, 0.00002, 0.00005, 0.0001, 0.0002, 0.0005, 0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1 s a division');
  await fails('set_process_properties', { project: 'bb', emulator: { scope: { colour: 'red' } } }, 'emulator: scope.colour: not a setting of the oscilloscope (ch1, ch2, tdiv, vdiv, vdiv2, on1, on2, pos1, pos2, source, level, edge, mode)');
  await fails('set_process_properties', { project: 'bb', emulator: { scope: { ch1: 3 } } }, 'emulator: scope.ch1: a one-bit signal\'s name (led(0), tick), or null');
  await fails('set_process_properties', { project: 'bb', emulator: { watch: 'led' } }, 'emulator: watch: a list of signal names (led, u_u1.q)');
  await fails('set_process_properties', { project: 'bb', emulator: { speed: 2 } }, 'emulator: speed: not a setting of the emulator (watch, scope)');
  await fails('set_process_properties', { project: 'bb', optimization: 'area', emulator: { watch: [] } }, 'emulator: given alone');
  assert.deepEqual((await P.readProject('bb')).emulator.top.scope.level, 2);
});
