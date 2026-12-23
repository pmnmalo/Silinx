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
import { partPins, partCorners } from '../core/circuit-parts.js';
import { microbitExamples, LED_PINS, SW_PINS } from '../scripts/microbit-examples.mjs';

let tmp;
before(async () => { tmp = await scratchEnv('silinx-processor-examples-microbit-'); });
after(() => tmp && fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
const P = await import('../server/projects.js');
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
  assert.deepEqual([LED_PINS, SW_PINS], [['P0', 'P1', 'P2', 'P8', 'P9', 'P12', 'P19', 'P20'], ['P15', 'P16', 'P13', 'P14']]);
});

test('#6646 blinky-microbit: the knight rider on LD0..LD7, a step every 400 ms; the speed on the display; SW1 the binary counter; B faster', async () => {
  const name = await made('blinky-microbit');
  assert.deepEqual(await emulate(name, 1300), [['LD3'], '44444:40000:44440:00004:44440', '']);   // (dim at an odd step, #9790)
  assert.equal((await emulate(name, 1000))[1], '99999:90000:99990:00009:99990');
  assert.deepEqual((await emulate(name, 1300, [['SW1', 700]]))[0], ['LD0', 'LD1']);
  assert.deepEqual((await emulate(name, 1300, [...press('B', 700), ['B', 900]]))[0], ['LD6']);
});

// what is wrong in a bench's drawing: a wire's segment over a part but at a pin it is wired to; two wires of two nets one
// along the other. A part's body and its name in the grid's units about its place, as web/js/circuit-draw.js draws them (an
// LED turned once: its legs, rim, dome and name at the right of its pins; a logic switch at the left of its pin, its name
// above it; the board its corners)
const BODY = { led: [0.3, -0.5, 4.1, 1.5], 'logic-switch': [-1.6, -1.4, -0.2, 0.6] };
function drawnOver(m) {
  const box = (p) => {
    if (BODY[p.type]) { const [l, t, r, b] = BODY[p.type]; return [p.x + l, p.y + t, p.x + r, p.y + b]; }
    const c = partCorners(p), xs = c.map(q => q[0]), ys = c.map(q => q[1]);
    assert.ok(c.length > 1, `${p.id}: its body`);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const pins = m.parts.flatMap(p => partPins(p).map(q => ({ part: p, name: q.name, at: `${q.x},${q.y}`, x: q.x, y: q.y })));
  const segs = m.wires.flatMap(w => w.points.slice(1).map((b, k) => { const a = w.points[k]; return { w, l: Math.min(a[0], b[0]), r: Math.max(a[0], b[0]), t: Math.min(a[1], b[1]), b: Math.max(a[1], b[1]) }; }));
  const ends = w => [w.points[0], w.points.at(-1)].map(p => p.join());
  // (the nets: the wires that meet at a pin)
  const net = new Map(m.wires.map((w, i) => [w, i]));
  for (const a of m.wires) for (const b of m.wires) if (net.get(a) !== net.get(b) && ends(a).some(e => ends(b).includes(e))) { const [x, y] = [net.get(a), net.get(b)]; for (const [w, n] of net) if (n === y) net.set(w, x); }
  const out = [];
  for (const s of segs) {
    for (const p of m.parts) {
      const [l, t, r, b] = box(p), own = pins.some(q => q.part === p && ends(s.w).includes(q.at));
      if (s.r > l && s.l < r && s.b > t && s.t < b && !(p.type === 'microbit-v2' && own && s.l === s.r)) out.push(`${s.w.id} over ${p.id}`);
    }
    for (const q of pins) if (q.x >= s.l && q.x <= s.r && q.y >= s.t && q.y <= s.b && !ends(s.w).includes(q.at)) out.push(`${s.w.id} over ${q.part.id}.${q.name}`);
    for (const u of segs) {
      if (net.get(u.w) <= net.get(s.w)) continue;
      const [x, y] = [Math.min(s.r, u.r) - Math.max(s.l, u.l), Math.min(s.b, u.b) - Math.max(s.t, u.t)];
      if ((s.l === s.r) === (u.l === u.r) && x >= 0 && y >= 0) out.push(`${s.w.id} along ${u.w.id}`);
    }
  }
  return [...new Set(out)];
}

test('#9845 #10006 the six benches\' drawings: no wire over a part or its name but at the pin it is wired to, none along another\'s; the ones before said', () => {
  for (const n of PROCESSOR_EXAMPLES.nrf52) assert.deepEqual(drawnOver(normalizeCircuit(JSON.parse(fs.readFileSync(path.join(EX(n), EX_SYS), 'utf8')))), [], n);
  // (the check itself: SW3's wire as it was, from P14 down through LD7, and a wire along another)
  const led = { id: 'LD7', type: 'led', x: 14, y: 6, rot: 1, color: 'red' }, mb = { id: 'MB1', type: 'microbit-v2', x: 0, y: 0 };
  const w = (id, ...points) => ({ id, points });
  assert.deepEqual(drawnOver({ parts: [mb, led], wires: [w('w20', [14, 0], [14, 31], [24, 31])] }), ['w20 over LD7.A', 'w20 over LD7.K']);
  assert.deepEqual(drawnOver({ parts: [mb, led], wires: [w('a', [15, 0], [15, 9]), w('b', [16, 0], [16, 4], [15, 4], [15, 12])] }), ['a over LD7', 'a along b', 'b over LD7']);
  assert.deepEqual(drawnOver({ parts: [mb, led], wires: [w('a', [18, 0], [18, 9])] }), ['a over LD7']);   // (its name)
});

test('#9845 blinky-microbit: SW2 (P13) the pause, SW3 (P14) the inversion, LD6 and LD7 on P19 and P20', async () => {
  const name = await made('blinky-microbit');
  assert.deepEqual((await emulate(name, 1300, [['SW2', 700]]))[0], ['LD1']);
  assert.deepEqual((await emulate(name, 1300, [['SW3', 700]]))[0], ['LD0', 'LD1', 'LD2', 'LD4', 'LD5', 'LD6', 'LD7']);
});

test('#9845 a project made before, its switches on P19 and P20 and its LD6 and LD7 on P13 and P14, runs as it did: its switches decide, off and on', async () => {
  const name = await made('blinky-microbit');
  // (its program and its wires as they were: P13 for P19, P14 for P20)
  const was = { 13: 19, 14: 20, 19: 13, 20: 14 };
  const py = await P.readFile(name, 'microbit/main.py');
  await P.writeFile(name, 'microbit/main.py', py.replace(/\b(pin|P)(13|14|19|20)\b/g, (_, p, n) => p + was[n]));
  assert.match(await P.readFile(name, 'microbit/main.py'), /^SWS = \[pin15, pin16, pin19, pin20\]$/m);
  const m = JSON.parse(await P.readFile(name, SYS)), pins = partPins(m.parts[0]);
  const at = Object.fromEntries([13, 14, 19, 20].map(n => [n, pins.find(q => q.name === `P${n}`)]));
  let moved = 0;
  for (const w of m.wires) {
    const n = [13, 14, 19, 20].find(k => w.points[0][0] === at[k].x && w.points[0][1] === at[k].y);
    if (n) { w.points[0][0] = w.points[1][0] = at[was[n]].x; moved++; }
  }
  assert.equal(moved, 4);
  await P.writeFile(name, SYS, JSON.stringify(m, null, 2));
  assert.deepEqual(await emulate(name, 1300), [['LD3'], '44444:40000:44440:00004:44440', '']);
  assert.deepEqual((await emulate(name, 1300, [['SW2', 700]]))[0], ['LD1']);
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
