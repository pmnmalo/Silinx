// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's check_drawing, inside (#8225, core/board-chip-wiring.js insideLines): a bench's boards' chips as Show inside
// draws them, each pin a port is on wired to the board's I/O by its constraints, after the signals' line: blinky-fpga's
// Basys2 (a single device's bench), its constraints changed, followed; uart-avr's Basys2 and Uno (a multi-device bench, Check
// Bench's); no inside, no such line; inside on a drawing that is no circuit, refused.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { scratchEnv } from './server-helpers.js';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-board-chip-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: r.structuredContent, isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BLINKY = 'F12 → AN0 (an<0>), J12 → AN1 (an<1>), M13 → AN2 (an<2>), K14 → AN3 (an<3>), G12 → BTN0 (btn<0>), C11 → BTN1 (btn<1>), B8 → MCLK (clk), N13 → DP (dp), M5 → LED0 (led<0>), M11 → LED1 (led<1>), P7 → LED2 (led<2>), P6 → LED3 (led<3>), N5 → LED4 (led<4>), N4 → LED5 (led<5>), P4 → LED6 (led<6>), G1 → LED7 (led<7>), L14 → SEG0 (seg<0>), H12 → SEG1 (seg<1>), N14 → SEG2 (seg<2>), N11 → SEG3 (seg<3>), P12 → SEG4 (seg<4>), L13 → SEG5 (seg<5>), M12 → SEG6 (seg<6>), P11 → SW0 (sw<0>), L3 → SW1 (sw<1>), K3 → SW2 (sw<2>), B4 → SW3 (sw<3>)';

test('#8225 check_drawing inside of a single device\'s bench: its Basys2\'s chip wired, after its signals; its constraints changed, followed', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'Ib' });
  const r = await ok('check_drawing', { project: 'Ib', file: 'bench.circ.json', inside: true });
  const L = r.text.split('\n');
  assert.equal(L.length, 3);
  assert.match(L[0], /^Signals at basys2 \(Digilent Basys2\): an<0> at AN0 \(F12\), /);
  assert.equal(L[1], `Inside basys2 (Digilent Basys2): XC3S250E CP132, its pins wired to the board's I/O: ${BLINKY}; 35 of the board's I/O with no port`);
  assert.equal(L[2], 'Process "Check Circuit" of bench.circ.json completed successfully.', 'no warnings');
  const pid = JSON.parse(await P.readFile('Ib', 'bench.circ.json')).parts.find((p) => p.type === 'fpga-basys2').id;
  const w = r.data.inside[pid];
  assert.deepEqual(w.chip, { type: 'chip:xc3s250e-cp132', device: 'XC3S250E', package: 'CP132' });
  assert.equal(w.io.length, 62);
  assert.deepEqual(w.wires.find((x) => x.port === 'led<0>'), { loc: 'M5', name: 'LED0', dir: 'out', res: 'led', k: 0, port: 'led<0>' });
  assert.deepEqual([r.data.errors, r.data.warnings], [[], []]);
  // (no inside: as before, no such line nor data)
  const plain = await ok('check_drawing', { project: 'Ib', file: 'bench.circ.json' });
  assert.doesNotMatch(plain.text, /^Inside /m);
  assert.equal(plain.data.inside, undefined);
  // its constraints changed: led<0> on G3, SW4's pin
  const ucf = (await P.fileTree('Ib')).find((f) => /\.ucf$/.test(f));
  await P.writeFile('Ib', ucf, (await P.readFile('Ib', ucf)).replace('NET "led<0>" LOC = "M5"', 'NET "led<0>" LOC = "G3"'));
  const again = (await ok('check_drawing', { project: 'Ib', file: 'bench.circ.json', inside: true })).text.split('\n')[1];
  assert.match(again, /, G3 → SW4 \(led<0>\), /);
  assert.doesNotMatch(again, /M5 → LED0/);
});

// (check_drawing's lines of what the engines of uart-avr's two devices leave out, #5499)
const NOT_SIMULATED = ['uno: not simulated: SPI and TWI as a peripheral (master only); the rest of the board\'s bootloader (its registers, its stack, its uploads); the analog comparator; timer 2\'s own crystal.',
  'fpga: not simulated: the gates\' and wires\' delays; clocks other than the main one.'];
test('#8225 check_drawing inside of a multi-device bench (uart-avr): its Basys2\'s chip and its Uno\'s, before its check\'s lines', async () => {
  await ok('new_project_from_example', { example: 'uart-avr', name: 'Im' });
  const r = await ok('check_drawing', { project: 'Im', file: 'bench.circ.json', inside: true });
  const L = r.text.split('\n');
  assert.equal(L.at(-1), 'Process "Check Bench" of bench.circ.json completed successfully.');
  assert.doesNotMatch(r.text, /^(WARNING|ERROR)/m);   // (its cable marked as through a level shifter, #5498)
  // (what its devices' engines leave out just before them, #5499)
  assert.deepEqual(L.slice(-3, -1), NOT_SIMULATED);
  // (the Uno's ATmega328P and its board's fixed wiring, #8260; then the Basys2's chip wired by its constraints)
  assert.match(L.at(-4), /^Inside uno \(Arduino Uno\): ATMEGA328P PDIP28, its pins wired by the board: PC6 → RESET, RESET button; PD0 → D0, 16U2 TX; .*PC5 → A5, SCL$/);
  assert.match(L.at(-5), /^Inside fpga \(Digilent Basys2\): XC3S250E CP132, its pins wired to the board's I\/O: F12 → AN0 \(an<0>\), .*J3 → JA3 \(rx\), .*A3 → JA2 \(tx\); 38 of the board's I\/O with no port$/);
  assert.match(L.at(-6), /^Signals at fpga /);
  assert.deepEqual(Object.keys(r.data.inside).sort(), ['F1', 'M1']);   // (by the bench's parts: the Basys2 F1, the Uno M1)
});

test('#8225 check_drawing inside on a drawing that is no circuit: refused', async () => {
  await ok('new_project_from_example', { example: 'blinky-fpga', name: 'Ir' });
  const r = await call('check_drawing', { project: 'Ir', file: 'basys2/src/speed_ctrl.asm.json', inside: true });
  assert.equal(r.isError, true);
  assert.match(r.text, /inside: a circuit only \(\.circ\.json: its boards' chips\)/);
});
