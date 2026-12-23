// A System's Raspberry Pi Pico 2 node, emulated (#7038, phase 4; core/bench-sim-rp2350-emu.js, the kind mcu:rp2350 of
// core/bench-kinds.js): its RP2350 run by silinx-cortexm on MicroPython's own firmware (RPI_PICO2 v1.24.1, from the
// tests' shared folder: server/rp2040-firmware.js, SILINX_RP2040_CACHE). The node's contract; its program typed into
// its raw REPL over its USB serial port: its LED's edges at its sleeps' times, its prints its console's, a traceback its
// error; its folder's other files as modules; an input pin read, its pull-up a weak level; UART(0) on GP0 and GP1 to a
// terminal both ways, as its frames on the pins; its state saved and restored (replayed); the debugger's breakpoint and
// steps (borrowed from the Pico's node); a System's run on it says nothing (no warnings). On CircuitPython's firmware
// (phase 5: its raspberry_pi_pico2 .uf2, from the same folder): code.py on its CIRCUITPY drive with its folder's lib/,
// its console from "code.py output:" on, GP25 by digitalio at time.sleep's times, its traceback its error; pwmio.PWMOut's
// frequency and duty on its pin, analogio.AnalogIn's readings, the CPU's temperature, analogbufio.BufferedIn's samples
// moved by the DMA (#9138, #9139), audiopwmio's samples moved to its PWM at their rate by a DMA channel paced by a
// pacing timer (#9144), no warnings. (The behavioural fallback where
// the firmware cannot be read: test/system-sim-rp2350.test.js.)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { loadRp2350, rp2350Contract, RP2350_EMU_FIDELITY, RP2350_CP_FIDELITY } from '../core/bench-sim-rp2350-emu.js';
import { contractProblems, engineOf } from '../core/bench-contract.js';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { stackText } from '../core/bench-debug.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/rp2040-firmware.js'); await loadRp2350(['micropython', 'circuitpython']); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const MS = 1e9;
const text = (node) => String.fromCharCode(...node.engine.received.map((x) => x.byte));

test('#7038 the node\'s contract; a program typed into its raw REPL: GP25\'s edges at its sleeps\' times, its prints, a traceback its error; an input pin with its pull-up', () => {
  const py = ['from machine import Pin', 'import time', 'led = Pin(25, Pin.OUT)', 'b = Pin(14, Pin.IN, Pin.PULL_UP)', 'for i in range(4):',
    '    led.toggle()', '    print("tick", i, b.value())', '    time.sleep_ms(100)', 'print(1 / 0)', ''].join('\n');
  const node = rp2350Contract({ program: { name: 'pico2/main.py', data: py } });
  assert.deepEqual(contractProblems(node), []);
  assert.deepEqual(node.fidelity, RP2350_EMU_FIDELITY);
  const a = node.run(150 * MS, []);
  const led = (o) => o.outputs.filter((x) => x.pin === 'GP25');
  assert.equal(node.engine.pulled('GP14'), true, 'its pull-up: a weak level');
  const b = node.run(500 * MS, [{ pin: 'GP14', t: 220 * MS, value: 0 }]);
  const edges = [...led(a), ...led(b)];
  assert.deepEqual(edges.map((e) => e.value), [1, 0, 1, 0]);
  for (let i = 1; i < edges.length; i++) assert.ok(Math.abs((edges[i].t - edges[i - 1].t) / MS - 100) < 0.5, `100 ms: ${(edges[i].t - edges[i - 1].t) / MS}`);
  assert.ok(edges[0].t > 20 * MS && edges[0].t < 60 * MS, `its first edge after the firmware's boot and its USB: ${edges[0].t / MS} ms`);
  assert.equal(text(node), 'tick 0 1\r\ntick 1 1\r\ntick 2 0\r\ntick 3 0\r\nTraceback (most recent call last):\r\n  File "<stdin>", line 9, in <module>\r\nZeroDivisionError: divide by zero\r\n>>> ');
  assert.deepEqual(node.messages().map((m) => [m.kind, m.text]), [['error', 'its program: Traceback (most recent call last): |   File "<stdin>", line 9, in <module> | ZeroDivisionError: divide by zero']]);
});

test('#7038 its folder\'s other files as modules; its console typed to (its REPL after the program); its state saved and restored, the same after', () => {
  const node = rp2350Contract({ program: { name: 'pico2/main.py', data: 'import util\nprint(util.twice(21))\n' }, files: [{ name: 'util.py', data: 'def twice(x):\n    return 2 * x\n' }] });
  node.run(150 * MS, []);
  assert.equal(text(node), '42\r\n>>> ');
  const saved = node.save();
  node.engine.send([...Buffer.from('print(6 * 7)\n')]);
  node.run(250 * MS, []);
  assert.equal(text(node), '42\r\n>>> print(6 * 7)\r\n42\r\n>>> ');
  node.restore(saved);
  assert.equal(text(node), '42\r\n>>> ', 'its console as it was');
  assert.deepEqual(node.messages(), []);
});

test('#9829 regression: a soft reset at its REPL (Ctrl-D) runs its program again, its files there, as the Pico\'s', () => {
  const node = rp2350Contract({ program: { name: 'pico2/main.py', data: 'import util\nprint(util.twice(21))\n' }, files: [{ name: 'util.py', data: 'def twice(x):\n    return 2 * x\n' }] });
  node.run(150 * MS, []);
  assert.equal(text(node), '42\r\n>>> ');
  node.engine.send([4]);
  node.run(500 * MS, []);
  assert.equal(text(node), '42\r\n>>> \r\nMPY: soft reboot\r\n42\r\n>>> ');
  assert.deepEqual(node.messages(), []);
});

test('#9829 a program that starts the second core (_thread) is told that it is not emulated, once, and waits', () => {
  const node = rp2350Contract({ program: { name: 'pico2/main.py', data: 'import _thread, time\nprint("before")\ntime.sleep_ms(10)\n_thread.start_new_thread(print, ("second",))\nprint("after")\n' } });
  node.run(400 * MS, []);
  assert.deepEqual(node.messages().map((m) => [m.kind, m.text]), [['warning', "SIO's FIFO to core 1 written: core 1 is not emulated, the word is lost"]]);
  // (what it printed is out by then: what is still in its USB port when it stops there is not)
  assert.equal(text(node), 'before\r\n');
});

const SYS = (py) => ({ format: 'silinx-system', version: 2, name: 's', nodes: [
  { id: 'pico2', kind: 'mcu', board: 'pico2', lang: 'micropython', firmware: 'pico2/main.py', interfaces: [{ name: 'UART0', kind: 'uart', baud: 9600, frame: '8N1' }] },
  { id: 'term', kind: 'terminal', interfaces: [{ name: 'serial', kind: 'uart', baud: 9600, frame: '8N1' }] }],
links: [{ id: 'serial', kind: 'uart', a: 'pico2.UART0', b: 'term.serial' }], py });
async function sim(py, opts = {}) {
  const r = await prepareSystem(SYS(py), { firmware: async () => py, ...opts });
  assert.ok(!r.error, r.error);
  runs.push(r);
  return r;
}

test('#7038 a System: the Pico 2 emulated (its kind\'s), UART(0) on GP0 and GP1 to a terminal both ways as its frames; no warnings', async () => {
  const py = ['from machine import UART, Pin', 'import time', 'u = UART(0, 9600, tx=Pin(0), rx=Pin(1))', 'u.write(b"Hi\\n")',
    'while True:', '    if u.any():', '        u.write(u.read(1).upper())', '    time.sleep_ms(1)', ''].join('\n');
  const r = await sim(py);
  r.sim.run(150 * MS);
  assert.ok(engineOf(r.sim.nodes.get('pico2')).soc, 'emulated: its RP2350');
  r.terminals.get('term').send([...Buffer.from('ab')]);
  r.sim.run(r.sim.now + 60 * MS);
  const rep = systemReport(r);
  assert.equal(rep.terminals.term, 'Hi\nAB');
  assert.deepEqual([r.sim.messages('error'), r.sim.messages('warning')], [[], []]);
});

test('#7038 the debugger on the Pico 2: its program stopped at its breakpoint, Into, Over, Continue; its call stack and globals', { timeout: 120000 }, async () => {
  const py = ['from machine import Pin', 'import time', 'led = Pin(25, Pin.OUT)', 'count = 0', 'def bump(n):', '    global count', '    count += n',
    '    return count', 'while True:', '    bump(1)', '    led.toggle()', '    time.sleep_ms(1)', ''].join('\n');
  const r = await sim(py, { breakpoints: [{ file: 'pico2/main.py', line: 10 }] });
  const a = r.sim.run(300 * MS);
  assert.deepEqual([a.stopped?.node, a.stopped?.line], ['pico2', 10]);
  const state = () => engineOf(r.sim.nodes.get('pico2')).debugState();
  const on = (o) => { assert.equal(r.sim.resume(o), null); r.sim.run(r.sim.now + 50 * MS); return [r.sim.stopped?.line, stackText(state().stack)]; };
  assert.deepEqual(state().vars, [{ name: 'count', value: '0' }]);
  assert.deepEqual(on({ mode: 'into' }), [7, 'bump (pico2/main.py:7) ← main (pico2/main.py:10)']);
  assert.deepEqual(on({ mode: 'out' }), [11, 'main (pico2/main.py:11)']);
  assert.deepEqual(on({ mode: 'continue' }), [10, 'main (pico2/main.py:10)']);
  assert.deepEqual(state().vars, [{ name: 'count', value: '1' }]);
  assert.deepEqual([r.sim.messages('error'), r.sim.messages('warning')], [[], []]);
});

test('#7038 CircuitPython on the Pico 2: code.py on its drive with lib/, its console from "code.py output:", GP25 by digitalio every 100 ms, its traceback its error', { timeout: 180000 }, () => {
  const py = ['import board, digitalio, time', 'import util', 'led = digitalio.DigitalInOut(board.LED)', 'led.direction = digitalio.Direction.OUTPUT',
    'for i in range(3):', '    led.value = not led.value', '    print("tick", util.twice(i))', '    time.sleep(0.1)', 'print(1 / 0)', ''].join('\n');
  const node = rp2350Contract({ runtime: 'circuitpython', program: { name: 'pico2/code.py', data: py }, files: [{ name: 'lib/util.py', data: 'def twice(x):\n    return 2 * x\n' }] });
  assert.deepEqual(node.fidelity, RP2350_CP_FIDELITY);
  const r = node.run(650 * MS, []);
  // (GP25 CircuitPython's status LED too, before code.py and after its error: the program's an output at 0, then its
  // three toggles)
  const edges = r.outputs.filter((x) => x.pin === 'GP25' && x.t > 250 * MS && x.t < 550 * MS);
  assert.deepEqual(edges.map((e) => e.value), [0, 1, 0, 1]);
  for (let i = 2; i < edges.length; i++) assert.ok(Math.abs((edges[i].t - edges[i - 1].t) / MS - 100) < 1, `100 ms: ${(edges[i].t - edges[i - 1].t) / MS}`);
  assert.match(text(node), /^code\.py output:\r\ntick 0\r\ntick 2\r\ntick 4\r\nTraceback \(most recent call last\):\r\n {2}File "code\.py", line 9, in <module>\r\nZeroDivisionError: division by zero\r\n/);
  assert.deepEqual(node.messages().map((m) => [m.kind, m.text]), [['error', 'its program: Traceback (most recent call last): | File "code.py", line 9, in <module> | ZeroDivisionError: division by zero']]);
});

test('#9138 #9139 CircuitPython on the Pico 2: pwmio.PWMOut on GP15 (2 kHz asked, its TOP 65534 and DIV 1.125), three quarters high; analogio, the CPU\'s temperature, analogbufio by the DMA', { timeout: 180000 }, () => {
  const py = ['import board, pwmio, analogio, analogbufio, array, time, microcontroller',
    'p = pwmio.PWMOut(board.GP15, frequency=2000, duty_cycle=49152)',
    'print("adc", analogio.AnalogIn(board.GP26).value, analogio.AnalogIn(board.GP27).value)',
    'print("temp", round(microcontroller.cpu.temperature))',
    'buf = array.array("H", [0] * 16)', 'b = analogbufio.BufferedIn(board.GP28, sample_rate=10000)', 't = time.monotonic_ns()', 'b.readinto(buf)',
    'print("buf", (time.monotonic_ns() - t) // 100000, min(buf), max(buf))', 'time.sleep(0.01)', ''].join('\n');
  const node = rp2350Contract({ runtime: 'circuitpython', program: { name: 'pico2/code.py', data: py } });
  const r = node.run(800 * MS, [{ pin: 'GP26', t: 1 * MS, value: 1 }, { pin: 'GP28', t: 1 * MS, value: 1 }]);
  assert.match(text(node), /^code\.py output:\r\nadc 65535 0\r\ntemp 27\r\nbuf 1[56] 65535 65535\r\n/);
  const e = r.outputs.filter((x) => x.pin === 'GP15'), rises = e.filter((x) => x.value === 1).slice(2, 6);
  // (65535 steps of 1.125 cycles of 150 MHz: 491.5125 µs)
  for (let i = 1; i < rises.length; i++) assert.ok(Math.abs((rises[i].t - rises[i - 1].t) / 1e6 - 491.5125) < 0.01, `${(rises[i].t - rises[i - 1].t) / 1e6} µs`);
  const k = e.indexOf(rises[0]);
  assert.ok(Math.abs((e[k + 1].t - e[k].t) / 1e6 - 368.64) < 0.01, `high ${(e[k + 1].t - e[k].t) / 1e6} µs`);
  assert.deepEqual(node.messages(), []);
});

test('#9144 CircuitPython\'s audiopwmio on the Pico 2: a RawSample at 8 kHz looped, its levels on GP16\'s PWM changed every 125 µs by the DMA paced by a pacing timer', { timeout: 180000 }, () => {
  const py = ['import board, audiocore, audiopwmio, array, time', 's = array.array("H", [0, 16384, 32768, 49152] * 8)', 'a = audiopwmio.PWMAudioOut(board.GP16)',
    'a.play(audiocore.RawSample(s, sample_rate=8000), loop=True)', 'time.sleep(0.02)', 'print("playing", a.playing)', 'a.stop()', ''].join('\n');
  const node = rp2350Contract({ runtime: 'circuitpython', program: { name: 'pico2/code.py', data: py } });
  const r = node.run(700 * MS, []);
  assert.match(text(node), /^code\.py output:\r\nplaying True\r\n/);
  // (each high time a sample's level; a level's change a sample's start: 125 µs apart, but where the 0's, with no
  // high time, stands between)
  const e = r.outputs.filter((x) => x.pin === 'GP16'), highs = [];
  for (let i = 0; i + 1 < e.length; i++) if (e[i].value === 1) highs.push({ t: e[i].t, us: Math.round((e[i + 1].t - e[i].t) / 1e5) / 10 });
  // (the play's: from its first sample's high time to its last; before it and after a.stop(), the PWM's set-up and rest)
  const i0 = highs.findIndex((h) => h.us >= 1), i1 = highs.findLastIndex((h) => h.us >= 1), play = highs.slice(i0, i1 + 1);
  assert.ok(play.length > 1000);
  assert.deepEqual([...new Set(play.map((h) => h.us))].sort(), [1.7, 3.4, 5.1]);
  // (a level's start: its first high time; 3.4 µs's starts four samples apart, 500 µs, 5.1 µs's a sample after them)
  const starts = (us) => play.filter((h, i) => i > 0 && h.us === us && play[i - 1].us !== us).map((h) => h.t / 1e6);
  const s34 = starts(3.4), s51 = starts(5.1);
  assert.ok(s34.length > 20);
  for (let i = 1; i < s34.length; i++) assert.ok(Math.abs(s34[i] - s34[i - 1] - 500) < 7, `500 µs: ${s34[i] - s34[i - 1]}`);
  for (let i = 0; i < s34.length; i++) assert.ok(Math.abs(s51[i] - s34[i] - 125) < 7, `125 µs: ${s51[i] - s34[i]}`);
  assert.deepEqual(node.messages(), []);
});

test('#7038 two Pico 2 Ws through the broker (Silinx\'s network and umqtt.simple, as the Pico Ws\'): b publishes, a\'s callback gets it; no warnings', { timeout: 180000 }, async () => {
  const A = ['import network', 'from machine import Pin', 'from umqtt.simple import MQTTClient', 'w = network.WLAN(network.STA_IF)', 'w.active(True)', 'w.connect("lab", "secret")',
    'print("wifi", w.isconnected())', 'def cb(topic, msg):', '    print("got", topic, msg)', '    Pin(15, Pin.OUT).value(1)', 'c = MQTTClient("a", "broker")', 'c.set_callback(cb)', 'c.connect()',
    'c.subscribe(b"room/+")', 'while True:', '    c.wait_msg()', ''].join('\n');
  const B = ['import time', 'from umqtt.simple import MQTTClient', 'c = MQTTClient("b", "broker")', 'c.connect()', 'time.sleep_ms(300)', 'c.publish(b"room/t", b"21")', 'print("sent")', ''].join('\n');
  const S = { format: 'silinx-system', version: 2, name: 'net', nodes: [
    { id: 'a', kind: 'mcu', board: 'pico2-w', lang: 'micropython', firmware: 'a/main.py', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] },
    { id: 'b', kind: 'mcu', board: 'pico2-w', lang: 'micropython', firmware: 'b/main.py', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] },
    { id: 'broker', kind: 'broker', interfaces: [{ name: 'mqtt', kind: 'mqtt' }] }],
  links: [{ id: 'wa', kind: 'mqtt', a: 'a.mqtt', b: 'broker.mqtt' }, { id: 'wb', kind: 'mqtt', a: 'b.mqtt', b: 'broker.mqtt' }] };
  const r = await prepareSystem(S, { firmware: async (p) => (p.startsWith('a/') ? A : B) });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(1500 * MS);
  const rep = systemReport(r);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.ok(engineOf(r.sim.nodes.get('a')).soc, 'emulated: its RP2350');
  assert.deepEqual([rep.terminals['a.repl'], rep.terminals['b.repl']], ['wifi True\r\ngot b\'room/t\' b\'21\'\r\n', 'sent\r\n>>> ']);
  assert.equal(r.sim.nodes.get('a').value('GP15'), 1);
  const said = rep.mqtt.broker.map((e) => `${e.client} ${e.dir} ${e.type}${e.topic ? ` ${e.topic}` : ''}`);
  assert.deepEqual(said.filter((x) => / (publish|message|subscribe|suback)/.test(x)), ['a in subscribe room/+', 'a out suback room/+', 'b in publish room/t', 'a out message room/t']);
});

test('#9268 a voltage pin: ADC(0) on its firmware reads GP26\'s voltage (12 bits of 3.3 V, MicroPython\'s 16); null, its level\'s again', () => {
  const py = ['from machine import ADC', 'import time', 'a = ADC(0)', 'for i in range(2):', '    print("adc", a.read_u16() >> 4)', '    time.sleep_ms(300)', ''].join('\n');
  const node = rp2350Contract({ program: { name: 'pico2/main.py', data: py } });
  assert.ok(node.inputs.has('~GP26'));
  node.run(150 * MS, [{ pin: '~GP26', t: 0, value: 1.65 }]);
  node.run(600 * MS, [{ pin: '~GP26', t: 160 * MS, value: null }]);
  assert.deepEqual(text(node).split('\r\n').filter((l) => l.startsWith('adc')), [`adc ${Math.round(1.65 / 3.3 * 4095)}`, 'adc 0']);
});
