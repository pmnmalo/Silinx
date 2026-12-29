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
  assert.deepEqual((await bench('Ap2')).cables, [{ id: 'serial', a: 'nano.Serial', b: 'fpga.uart', shifter: true }]);
});

test('#10121 an Uno a Mega 2560: its firmware built for the ATmega328P taken off, the next build the ATmega2560\'s; one given elsewhere, a warning; back to an Uno the same', async () => {
  await mcp('new_project', { name: 'Ap4', board: 'arduino-uno' });
  await P.writeFile('Ap4', 'uno/build/blink.hex', ':00000001FF\n');
  const change = async (to) => {
    const m = await bench('Ap4'), p = m.parts[0], calls = [], said = [];
    const r = M.changedProcessorPart(m, p.id, to, { taken: [] });
    const moved = { ...hooks(calls, said), moveFolder: async (a, b) => { await P.renameFile('Ap4', a, b); return [`moved ${a} ${b}`]; } };
    await A.changeProcessor(P, 'Ap4', m, p, r, moved);
    return said;
  };
  assert.deepEqual(await change('arduino-mega'), ['uno: its Arduino Uno the Arduino Mega 2560 now, where it was', 'moved uno mega',
    'mega: its firmware mega/build/blink.hex was the ATmega328P\'s: its next Build, or its next run, makes the ATmega2560\'s']);
  assert.deepEqual([(await P.fileTree('Ap4')).filter((f) => f.startsWith('mega/')), (await P.readProject('Ap4')).board], [['mega/blink.asm'], 'arduino-mega']);
  // (a .hex of the user's own, not in the build folder: kept, said)
  const m = await bench('Ap4');
  await P.writeFile('Ap4', 'bench.circ.json', JSON.stringify({ ...m, parts: m.parts.map((p) => ({ ...p, firmware: 'mega/given.hex' })) }));
  assert.deepEqual((await change('arduino-uno')).at(-1), 'WARNING: uno: its program uno/given.hex was built for the ATmega2560: build it again for the ATmega328P');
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

// (a followed project's writes are refused, whoever edits it: before, the console said the device changed, then the refusal)
test('#11687 a change whose bench cannot be written says nothing of it, the refusal its error; the bench as it was: an FPGA, a processor board, a single device', async () => {
  await mcp('new_project_from_example', { example: 'uart-fpga-pico', name: 'No1' });
  await mcp('new_project_from_example', { example: 'uart-avr', name: 'No2' });
  await mcp('new_project_from_example', { example: 'gates-fpga', name: 'No3' });
  const store = { ...P, writeFile: async () => { throw new Error('read only'); } };
  for (const [name, label, change, by] of [
    ['No1', 'fpga', A.changeNode, (m, p) => C.changedBenchPart(m, p.id, { board: 'basys3' })],
    ['No2', 'uno', A.changeProcessor, (m, p) => M.changedProcessorPart(m, p.id, 'arduino-nano', { taken: ['fpga'] })],
    ['No3', null, A.changeSingle, (m, p) => C.changedBenchPart(m, p.id, { board: 'basys3' })],
  ]) {
    const text = await P.readFile(name, 'bench.circ.json'), m = await bench(name), p = m.parts.find((x) => (label ? x.label === label : C.isFpgaDevice(x)));
    const r = by(m, p), calls = [], said = [];
    assert.match(r.lines[0], / now, where it was$/, name);
    await assert.rejects(change(store, name, m, p, r, hooks(calls, said)), { message: 'read only' }, name);
    assert.deepEqual([said, calls], [[], []], name);
    assert.equal(await P.readFile(name, 'bench.circ.json'), text, name);
  }
});
