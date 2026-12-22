// The System Emulator's core (#5212, core/bench-emu.js): a System's boards emulated through the scheduler. The uart
// example's FPGA on its Basys2 (its UCF's pins: BTN0, LD7..LD0, the display) linked to a terminal, an Arduino Uno
// lighting its LED L: the boards found (an FPGA board's inputs its button, no link drives it; its outputs its LEDs and
// display; the Uno's pins and LED); the terminal's 'A' received, the LEDs its bits, the display its hexadecimal (each
// against the byte, independently); BTN0 pressed through the board: the FPGA's message in the terminal; the Uno's LED
// on; the host's messages (init emulate, set, run's boards). No warnings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { emulationBoards, withBoards, watchBoards, boardStates, setBoardInput } from '../core/bench-emu.js';
import { systemPlan } from '../core/bench-build.js';
import { systemFromInputs, systemReport } from '../core/bench-run.js';
import { hostSystemRun } from '../core/bench-host.js';
import { normalizeSystem } from '../core/bench-doc.js';
import { loadAvr8js } from '../core/bench-sim-avr.js';
import { uartNetlist } from './system-sim-lib.mjs';
import { avrAssemble, intelHex } from './avr-asm.mjs';
import { ROOT } from './examples-lib.mjs';

await loadAvr8js();

// the uart example's pins on the Basys2 (its UCF): "NET \\"led<0>\\" LOC = \\"M5\\""
const UCF = fs.readFileSync(path.join(ROOT, 'examples/uart-fpga/constraints/uart.ucf'), 'utf8');
const PINS = Object.fromEntries([...UCF.matchAll(/^NET "([^"]+)"\s+LOC = "([^"]+)"/gm)].map((m) => [m[1], m[2]]));
const FPGA = { id: 'fpga', kind: 'fpga', module: 'uart', board: 'basys2', variant: '250', pins: PINS, interfaces: [{ name: 'uart', kind: 'uart', tx: 'tx', rx: 'rx', baud: 9600, frame: '8N1' }] };
const TERM = { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] };
const BLINK = ['ldi r16, 0x20', 'out 0x04, r16', 'out 0x05, r16', 'loop:', 'rjmp loop'];   // D13 (PB5) an output, high
const UNO = { id: 'uno', kind: 'mcu', board: 'arduino-uno', firmware: 'fw/l.hex', interfaces: [] };
const sys = normalizeSystem({ format: 'silinx-system', version: 2, name: 'emu', nodes: [FPGA, TERM, UNO], links: [{ id: 'console', kind: 'uart', a: 'term.serial', b: 'fpga.uart' }] });
const PORTS = { uart: [{ name: 'clk', dir: 'in', width: 1 }, { name: 'rx', dir: 'in', width: 1 }, { name: 'tx', dir: 'out', width: 1 }] };
async function inputs() {
  return { plan: systemPlan(sys, { ports: PORTS }), netlists: { fpga: await uartNetlist() }, firmware: { uno: { name: 'fw/l.hex', data: intelHex(avrAssemble(BLINK)) } } };
}
// the Basys2's display: segments a..g of each hexadecimal digit (an independent table)
const HEX = ['1111110', '0110000', '1101101', '1111001', '0110011', '1011011', '1011111', '1110000', '1111111', '1111011', '1110111', '0011111', '1001110', '0111101', '1001111', '1000111'];
const segsOf = (d) => [...HEX[d]].map(Number);

test('#5212 the boards: the FPGA\'s button its input (no link drives it), its LEDs and display its outputs; the Uno\'s pins and LED', async () => {
  const boards = emulationBoards(sys, await inputs());
  assert.deepEqual(boards.map((b) => [b.id, b.kind]), [['fpga', 'fpga'], ['uno', 'mcu']]);
  const [f, u] = boards;
  assert.deepEqual(f.inputs, [{ pin: 'btn', kind: 'btn', res: 'btn', idx: 0, activeLow: false }]);
  // (each port's bits from its left, the wiring's order)
  // (what it shows counted by its node's engine, #8051: no pin of its watched for it, its wiring with its node's plan)
  const down = (p, n) => Array.from({ length: n }, (_, i) => `${p}[${n - 1 - i}]`);
  assert.deepEqual(f.outputs, []);
  assert.deepEqual(f.wiring.bits.filter((x) => x.dir === 'out').map((x) => (x.sig.t.w === 1 ? x.port : `${x.port}[${x.pos}]`)), ['tx', ...down('led', 8), ...down('seg', 7), 'dp', ...down('an', 4)]);
  assert.deepEqual([u.led, u.outputs.length, u.outputs[0], u.outputs.at(-1)], ['D13', 20, 'D0', 'A5']);
  const f0 = withBoards(await inputs(), boards).plan.fpga[0];
  assert.deepEqual([f0.pins, f0.board.wiring, f0.board.res.board.id], [['tx'], f.wiring, 'basys2']);
});

test('#5212 emulated: the terminal\'s A on the LEDs and the display, BTN0 sends the FPGA\'s message, the Uno\'s LED L on', async () => {
  const ins = await inputs(), boards = emulationBoards(sys, ins);
  const r = systemFromInputs(sys, withBoards(ins, boards));
  assert.equal(r.error, undefined);
  watchBoards(r.sim, boards);
  r.terminals.get('term').send([0x41]);
  r.sim.run(5e9);
  let shown = boardStates(r.sim, boards, 0, 5e9);
  r.sim.run(10e9);
  shown = boardStates(r.sim, boards, 5e9, 10e9, shown);
  // the LEDs: 0x41's bits, on the whole window; the display: its hexadecimal at the right (an<1>, an<0>)
  assert.deepEqual(shown.fpga.leds, [1, 0, 0, 0, 0, 0, 1, 0]);
  const segs = shown.fpga.digits.map((d) => d && d.seg.map((x) => (x > 0.5 ? 1 : 0)));
  assert.deepEqual([segs[1], segs[0]], [segsOf(4), segsOf(1)]);
  assert.deepEqual(shown.uno, { pins: { ...Object.fromEntries(boards[1].outputs.map((p) => [p, shown.uno.pins[p]])), D13: 1 }, led: 1 });
  assert.equal(shown.uno.pins.D12, null, 'an input no one drives: floating');
  // BTN0 pressed (held 2 ms), then released: the message
  setBoardInput(r.sim, boards[0], 'btn', 1);
  r.sim.run(12e9);
  setBoardInput(r.sim, boards[0], 'btn', 0);
  r.sim.run(40e9);
  assert.equal(String.fromCharCode(...r.terminals.get('term').received.map((b) => b.byte ?? b)).replace(/^A/, ''), 'Hello from Silinx!\r\n');
  assert.throws(() => setBoardInput(r.sim, boards[0], 'led[0]', 1), /^Error: 'led\[0\]' is not a switch or a button of fpga's board$/);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
});

test('#5212 the host: init emulate (its boards), set (BTN0), run (what each board shows since the last)', async () => {
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  port1.postMessage({ type: 'init', system: sys, inputs: await inputs(), emulate: true });
  const ready = await next();
  if (ready.type !== 'ready') port1.close();
  assert.equal(ready.type, 'ready', JSON.stringify(ready));
  // (the Uno's inputs its header pins no wire uses, #5885)
  assert.deepEqual(ready.boards.map((b) => [b.id, b.kind, b.board, b.variant, b.inputs.filter((i) => i.kind !== 'pin').length]), [['fpga', 'fpga', 'basys2', '250', 1], ['uno', 'mcu', 'arduino-uno', null, 0]]);
  port1.postMessage({ type: 'run', id: 1, until: 2e9 });
  try {
    const s = await next();
    // (the LED L on from the program's third instruction: almost the whole window)
    assert.deepEqual([s.type, s.id, s.boards.uno.led > 0.999, s.boards.fpga.leds], ['state', 1, true, [0, 0, 0, 0, 0, 0, 0, 0]]);
    port1.postMessage({ type: 'set', node: 'term', pin: 'btn', value: 1 });
    assert.deepEqual(await next(), { type: 'error', id: undefined, message: 'no board of an FPGA node, a circuit or a processor board \'term\'' });   // (a circuit's too, #5322; a processor board's, #5885)
  } finally { port1.close(); }
});

test('#5909 regression: a Pico\'s and a Pico W\'s boards to emulate (none before): their pins, the Pico\'s LED on GP25, the Pico W\'s its wireless chip\'s (none); an ESP32\'s none', () => {
  const sys = normalizeSystem({ name: 'p', nodes: [
    { id: 'pico', kind: 'mcu', board: 'pico', lang: 'micropython', firmware: 'pico/main.py', interfaces: [] },
    { id: 'picow', kind: 'mcu', board: 'pico-w', lang: 'micropython', firmware: 'picow/main.py', interfaces: [] },
    { id: 'esp', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'esp/main.py', interfaces: [] }], links: [] });
  const boards = emulationBoards(sys, { plan: systemPlan(sys), netlists: {} });
  const GP = [...[...Array(23).keys()], 25, 26, 27, 28].map((n) => `GP${n}`);
  assert.deepEqual(boards.map((b) => [b.id, b.kind, b.board.id, b.led]), [['pico', 'mcu', 'pico', 'GP25'], ['picow', 'mcu', 'pico-w', null], ['esp', 'mcu', 'esp32-devkitc', null]]);
  // (a Pico W's GPIO25 its wireless chip's: none of its pins, #9711)
  assert.deepEqual([boards[0].outputs, boards[1].outputs], [GP, GP.filter((p) => p !== 'GP25')]);
});

// an FPGA board's serial terminal's baud rate set through the worker (core/bench-host.js baud, #8051 phase 3a): at its
// (#8523) the page's Try it's runs ask for a budget of engine time: stopped short of their end once it is spent; a run with
// none (the MCP's, a step's, this file's) goes to its end
test('#8523 the host: a run with a budget of 1 ms stops short of 40 ms of board time; without one, it reaches it', async () => {
  const { port1, port2 } = new MessageChannel();
  hostSystemRun(port2);
  const got = [];
  port1.onmessage = (e) => got.push(e.data);
  const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
  try {
    port1.postMessage({ type: 'init', system: sys, inputs: await inputs(), emulate: true });
    assert.equal((await next()).type, 'ready');
    port1.postMessage({ type: 'run', id: 1, until: 40e9, budget: 1 });
    const cut = await next();
    assert.ok(cut.type === 'state' && cut.report.now > 0 && cut.report.now < 40e9, `stopped at ${cut.report.now / 1e9} ms`);
    port1.postMessage({ type: 'run', id: 2, until: 80e9 });
    assert.equal((await next()).report.now, 80e9);
  } finally { port1.close(); }
});

// design's 9600 the message BTN0 sends; at 1200 not (its bits read eight times too long)
test('#8051 phase 3a the host: an FPGA board\'s serial port read at the baud rate set (baud), what it sent in its states', async () => {
  const sent = {};
  for (const baud of [9600, 1200]) {
    const { port1, port2 } = new MessageChannel();
    hostSystemRun(port2);
    const got = [];
    port1.onmessage = (e) => got.push(e.data);
    const next = () => new Promise((ok) => { const t = setInterval(() => { if (got.length) { clearInterval(t); ok(got.shift()); } }, 5); });
    try {
      port1.postMessage({ type: 'init', system: sys, inputs: await inputs(), emulate: true });
      assert.equal((await next()).type, 'ready');
      port1.postMessage({ type: 'baud', node: 'fpga', baud });
      const bytes = [];
      const run = async (id, until) => { port1.postMessage({ type: 'run', id, until }); const s = await next(); assert.equal(s.type, 'state', JSON.stringify(s)); bytes.push(...(s.boards.fpga.serial ?? [])); };
      await run(1, 10e9);
      port1.postMessage({ type: 'set', node: 'fpga', pin: 'btn', value: 1 });
      await run(2, 12e9);
      port1.postMessage({ type: 'set', node: 'fpga', pin: 'btn', value: 0 });
      await run(3, 40e9);
      sent[baud] = String.fromCharCode(...bytes.filter((b) => !b.error).map((b) => b.byte));
    } finally { port1.close(); }
  }
  assert.equal(sent[9600], 'Hello from Silinx!\r\n');
  assert.ok(sent[1200].length > 0 && sent[1200] !== sent[9600], JSON.stringify(sent[1200]));
});
