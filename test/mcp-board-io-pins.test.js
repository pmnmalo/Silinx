// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's circuit tools on a board's own I/O pins (#8931, core/circuit-boards.js ioPins): blinky-fpga's bench (a single
// device's Basys2) given an oscilloscope by edit_circuit, its CH1 wired to the board's LED0 by name; check_drawing clean;
// try_it measures the design's led<0> there; circuit_parts lists the pins; a switch's output wired to LED1 a short, said by
// the check and refused by try_it; a pin the board has not refused with its pins; #8971: a scope on the board's MCLK sees
// its clock tick, a switch's output on BTN0, its button's, a short.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-board-io-pins-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const last = (r) => r.text.split('\n').at(-1);

test('#8931 edit_circuit wires an oscilloscope to a board\'s LED0; Check clean; try_it measures the design\'s led<0> there', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'io' });
  const e = await ok('edit_circuit', { project: 'io', path: 'bench.circ.json', operations: [{ op: 'add', type: 'oscilloscope', at: [20, 40], id: 'OSC1' }, { op: 'wire', from: 'OSC1.CH1', to: 'F1.LED0' }] });
  assert.equal(e.text, 'OSC1 (oscilloscope) added\nw1 wired from "OSC1.CH1" to "F1.LED0"\nProcess "Check Circuit" of bench.circ.json completed successfully.');
  assert.equal(last(await ok('check_drawing', { project: 'io', file: 'bench.circ.json' })), 'Process "Check Circuit" of bench.circ.json completed successfully.');
  const t = await ok('try_it', { project: 'io', bench: true, time_ns: 20e6 });
  assert.deepEqual(t.text.split('\n').slice(1, -1), ['bench_F1_LED0 (basys2.led[0] → bench.F1:LED0): 1 change(s)', 'circuit bench: no lamps',
    // (what their engines leave out, #5499)
    'basys2: not simulated: the gates\' and wires\' delays; clocks other than the main one.', 'bench: not simulated: a digital net\'s voltages, currents, rise and fall times: its levels only.',
    'basys2\'s board: LEDs LD0; display 0000.', 'bench\'s circuit: lit none; OSC1 CH1 f –, T –, D –, Vpp 0 V, Vavg 3.3 V.']);
  // (the part's pins: its connectors', then its own I/O's)
  assert.match((await ok('circuit_parts', { type: 'fpga-basys2' })).text, /, 24 3V3 vcc, 25 MCLK board, 26 UCLK board, 27 LED0 board, 28 LED1 board, /);
});

test('#8931 a switch\'s output on the board\'s LED1, the design\'s led<1>: a short, said by Check, refused by try_it; a pin the board has not, refused', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'io2' });
  await ok('edit_circuit', { project: 'io2', path: 'bench.circ.json', operations: [{ op: 'add', type: 'logic-switch', at: [16, 30], id: 'S2' }, { op: 'wire', from: 'S2.out', to: 'F1.LED1' }] });
  const c = await ok('check_drawing', { project: 'io2', file: 'bench.circ.json' });
  assert.deepEqual(c.text.split('\n').slice(-2), ['ERROR: Short circuit: basys2 LED1 and S2 out drive one net (a short whenever they differ)', 'Process "Check Circuit" of bench.circ.json failed (1 error(s), 0 warning(s)).']);
  const t = await call('try_it', { project: 'io2', bench: true, time_ns: 1e6 });
  assert.deepEqual([t.isError, t.text], [true, 'try_it: bench.circ.json: bench: Short circuit: basys2 LED1 and S2 out drive one net (a short whenever they differ)']);
  const bad = await call('edit_circuit', { project: 'io2', path: 'bench.circ.json', operations: [{ op: 'wire', from: 'S2.out', to: 'F1.LED9' }] });
  assert.equal(bad.isError, true);
  assert.match(bad.text, /'F1\.LED9': F1 \(fpga-basys2\) has no pin LED9 \(its pins: 1 JA1, .*, 27 LED0, .*, 70 PS2_DATA\)/);
});

test('#8971 the board\'s clock on its own MCLK pin: an oscilloscope sees it tick at 50 MHz; a switch\'s output on BTN0, the board\'s button\'s, a short', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'io3' });
  await ok('edit_circuit', { project: 'io3', path: 'bench.circ.json', operations: [{ op: 'add', type: 'oscilloscope', at: [20, 40], id: 'OSC1' }, { op: 'wire', from: 'OSC1.CH1', to: 'F1.MCLK' }] });
  const t = await ok('try_it', { project: 'io3', bench: true, time_ns: 2000 });
  assert.match(t.text.split('\n').find((l) => l.startsWith('bench\'s circuit:')), /^bench's circuit: lit none; OSC1 CH1 f 50 MHz, T 20 ns, D 50 %, Vpp 3\.3 V, /);
  await ok('edit_circuit', { project: 'io3', path: 'bench.circ.json', operations: [{ op: 'add', type: 'logic-switch', at: [33, 60], id: 'S1' }, { op: 'wire', from: 'S1.out', to: 'F1.BTN0' }] });
  const c = await ok('check_drawing', { project: 'io3', file: 'bench.circ.json' });
  assert.deepEqual(c.text.split('\n').slice(-2), ['ERROR: Short circuit: basys2 BTN0 and S1 out drive one net (a short whenever they differ)', 'Process "Check Circuit" of bench.circ.json failed (1 error(s), 0 warning(s)).']);
  const r = await call('try_it', { project: 'io3', bench: true, time_ns: 1000 });
  assert.deepEqual([r.isError, r.text], [true, 'try_it: bench.circ.json: bench: Short circuit: basys2 BTN0 and S1 out drive one net (a short whenever they differ)']);
});
