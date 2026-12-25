// The System's node kinds (#6183, core/bench-kinds.js, the architecture audit #5902 §11.3): every node kind of the System
// document and every microcontroller architecture has its kind; an unknown kind or architecture, or a design node, is an
// error; every kind's node meets the contract (its typed ports, its fidelity notes, run, save, restore, messages); a
// node of each kind that runs here (the FPGA's compiled engine, the AVR, the PIC24, a circuit, a terminal, a broker, a
// board's USB terminal) saved mid-run and restored on a new node of its kind gives the same run after it, its inputs
// set and its controls called (a terminal's typed bytes) replayed; the ESP32's and the Zynq PS's refusals (their
// engines in Workers of their own, made once: their runs are system-sim-esp32's and system-sim-zynq's tests); the RP2040's
// node is rp2040Contract's (system-sim-rp2040.test.js runs it). AdapterNode: the scheduler's adapter API kept, its
// set-up steps applied again after a restore, an engine's own save and restore used when it has them.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { NODE_KIND_LIST, nodeKind, nodeKindOf, createNode, terminalView, loadKinds, psNodeId, ESP32_REFUSAL, MICROBIT_REFUSAL, PS_REFUSAL } from '../core/bench-kinds.js';
import { AdapterNode, contractProblems, fidelityProblem } from '../core/bench-contract.js';
import { NODE_KINDS, MCU_BOARDS } from '../core/bench-doc.js';
import { loadAvr8js, CYCLE_PS } from '../core/bench-sim-avr.js';
import { TerminalNode } from '../core/bench-sim-terminal.js';
import { EXTERNAL_REFUSAL } from '../core/bench-realtime.js';
import { PARTS } from '../core/circuit-parts.js';
import { normalizeCircuit } from '../core/circuit.js';
import { intelHex, echoProgram } from './avr-asm.mjs';
import { buttonLedHex } from './pic24-node-lib.mjs';
import { uartModel } from './system-sim-lib.mjs';

before(() => loadAvr8js());

// a byte's frame (8N1) on a pin from t, a bit `bit` ps: its events
const frame = (byte, t, bit, pin) => [0, ...Array.from({ length: 8 }, (_, i) => (byte >> i) & 1), 1].map((value, i) => ({ pin, t: t + i * bit, value }));

// the node run from `from` to `to` in windows of `step` through the contract's run, each window with its events
function runWindows(node, events, from, to, step) {
  const outs = [];
  for (let t = from; t < to; t += step) {
    const t1 = Math.min(t + step, to);
    outs.push(...node.run(t1, events.filter(e => e.t >= t && (e.t < t1 || (t1 === to && e.t === to)))).outputs);
  }
  return outs;
}

// a kind's node made twice by `make` ({ node, terminal }): the contract met, its fidelity notes; run to `mid`, saved,
// the second restored; the runs after it the same; no warnings, no errors
function roundTrip(make, { events, end, mid, step }) {
  const a = make(), b = make();
  assert.deepEqual(contractProblems(a.node), [], 'the contract met');
  assert.equal(fidelityProblem(a.node.fidelity), null);
  assert.ok(a.node.fidelity.length, 'its fidelity notes');
  const before = runWindows(a.node, events, 0, mid, step);
  const s = JSON.parse(JSON.stringify(a.node.save()));   // (plain data)
  b.node.restore(s);
  const after = runWindows(a.node, events, mid, end, step), again = runWindows(b.node, events, mid, end, step);
  assert.deepEqual(again, after, 'restored, the same run');
  assert.deepEqual([...a.node.messages(), ...b.node.messages()], [], 'no warnings, no errors');
  return { a, b, outputs: [...before, ...after] };
}

const sys = (nodes, links = []) => ({ nodes, links });

test('#6183 every node kind of the document and every microcontroller architecture has its kind; ids unique', () => {
  const ids = NODE_KIND_LIST.map(k => k.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ['fpga', 'mcu:avr', 'mcu:pic24', 'mcu:dspic33', 'mcu:pic32', 'mcu:pic16', 'mcu:stm32', 'mcu:ra4m1', 'mcu:msp430', 'mcu:rp2040', 'mcu:esp32', 'mcu:rp2350', 'mcu:nrf52', 'mcu:nrf52840', 'circuit', 'broker', 'terminal', 'design', 'zynq-ps', 'zynq-ps-arm', 'usb-terminal', 'real']);
  for (const kind of NODE_KINDS) assert.ok(NODE_KIND_LIST.some(k => !k.run && k.kind === kind), kind);
  for (const b of MCU_BOARDS) assert.equal(nodeKindOf({ id: 'm', kind: 'mcu', board: b.id }).id, `mcu:${b.arch}`, b.id);
  for (const k of NODE_KIND_LIST) {
    assert.ok(k.create === null ? typeof k.why === 'string' : typeof k.create === 'function', k.id);
    if (k.create) assert.ok(['replay', 'engine'].includes(k.saves) || /^an? .+ cannot be saved: /.test(k.saves), `${k.id}: how it saves`);
  }
  assert.equal(nodeKind('mcu:esp32').saves, ESP32_REFUSAL);
  assert.equal(nodeKind('mcu:nrf52').saves, MICROBIT_REFUSAL);
  assert.match(nodeKind('mcu:nrf52840').saves, /^a Nano 33 BLE node's state cannot be saved: /);   // (not an ESP32's, #10566)
  assert.equal(nodeKind('zynq-ps').saves, PS_REFUSAL);
  assert.equal(nodeKind('zynq-ps-arm').saves, 'replay');
  assert.equal(nodeKind('real').saves, EXTERNAL_REFUSAL);
  assert.equal(nodeKindOf({ id: 'm', kind: 'mcu', board: 'arduino-uno', real: true }).id, 'real');
  assert.equal(nodeKind('nope'), null);
});

test('#6183 an unknown kind, an unknown board and a design node: errors, never an idle terminal', () => {
  assert.throws(() => nodeKindOf({ id: 'x', kind: 'robot' }), { message: 'x: a node of no kind Silinx knows (\'robot\')' });
  assert.throws(() => nodeKindOf({ id: 'm', kind: 'mcu', board: 'stm32' }), { message: 'm: no simulation of the board \'stm32\'' });
  assert.throws(() => createNode({ id: 'd', kind: 'design' }, {}), { message: 'd: a design is no node of the run: its project simulates it' });
  assert.throws(() => nodeKindOf({ id: 'z', kind: 'run' }), /no kind Silinx knows/, 'a kind of the run only is no document\'s');
});

test('#6183 the FPGA kind: the uart design\'s compiled engine at its clock, restored mid-byte; its module not compiled, an error', async () => {
  const BIT = 1e6, m = await uartModel({ hz: 50e6, baud: 1e6 });
  const n = { id: 'fpga', kind: 'fpga', module: 'uart', interfaces: [] };
  const ctx = { sys: sys([n]), plan: { fpga: [{ id: 'fpga', clock: { port: 'clk', period: 20000 } }] }, fpga: { fpga: m } };
  const events = [{ pin: 'rx', t: 0, value: 1 }, ...frame(0x5a, BIT, BIT, 'rx')];
  const { a, outputs } = roundTrip(() => createNode(n, ctx), { events, end: 22 * BIT, mid: 5 * BIT, step: 2 * BIT });
  assert.equal(a.terminal, null);
  assert.ok(outputs.filter(o => o.pin === 'tx').length >= 4, 'its echo on tx');
  assert.throws(() => createNode(n, { ...ctx, fpga: {} }), { message: 'fpga: its module uart not compiled' });
});

test('#6183 the AVR kind: the echo program, a byte received and answered, restored mid-byte; its pull-up read', () => {
  const BIT = 1664 * CYCLE_PS;
  const n = { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] };
  const ctx = { sys: sys([n]), plan: {}, firmware: { uno: { name: 'fw/echo.hex', data: intelHex(echoProgram()) } } };
  const events = [{ pin: 'D0', t: 0, value: 1 }, ...frame(0x30, 30 * BIT, BIT, 'D0')];
  const { a } = roundTrip(() => createNode(n, ctx), { events, end: 60 * BIT, mid: 34 * BIT, step: 3 * BIT });
  assert.equal(a.node.ports.find(p => p.name === 'D1').volts, 5);
  assert.equal(nodeKind('mcu:avr').pull(a.node, 'D7'), !!a.node.engine.pulled('D7'));
});

test('#6183 the PIC24 kind: the Explorer 16/32\'s button lights its LED, restored between two presses', () => {
  const n = { id: 'pic', kind: 'mcu', board: 'explorer-1632', interfaces: [] };
  const ctx = { sys: sys([n]), plan: {}, firmware: { pic: { name: 'pic/fw.hex', data: buttonLedHex() } } };
  const events = [{ pin: 'RD6', t: 0, value: 1 }, { pin: 'RD6', t: 2e9, value: 0 }, { pin: 'RD6', t: 6e9, value: 1 }];
  const { a } = roundTrip(() => createNode(n, ctx), { events, end: 8e9, mid: 4e9, step: 5e8 });
  assert.equal(typeof nodeKind('mcu:pic24').pull(a.node, 'RD6'), 'boolean');
});

test('#6183 the circuit kind: a 7404 inverts D2 onto D3, restored between two changes; a set-up step applied again', () => {
  const at = name => { const q = PARTS['arduino-uno'].pins.find(x => x.name === name); return { n: q.n, xy: [q.dx, q.dy] }; };
  const model = normalizeCircuit({ name: 'c', parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0 }, { id: 'U1', type: '7404', x: 20, y: 5 }],
    wires: [{ id: 'a', points: [at('D2').xy, [20, 5]] }, { id: 'b', points: [at('D3').xy, [21, 5]] }, { id: 'c', points: [at('5V').xy, [20, 2]] }, { id: 'd', points: [[9, 19], [26, 5]] }] });
  const n = { id: 'c', kind: 'circuit', interfaces: [] };
  const ctx = { sys: sys([n]), plan: { circuits: [{ id: 'c', model, pins: [{ name: 'A1:D2', part: 'A1', n: at('D2').n }, { name: 'A1:D3', part: 'A1', n: at('D3').n }] }] } };
  const events = [{ pin: 'A1:D2', t: 0, value: 0 }, { pin: 'A1:D2', t: 300000, value: 1 }, { pin: 'A1:D2', t: 700000, value: 0 }];
  const seen = [];
  const make = () => { const r = createNode(n, ctx); r.node.setup(e => seen.push(e)); return r; };
  const { a, b, outputs } = roundTrip(make, { events, end: 1e6, mid: 500000, step: 100000 });
  assert.deepEqual(outputs.filter(o => o.pin === 'A1:D3').map(o => [o.t, o.value]), [[10000, 1], [310000, 0], [710000, 1]]);
  assert.equal(seen.length, 3, 'its set-up on each engine: a\'s, b\'s, b\'s restored');
  assert.equal(seen[2], b.node.engine);
  assert.notEqual(a.node.engine, b.node.engine);
});

test('#6183 the terminal kind: bytes typed through its view (a control) and those received, restored mid-byte', () => {
  const BIT = 1e6;
  const n = { id: 'term', kind: 'terminal', interfaces: [{ name: 'uart', kind: 'uart', baud: 1e6, frame: '8N1' }] };
  const make = () => { const r = createNode(n, { sys: sys([n]), plan: {} }); r.terminal.send([0x4f, 0x4b]); return r; };
  const events = [{ pin: 'rx', t: 0, value: 1 }, ...frame(0x21, 3 * BIT, BIT, 'rx')];
  const a = make(), b = createNode(n, { sys: sys([n]), plan: {} });
  runWindows(a.node, events, 0, 7 * BIT, BIT);
  b.node.restore(JSON.parse(JSON.stringify(a.node.save())));
  const after = runWindows(a.node, events, 7 * BIT, 25 * BIT, BIT), again = runWindows(b.node, events, 7 * BIT, 25 * BIT, BIT);
  assert.deepEqual(again, after, 'its typed bytes replayed: the same frames on tx');
  assert.equal(after.filter(o => o.pin === 'tx').at(-1).t, 19 * BIT, 'OK\'s last stop bit');
  assert.deepEqual(b.terminal.received.map(x => x.byte), [0x21], 'its view reads the engine now');
  assert.deepEqual(a.terminal.received, b.terminal.received);
});

test('#6183 the broker kind: a client\'s pins, its traffic its terminal\'s view, saved and restored', () => {
  const nodes = [{ id: 'mq', kind: 'broker', interfaces: [] }, { id: 'pico', kind: 'mcu', board: 'pico-w', interfaces: [] }];
  const s = sys(nodes, [{ id: 'l', kind: 'mqtt', a: 'pico.net', b: 'mq.net' }]);
  const make = () => createNode(nodes[0], { sys: s, plan: {} });
  const r = make();
  assert.deepEqual([r.node.inputs, r.node.outputs], [['rx_pico'], ['tx_pico']]);
  assert.ok(Array.isArray(r.terminal.received), 'its traffic as a terminal\'s lines');
  roundTrip(make, { events: [], end: 4e6, mid: 2e6, step: 1e6 });
});

test('#6183 the run\'s own kinds: a board\'s USB terminal; the Zynq PS\'s and the ESP32\'s refusals', () => {
  const u = nodeKind('usb-terminal').create({ baud: 115200, frame: '8N1' });
  assert.deepEqual(contractProblems(u.node), []);
  assert.deepEqual(u.node.save(), { t: 0, log: [] });
  // (a refusal: save and restore say why, nothing kept)
  const refused = new AdapterNode({ make: () => new TerminalNode(), refusal: PS_REFUSAL });
  refused.setPin('rx', 1);
  assert.deepEqual(refused.log, []);
  assert.throws(() => refused.save(), { message: PS_REFUSAL });
  assert.throws(() => refused.restore({ t: 0, log: [] }), { message: PS_REFUSAL });
});

test('#6183 AdapterNode: the scheduler\'s adapter kept; an engine\'s own save and restore; a control unknown; a state that is none', () => {
  const t = new AdapterNode({ make: () => new TerminalNode({ baud: 1e6 }) });
  assert.deepEqual([t.inputs, t.outputs, t.now, t.finished, t.async, t.lookahead], [['rx'], ['tx'], 0, null, false, null]);
  assert.equal(t.nextEventTime(), new TerminalNode().nextEventTime?.() ?? Infinity);
  t.setPin('rx', 1);
  t.advanceTo(5e6);
  t.control('send', [0x41]);
  assert.deepEqual(t.save(), { t: 5e6, log: [{ t: 0, pin: 'rx', value: 1 }, { t: 5e6, call: 'send', args: [[0x41]] }] });
  assert.throws(() => t.control('fly'), { message: 'the node has no control \'fly\'' });
  assert.throws(() => t.restore({ t: 1 }), { message: 'not a node\'s saved state ({ t, engine } or { t, log })' });
  // (an engine with a state of its own: saved and restored by it, the engine kept)
  class Counter { constructor() { this.now = 0; this.inputs = ['i']; this.outputs = ['o']; this.n = 0; } advanceTo(t) { this.n += t - this.now; this.now = t; return []; } setPin() {} messages() { return []; } save() { return { now: this.now, n: this.n }; } restore(s) { this.now = s.now; this.n = s.n; } }
  const c = new AdapterNode({ make: () => new Counter(), fidelity: [{ kind: 'models', text: 'a count' }] });
  c.advanceTo(7);
  const saved = c.save(), engine = c.engine;
  c.advanceTo(20);
  c.restore(saved);
  assert.deepEqual([saved, c.engine === engine, c.engine.n], [{ t: 7, engine: { now: 7, n: 7 } }, true, 7]);
  assert.throws(() => new AdapterNode({ make: null }), /make\(\)/);
});

test('#6183 terminalView: the engine read now, a restore\'s new engine too', () => {
  const t = new AdapterNode({ make: () => new TerminalNode({ baud: 1e6 }) });
  const v = terminalView(t);
  v.send([0x55]);
  assert.equal(t.log.at(-1).call, 'send');
  const first = t.engine;
  t.restore(t.save());
  assert.notEqual(t.engine, first);
  assert.equal(v.received, t.engine.received);
});

test('#6183 AdapterNode: past its limit its inputs are not kept and its state not saved, said why; a restore keeps them again; dispose', () => {
  const t = new AdapterNode({ make: () => new TerminalNode({ baud: 1e6 }), limit: 2 });
  const saved = t.save();
  t.setPin('rx', 1); t.setPin('rx', 0);
  assert.equal(t.log.length, 2);
  t.setPin('rx', 1);
  assert.deepEqual([t.log, t.over], [[], true]);
  assert.throws(() => t.save(), { message: 'the node\'s state cannot be saved: more than 2 inputs given since its start, not kept (a long run)' });
  t.restore(saved);
  t.setPin('rx', 1);
  assert.deepEqual(t.save(), { t: 0, log: [{ t: 0, pin: 'rx', value: 1 }] });
  let disposed = 0;
  const d = new AdapterNode({ make: () => Object.assign(new TerminalNode(), { dispose: () => disposed++ }) });
  d.dispose();
  assert.equal(disposed, 1);
  new AdapterNode({ make: () => new TerminalNode() }).dispose();   // (an engine with nothing to free)
});

test('#6197 each kind\'s engines loaded by its load, with its nodes: those of no kind skipped (their build says why), no engine to load for the others', async () => {
  assert.deepEqual(NODE_KIND_LIST.filter(k => k.load).map(k => k.id), ['fpga', 'mcu:avr', 'mcu:dspic33', 'mcu:pic32', 'mcu:rp2040', 'mcu:esp32', 'mcu:rp2350', 'mcu:nrf52', 'mcu:nrf52840']);
  // (an Arduino's avr8js; an FPGA node with no PS, a terminal, a node of no kind: nothing)
  await loadKinds(sys([{ id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [] }, { id: 'fpga', kind: 'fpga', interfaces: [] }, { id: 't', kind: 'terminal', interfaces: [] }, { id: 'x', kind: 'robot' }]));
  // (the kinds' loads called in the registry's order, each with its own nodes)
  const seen = [], saved = NODE_KIND_LIST.map(k => k.load);
  try {
    for (const k of NODE_KIND_LIST) if (k.load) k.load = async (nodes, opts) => { seen.push([k.id, nodes.map(n => n.id), opts.esp32]); };
    await loadKinds(sys([{ id: 'e', kind: 'mcu', board: 'esp32-devkitc' }, { id: 'm', kind: 'mcu', board: 'microbit-v2' }, { id: 'a', kind: 'mcu', board: 'arduino-uno' }, { id: 'b', kind: 'mcu', board: 'arduino-nano' }, { id: 'f', kind: 'fpga' }]), { esp32: 'worker' });
  } finally { NODE_KIND_LIST.forEach((k, i) => { k.load = saved[i]; }); }
  assert.deepEqual(seen, [['fpga', ['f'], 'worker'], ['mcu:avr', ['a', 'b'], 'worker'], ['mcu:esp32', ['e'], 'worker'], ['mcu:nrf52', ['m'], 'worker']]);
  assert.equal(psNodeId('zybo'), 'zybo_ps');
});
