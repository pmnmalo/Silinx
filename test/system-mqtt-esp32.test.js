// An ESP32's MQTT, the Pico W's (#9038, core/micropython-net.js, core/bench-sim-esp32.js): an ESP32 DevKitC's MicroPython
// gets Silinx's `network` and `umqtt.simple` in its sys.modules and its console's sys.stdin polled; its messages go out as
// frames on its console, taken off it onto its network link, the broker's typed back to it. Two ESP32s through the
// broker: `a` connects its WLAN, subscribes to room/+ and waits; `b` publishes room/t 21; a's callback prints it and
// drives its GPIO2. An ESP32 and a Pico W the same way, the Pico W publishing. The broker's traffic, the REPLs' consoles,
// no warning; with no broker cabled, `connect` says so in its traceback; an ESP32 with no MQTT interface has no network
// modules (its program's import refused); a frame that is no message a warning.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { prepareSystem, systemReport, disposeSystem } from '../core/bench-run.js';
import { loadRp2040 } from '../core/bench-sim-rp2040.js';
import { esp32Prelude } from '../core/esp32-python.js';
import { NETWORK_SETUP } from '../core/micropython-net.js';
import { checkSystem } from '../core/bench-check.js';
import { addNode, addLink, addInterface } from '../core/bench-edit.js';
import { newSystem, normalizeSystem } from '../core/bench-doc.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
before(async () => { await import('../server/esp32-spawn.js'); await import('../server/rp2040-firmware.js'); await loadRp2040(); });
const runs = [];
after(() => runs.forEach(disposeSystem));

const A = (led = 'Pin(2, Pin.OUT)') => ['import network', 'from machine import Pin', 'from umqtt.simple import MQTTClient', 'w = network.WLAN(network.STA_IF)', 'w.active(True)', 'w.connect("lab", "secret")',
  'print("wifi", w.isconnected())', 'def cb(topic, msg):', '    print("got", topic, msg)', `    ${led}.value(1)`, 'c = MQTTClient("a", "broker")', 'c.set_callback(cb)', 'c.connect()',
  'c.subscribe(b"room/+")', 'while True:', '    c.wait_msg()', ''].join('\n');
const B = ['import time', 'from umqtt.simple import MQTTClient', 'c = MQTTClient("b", "broker")', 'c.connect()', 'time.sleep_ms(300)', 'c.publish(b"room/t", b"21")', 'print("sent")', ''].join('\n');
const MQTT = [{ name: 'mqtt', kind: 'mqtt' }];
const SYS = ({ a = 'esp32-devkitc', b = 'esp32-devkitc', links = true } = {}) => ({ format: 'silinx-system', version: 2, name: 'net', nodes: [
  { id: 'a', kind: 'mcu', board: a, lang: 'micropython', firmware: 'a/main.py', interfaces: MQTT },
  { id: 'b', kind: 'mcu', board: b, lang: 'micropython', firmware: 'b/main.py', interfaces: MQTT },
  { id: 'broker', kind: 'broker', interfaces: MQTT }],
links: links ? [{ id: 'wa', kind: 'mqtt', a: 'a.mqtt', b: 'broker.mqtt' }, { id: 'wb', kind: 'mqtt', a: 'b.mqtt', b: 'broker.mqtt' }] : [] });
async function run(sys, files, ms) {
  const r = await prepareSystem(sys, { firmware: async p => files[p.split('/')[0]] });
  assert.ok(!r.error, r.error);
  runs.push(r);
  r.sim.run(ms * 1e9);
  return { r, rep: systemReport(r) };
}
const said = rep => rep.mqtt.broker.map(e => `${e.client} ${e.dir} ${e.type}${e.topic ? ` ${e.topic}` : ''}${e.payload != null ? ` ${e.payload}` : ''}`);

test('#9038 the prelude: a networked ESP32\'s network modules, none without a network; its polled sys.stdin once, networked or not (#9643)', () => {
  const p = esp32Prelude('print(1)', 'worker', [], null, 'esp32', true);
  assert.ok(p.includes(NETWORK_SETUP), 'network and umqtt.simple put into its sys.modules');
  assert.match(p, /class _SilinxStdin:[\s\S]*_module\("select", poll=_SilinxPoll/);
  assert.ok(p.indexOf(NETWORK_SETUP) < p.indexOf('_pg = {'), 'before the program');
  const q = esp32Prelude('print(1)');
  assert.ok(!q.includes('_silinx_module("network"'), 'an ESP32 with no MQTT interface: no network');
  assert.deepEqual([p, q].map(x => x.split('class _SilinxStdin:').length), [2, 2]);
  // (a Pico 2's behavioural port keeps its sys.stdin, once)
  assert.equal(esp32Prelude('print(1)', 'worker', [], null, 'rp2', false).split('class _SilinxStdin:').length, 2);
});

test('#9038 the ESP32 boards have a network: placed, each its MQTT interface; cabled to the broker, checked clean', () => {
  for (const board of ['esp32-devkitc', 'esp32-devkit-v1', 'esp32-c3-devkitm', 'esp32-s3-devkitc', 'xiao-esp32c3', 'xiao-esp32s3', 'esp32c3-supermini', 'nano-esp32', 'd1-mini', 'nodemcu-v1']) {
    let s = newSystem('n');
    s = addNode(s, { kind: 'broker', id: 'broker' }).system;
    s = addNode(s, { kind: 'mcu', board, id: 'e' }).system;
    assert.ok(s.nodes.find(n => n.id === 'e').interfaces.some(f => f.kind === 'mqtt' && f.name === 'mqtt'), board);
    const l = addLink(s, { a: 'e.mqtt', b: 'broker.mqtt' });
    assert.equal(l.error, undefined, board);
    const c = checkSystem(normalizeSystem(l.system), { files: [] });
    assert.deepEqual(c.filter(d => /mqtt|network/i.test(d.message)).map(d => d.message), [], board);
  }
  // (a board with no network still refused, its message naming the ESP32's)
  let s = addNode(newSystem('n'), { kind: 'mcu', board: 'arduino-uno', id: 'u' }).system;
  assert.deepEqual(addInterface(s, 'u', { kind: 'mqtt' }), { error: 'u: an MQTT interface is a network\'s: a Pico W\'s, a Pico 2 W\'s or an ESP32\'s' });
});

test('#9038 two ESP32s through the broker: b publishes, a\'s callback gets it and drives its GPIO2; no warning', async () => {
  const { r, rep } = await run(SYS(), { a: A(), b: B }, 1500);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['a.repl'], 'wifi True\ngot b\'room/t\' b\'21\'\n');
  assert.equal(rep.terminals['b.repl'], 'sent\n');
  assert.equal(r.sim.nodes.get('a').value('GPIO2'), 1);
  assert.deepEqual(said(rep).filter(x => / (publish|message|subscribe|suback)/.test(x)), ['a in subscribe room/+', 'a out suback room/+', 'b in publish room/t 21', 'a out message room/t 21']);
  assert.deepEqual(said(rep).filter(x => /connect|connack/.test(x)).sort(), ['a in connect', 'a out connack', 'b in connect', 'b out connack']);
  const pub = rep.mqtt.broker.find(e => e.type === 'publish');
  assert.ok(pub.t > 300e9 && pub.t < 600e9, `published after b's 300 ms: ${pub.t}`);
  assert.deepEqual(rep.traffic, [], 'no wire\'s bytes: the network link\'s messages are the broker\'s');
});

test('#9038 an ESP32 and a Pico W through the broker: the Pico W publishes, the ESP32 gets it', async () => {
  const { r, rep } = await run(SYS({ b: 'pico-w' }), { a: A(), b: B }, 1500);
  assert.deepEqual([rep.warnings, rep.errors], [[], []]);
  assert.equal(rep.terminals['a.repl'], 'wifi True\ngot b\'room/t\' b\'21\'\n');
  assert.equal(rep.terminals['b.repl'], 'sent\r\n>>> ');
  assert.equal(r.sim.nodes.get('a').value('GPIO2'), 1);
  assert.deepEqual(said(rep).filter(x => / (publish|message)/.test(x)), ['b in publish room/t 21', 'a out message room/t 21']);
});

test('#9038 an ESP32 with no broker cabled: connect says no broker answered, in its traceback', async () => {
  const { rep } = await run(SYS({ links: false }), { a: A(), b: B }, 2500);
  assert.deepEqual(rep.warnings, []);
  assert.deepEqual(rep.errors.map(e => e.replace(/ \| .*\| /, ' … ')).sort(), ['a: its program: Traceback (most recent call last): … MQTTException: no broker answered', 'b: its program: Traceback (most recent call last): … MQTTException: no broker answered']);
});

test('#9038 an ESP32 with no MQTT interface: no network modules, its import refused', async () => {
  const sys = { format: 'silinx-system', version: 2, name: 'n', nodes: [{ id: 'a', kind: 'mcu', board: 'esp32-devkitc', lang: 'micropython', firmware: 'a/main.py', interfaces: [] }], links: [] };
  const { rep } = await run(sys, { a: 'from umqtt.simple import MQTTClient\n' }, 50);
  assert.deepEqual(rep.warnings, []);
  assert.equal(rep.errors.length, 1);
  assert.match(rep.errors[0], /^a: its program: Traceback .*ImportError: no module named 'umqtt/);
});

test('#9038 a frame that is no message: a warning, the program runs on', async () => {
  const sys = SYS();
  const { rep } = await run(sys, { a: 'import sys\nsys.stdout.write("\\x1e{bad\\n")\nprint("on")\n', b: 'print("b")\n' }, 50);
  assert.deepEqual(rep.errors, []);
  assert.deepEqual(rep.warnings, ['a: its network: a frame that is no message: {bad']);
  assert.equal(rep.terminals['a.repl'], 'on\n');
});
