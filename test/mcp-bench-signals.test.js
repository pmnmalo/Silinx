// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's check_drawing of a bench says the design's signals at its FPGA boards' parts and chips' pins, before its check's lines (#8070,
// core/bench-signals.js signalLines), as the bench's drawing shows them: gates-fpga's Basys2 (a single device's bench), its
// constraints changed (led<0> on LD7's pin), its bare chip (#8049), uart-avr's FPGA board (a multi-device bench); a
// circuit project's bench, none.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-bench-signals-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const check = (project) => ok('check_drawing', { project, file: 'bench.circ.json' });
const GATES = 'led<0> at LED0 (M5), led<1> at LED1 (M11), sw<0> at SW0 (P11), sw<1> at SW1 (L3), sw<2> at SW2 (K3), sw<3> at SW3 (B4)';

test('#8070 check_drawing of a single device\'s bench: its Basys2\'s signals, first; its constraints changed, followed', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Sb' });
  const r = await check('Sb');
  assert.deepEqual(r.text.split('\n'), [`Signals at basys2 (Digilent Basys2): ${GATES}`, 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const part = JSON.parse(await P.readFile('Sb', 'bench.circ.json')).parts.find((p) => p.type === 'fpga-basys2').id;
  assert.deepEqual(r.data.signals, { [part]: { M5: 'led<0>', M11: 'led<1>', P11: 'sw<0>', L3: 'sw<1>', K3: 'sw<2>', B4: 'sw<3>' } });
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
  const ucf = (await P.fileTree('Sb')).find((f) => /\.ucf$/.test(f));
  await P.writeFile('Sb', ucf, (await P.readFile('Sb', ucf)).replace('NET "led<0>" LOC = "M5"', 'NET "led<0>" LOC = "G1"'));
  assert.equal((await check('Sb')).text.split('\n')[0], `Signals at basys2 (Digilent Basys2): ${GATES.replace('LED0 (M5)', 'LED7 (G1)')}`);
});

test('#8070 check_drawing of a bare chip\'s bench (#8049): its pins\' signals', async () => {
  await ok('new_project_from_example', { example: 'gates-fpga', name: 'Sc', board: 'none' });
  const r = await check('Sc');
  assert.equal(r.text.split('\n')[0], 'Signals at xc3s250e (XC3S250E CP132): led<0> at M5, led<1> at M11, sw<0> at P11, sw<1> at L3, sw<2> at K3, sw<3> at B4');
  assert.deepEqual(Object.values(r.data.signals), [{ M5: 'led<0>', M11: 'led<1>', P11: 'sw<0>', L3: 'sw<1>', K3: 'sw<2>', B4: 'sw<3>' }]);
});

// (check_drawing's lines of what the engines of uart-avr's two devices leave out, #5499)
const NOT_SIMULATED = ['uno: not simulated: SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal.',
  'fpga: not simulated: the gates\' and wires\' delays; clocks other than the main one.'];
test('#8070 check_drawing of a multi-device bench: its FPGA board\'s signals before its check\'s lines; a circuit\'s bench none', async () => {
  await ok('new_project_from_example', { example: 'uart-avr', name: 'Sm' });
  const r = await check('Sm');
  const L = r.text.split('\n');
  assert.doesNotMatch(r.text, /^(WARNING|ERROR)/m);   // (its cable marked as through a level shifter, #5498)
  assert.equal(L.at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.', 'its check\'s lines last');
  // (what its devices' engines leave out just before them, #5499)
  assert.deepEqual(L.slice(-3, -1), NOT_SIMULATED);
  assert.equal(L.at(-4), 'Signals at fpga (Digilent Basys2): an<0> at AN0 (F12), an<1> at AN1 (J12), an<2> at AN2 (M13), an<3> at AN3 (K14), btn<0> at BTN0 (G12), clk at MCLK (B8), dp at DP (N13), led<0> at LED0 (M5), led<1> at LED1 (M11), led<2> at LED2 (P7), led<3> at LED3 (P6), led<4> at LED4 (N5), led<5> at LED5 (N4), led<6> at LED6 (P4), led<7> at LED7 (G1), rx at JA3 (J3), seg<0> at SEG0 (L14), seg<1> at SEG1 (H12), seg<2> at SEG2 (N14), seg<3> at SEG3 (N11), seg<4> at SEG4 (P12), seg<5> at SEG5 (L13), seg<6> at SEG6 (M12), tx at JA2 (A3)');
  assert.equal(Object.keys(r.data.signals).length, 1);
  await ok('new_project', { name: 'Sn', start: 'circuit' });
  const n = await call('check_drawing', { project: 'Sn', file: 'bench.circ.json' });
  assert.doesNotMatch(n.text, /Signals at/);
});
