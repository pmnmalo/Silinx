// The BBC micro:bit's examples (#6646, core/examples.js PROCESSOR_EXAMPLES.nrf52): the FPGA examples' designs in
// MicroPython on its shield (LD0..LD7 and SW0..SW3 on its edge connector, scripts/microbit-examples.mjs) with its own
// buttons A and B, its touch logo and its display, each a Board project of the micro:bit (a System of its node and its
// bench's circuit node); made with the MCP server, checked (no warning) and run as the Board Emulator runs it (simulate
// with controls: A and B its pins P5 and P11, the shield's switches), its LEDs, its display, its console and its
// warnings asserted; uart-microbit's echo on its console by its stimulus file.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { scratchEnv, ROOT } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';
import { PROCESSOR_EXAMPLES } from '../core/examples.js';
import { oneDevice } from '../core/project-devices.js';
import { readBenchModel } from '../core/bench-doc.js';
import { normalizeCircuit } from '../core/circuit.js';
import { microbitExamples, LED_PINS, SW_PINS } from '../scripts/microbit-examples.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-microbit-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const lines = t => t.split('\n').filter(l => l && !/^\[End of untrusted/.test(l));
const EX = name => path.join(ROOT, 'examples', name);
const SYS = 'bench.circ.json', EX_SYS = 'bench/bench.circ.json';   // (a copy's bench at its root, #7426; the example's own in bench/)
async function made(example) {
  const name = `${example.replace(/-/g, '_')}_${++id}`;
  await ok('new_project_from_example', { name, example });
  return name;
}
// the micro:bit and its shield emulated to `ms`, its controls [control, at ms, on] (A, B: pressed when on; LOGO; the
// shield's SW0..SW3): the LEDs lit, the display's rows (brightness 0 to 9), the console; no warning nor error
async function emulate(name, ms, controls = []) {
  const s = await ok('try_it', { project: name, bench: SYS, time_ns: ms * 1e6, controls: controls.map(([control, at, on = true]) => {
    const pin = { A: 'P5', B: 'P11' }[control];
    return pin ? { node: 'microbit', control: pin, value: on ? 0 : 'z', at_ns: at * 1e6 }
      : { node: control === 'LOGO' ? 'microbit' : 'bench', control, on, at_ns: at * 1e6 };
  }) });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []], s.text);
  const b = s.data.boards.microbit.brightness;
  return [Object.entries(s.data.boards.bench.leds).filter(([, v]) => v === 'on').map(([k]) => k),
    [0, 1, 2, 3, 4].map(r => b.slice(r * 5, r * 5 + 5).join('')).join(':'), s.data.terminals['microbit.repl']];
}
// a button pressed at `at` (ms) and let go 100 ms later
const press = (b, at) => [[b, at], [b, at + 100, false]];

test('#6646 the micro:bit\'s examples: Board projects of the micro:bit with its shield (the System\'s two nodes), main.py; the shield\'s parts and the pins they are on, as scripts/microbit-examples.mjs makes them; checked, no warning', async () => {
  const MB = PROCESSOR_EXAMPLES.nrf52;
  assert.deepEqual(MB, ['blinky-microbit', 'traffic-microbit', 'stopwatch-microbit', 'clock-microbit', 'lock-microbit', 'uart-microbit']);
  for (const [file, text] of Object.entries(microbitExamples())) assert.equal(fs.readFileSync(path.join(ROOT, file), 'utf8'), text, file);
  for (const n of MB) {
    const pj = JSON.parse(fs.readFileSync(path.join(EX(n), 'silinx.json'), 'utf8'));
    assert.deepEqual([pj.name, oneDevice(pj), pj.board, pj.top], [n, true, 'microbit-v2', ''], n);
    const sys = readBenchModel(fs.readFileSync(path.join(EX(n), EX_SYS), 'utf8'), { path: SYS }).system;
    assert.deepEqual(sys.nodes.map(x => [x.id, x.kind, x.board ?? x.circuit, x.firmware ?? null]), [['microbit', 'mcu', 'microbit-v2', 'microbit/main.py'], ['bench', 'circuit', SYS, null]], n);
    const m = normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX(n), EX_SYS), 'utf8')));
    assert.deepEqual(m.parts.map(p => p.id), ['MB1', ...[...Array(8).keys()].map(i => `LD${i}`), 'SW0', 'SW1', 'SW2', 'SW3'], n);
    assert.equal(m.parts[0].label, 'microbit', n);
    const name = await made(n);
    const c = await ok('check_drawing', { project: name, file: SYS });
    assert.deepEqual([lines(c.text)[0], c.data.errors, c.data.warnings], [`Bench ${n.replace(/-/g, '_')}: 1 device, 0 cables`, [], []], n);
  }
  assert.deepEqual([LED_PINS, SW_PINS], [['P0', 'P1', 'P2', 'P8', 'P9', 'P12', 'P13', 'P14'], ['P15', 'P16', 'P19', 'P20']]);
});

test('#6646 blinky-microbit: the knight rider on LD0..LD7, a step every 400 ms; the speed on the display; SW1 the binary counter; B faster', async () => {
  const name = await made('blinky-microbit');
  assert.deepEqual(await emulate(name, 1300), [['LD3'], '44444:40000:44440:00004:44440', '']);   // (dim at an odd step, #9790)
  assert.equal((await emulate(name, 1000))[1], '99999:90000:99990:00009:99990');
  assert.deepEqual((await emulate(name, 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
  assert.deepEqual((await emulate(name, 1300, [...press('B', 700), ['B', 900]]))[0], ['LD6']);
});

test('#6646 traffic-microbit: the cars\' green (LD5) and the pedestrians\' red (LD1) until A; a pedestrian waiting on the display; then yellow (LD6)', async () => {
  const name = await made('traffic-microbit');
  assert.deepEqual(await emulate(name, 1500, press('A', 700)), [['LD1', 'LD5'], '00900:99999:00900:09090:90009', '']);
  assert.deepEqual(await emulate(name, 5500, press('A', 700)), [['LD1', 'LD6'], '00900:99999:00900:09090:90009', 'Cars: yellow\n']);
});

test('#6646 stopwatch-microbit: A start, B a lap (LD0..LD7 their count), its time on the console; lock-microbit: SW3..SW0 the digit, A Enter: a wrong one locks out 3 s (LD2)', async () => {
  const sw = await made('stopwatch-microbit');
  assert.deepEqual(await emulate(sw, 1800, [...press('A', 700), ...press('B', 1200)]), [['LD0'], '09900:90090:90090:90090:09900', 'Start 00.00\nLap 01 00.50\n']);
  const lock = await made('lock-microbit');
  assert.deepEqual(await emulate(lock, 1000, [['SW0', 650], ['SW2', 650]]), [['LD4', 'LD6'], '99999:90000:99990:00009:99990', '']);
  assert.deepEqual(await emulate(lock, 1500, [['SW0', 650], ...press('A', 800)]), [['LD2', 'LD4'], '99990:00090:00900:90090:09900', 'Code 1 Wait 3 s\n']);
});

test('#6646 clock-microbit: the seconds on LD0..LD5, LD7 each second\'s first half; HH:MM:SS on the console; A hours + 1', async () => {
  const name = await made('clock-microbit');
  assert.deepEqual(await emulate(name, 1300), [['LD0', 'LD7'], '00990:09009:09009:09009:00990', '00:00:00\n']);
  assert.deepEqual((await emulate(name, 1300, press('A', 700))).filter((x, i) => i !== 1), [['LD0', 'LD7'], '00:00:00\n01:00:00\n']);
});

test('#6646 uart-microbit: its Simulation Properties\' stimulus types "Hi" on the console, echoed, LD0..LD7 its last character, the character on the display; A sends the message; no warning', async () => {
  const name = await made('uart-microbit');
  const s = await ok('simulate', { project: name, top: SYS });
  assert.deepEqual([s.data.time, s.data.stimulus, s.data.terminals], ['1.2 s', 'uart.stim.json', { 'microbit.repl': 'Hi\nHello from Silinx!\r\n' }]);
  // (the line's end, LF, 0x0A, echoed last: LD1, LD3; its MicroPython echoes each byte as it comes)
  assert.deepEqual(Object.entries(s.data.circuits.bench).filter(([, v]) => v.on).map(([k]) => k), ['LD1', 'LD3']);
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
});
