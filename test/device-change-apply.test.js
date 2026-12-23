// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Change… a device's steps, once (#7731, core/device-change-apply.js): over a project store, its side's own work in hooks.
// A multi-device FPGA to a Basys 3: its lines in order (the change's, the folder's, its constraints'), the bench written,
// its constraints in the new format, its folder not moved (its name kept); a processor board to a Nano: its name and its
// folder following its board, its program kept; a single device: its target set by setSingle, then its constraints; the
// ports the hook's. The interface and the MCP's change_device call these (UI device-change-*, mcp-device-change).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';
import * as A from '../core/device-change-apply.js';
import * as C from '../core/device-change.js';
import * as M from '../core/device-change-mcu.js';
import { normalizeCircuit } from '../core/circuit.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-device-change-apply-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));
const P = await import('../server/projects.js');
const { handle } = await import('../server/mcp.js');
const mcp = async (name, args) => (await handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })).result;
const bench = async (name) => normalizeCircuit(JSON.parse(await P.readFile(name, 'bench.circ.json')));
// hooks recording what they were asked
function hooks(calls, said) {
  return {
    say: (...l) => said.push(...l),
    ports: async (top, label) => { calls.push(['ports', top, label]); return { line: `${label}: no ports here` }; },
    moveFolder: async (from, to) => { calls.push(['moveFolder', from, to]); return [`moved ${from} ${to}`]; },
    afterLanguage: async () => { calls.push(['afterLanguage']); return []; },
    setSingle: async (r) => { calls.push(['setSingle', r.target.board?.id ?? null]); return ['set']; },
  };
}

test('#7731 changeNode: a multi-device FPGA another board, its lines in order, the bench written, its ports the hook\'s', async () => {
  await mcp('new_project_from_example', { example: 'uart-fpga-pico', name: 'Ap1' });
  const m = await bench('Ap1'), p = m.parts.find((x) => x.label === 'fpga');
  const r = C.changedBenchPart(m, p.id, { board: 'basys3' });
  const calls = [], said = [];
  const out = await A.changeNode(P, 'Ap1', m, p, r, hooks(calls, said));
  assert.deepEqual(out, { device: 'fpga', constraints: 'fpga/uart.xdc' });
  assert.deepEqual(said, [...r.lines, 'fpga: no ports here',
    "fpga/uart.vhd: CLK_HZ = 100_000_000, the Digilent Basys 3's clock and inputs (the defaults of its generics)."]);   // (#9804)
  assert.deepEqual(calls, [['ports', 'uart', 'fpga']]);
  assert.equal((await bench('Ap1')).parts.find((x) => x.label === 'fpga').type, 'fpga-basys3');
});

test('#7731 changeProcessor: an Uno a Nano, its name and folder following, its program kept, said in order', async () => {
  await mcp('new_project_from_example', { example: 'uart-avr', name: 'Ap2' });
  const m = await bench('Ap2'), p = m.parts.find((x) => x.label === 'uno');
  const r = M.changedProcessorPart(m, p.id, 'arduino-nano', { taken: ['fpga'] });
  const calls = [], said = [];
  const out = await A.changeProcessor(P, 'Ap2', m, p, r, hooks(calls, said));
  assert.deepEqual(out, { device: 'nano', board: 'arduino-nano' });
  assert.deepEqual(said, ['uno: its Arduino Uno the Arduino Nano now, where it was', 'moved uno nano', 'nano: its program nano/build/hello.hex kept']);
  assert.deepEqual(calls, [['moveFolder', 'uno', 'nano']]);
  assert.deepEqual((await bench('Ap2')).cables, [{ id: 'serial', a: 'nano.Serial', b: 'fpga.uart' }]);
});

test('#7731 changeSingle: its bench, setSingle, then its constraints; its language line left to setSingle', async () => {
  await mcp('new_project_from_example', { example: 'gates-fpga', name: 'Ap3' });
  const m = await bench('Ap3'), p = m.parts[0];
  const r = C.changedBenchPart(m, p.id, { board: 'basys2', variant: '100' }, { lang: 'verilog', wasLang: 'vhdl-93' });
  const calls = [], said = [];
  await A.changeSingle(P, 'Ap3', m, p, r, hooks(calls, said));
  assert.deepEqual(calls, [['setSingle', 'basys2'], ['ports', 'gates', 'basys2']]);
  assert.ok(!said.some((l) => /: its language .+ now$/.test(l)), said.join('\n'));
  assert.deepEqual(said.slice(-2), ['set', 'basys2: no ports here']);
});
