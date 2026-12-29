// The MCP server with a System's MQTT broker (#5500, #2674: as the bench's editor and Simulate Bench; #6590: edit_system
// gone): edit_circuit places two Pico Ws and a broker on the bench, gives each its program; the broker's MQTT links its part's
// (written: no tool edits them); check_drawing describes and checks them (a Pico's MQTT refused by edit_circuit); simulate runs
// them: the broker's traffic in its data, its view's text a terminal's, the subscriber's console. The firmware's files from
// the tests' shared folder (SILINX_RP2040_CACHE).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scratchEnv } from './server-helpers.js';
import { unlabelled } from './mcp-label.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let tmp;
before(async () => { tmp = await scratchEnv('silinx-mcp-system-mqtt-'); });
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const { handle } = await import('../server/mcp.js');
let id = 0;
async function call(name, args = {}) {
  const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result;
  return { text: r.content[0].text, data: unlabelled(r.structuredContent), isError: r.isError };
}
const ok = async (name, args) => { const r = await call(name, args); assert.equal(r.isError, false, r.text); return r; };
const BENCH = 'bench.circ.json';
const SUB = 'from umqtt.simple import MQTTClient\nc = MQTTClient("sub", "broker")\nc.set_callback(lambda t, m: print(t, m))\nc.connect()\nc.subscribe(b"lab/#")\nwhile True:\n    c.wait_msg()\n';
const PUB = 'import time\nfrom umqtt.simple import MQTTClient\nc = MQTTClient("pub", "broker")\nc.connect()\ntime.sleep_ms(200)\nc.publish(b"lab/door", b"open", retain=True)\n';

test('#5500 edit_circuit places a broker and two Pico Ws; check_drawing describes them; simulate: the broker\'s traffic, the subscriber\'s console', async () => {
  // (its devices placed on its empty bench first, a multi-device project from them, #7925; their programs then)
  await ok('new_project', { name: 'm', start: 'multi' });
  const e = await ok('edit_circuit', { project: 'm', path: BENCH, operations: [
    { op: 'add', type: 'pico-w', at: [0, 0], label: 'sub' }, { op: 'add', type: 'pico-w', at: [0, 40] }, { op: 'add', type: 'mqtt-broker', at: [60, 0] }, { op: 'set', id: 'RP2', label: 'pub' },
  ] });
  assert.deepEqual(e.text.split('\n').slice(0, 7), ['RP1 (pico-w) added', 'sub: on the bench, its Raspberry Pi Pico W (RP1, labelled sub)', 'RP2 (pico-w) added', 'pico: on the bench, its Raspberry Pi Pico W (RP2, labelled pico)',
    'MB1 (mqtt-broker) added', 'broker: on the bench, its MQTT broker (MB1, labelled broker)', 'RP2: its device pico renamed pub']);
  await ok('write_file', { project: 'm', path: 'sub/main.py', text: SUB });
  await ok('write_file', { project: 'm', path: 'pub/main.py', text: PUB });
  const f = await ok('edit_circuit', { project: 'm', path: BENCH, operations: [{ op: 'set', id: 'RP1', firmware: 'sub/main.py' }, { op: 'set', id: 'RP2', firmware: 'pub/main.py' }] });
  assert.deepEqual(f.text.split('\n'), ['RP1 (device sub): firmware "sub/main.py"', 'RP2 (device pub): firmware "pub/main.py"',
    'WARNING: sub (Raspberry Pi Pico W) joins nothing', 'WARNING: pub (Raspberry Pi Pico W) joins nothing', 'WARNING: broker (MQTT broker) joins nothing', 'Process "Check Circuit" of bench.circ.json completed successfully with 3 warning(s).']);
  // (an MQTT link, #6701: edit_circuit's cable from a board's MQTT interface to the broker's, kept by the broker's part, no
  // cable; its client's end first)
  const L = await ok('edit_circuit', { project: 'm', path: BENCH, operations: [{ op: 'cable', a: 'sub.mqtt', b: 'broker.mqtt', id: 'mqtt' }, { op: 'cable', a: 'broker.mqtt', b: 'pub.mqtt' }] });
  assert.deepEqual(L.text.split('\n'), ['mqtt: an MQTT link from sub.mqtt to broker.mqtt', 'c1: an MQTT link from broker.mqtt to pub.mqtt', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const P = await import('../server/projects.js'), at = path.join(P.projectDir('m'), BENCH);
  const m = JSON.parse(fs.readFileSync(at, 'utf8'));
  assert.deepEqual([m.parts.find(p => p.id === 'MB1').links, m.cables ?? []], [[{ id: 'mqtt', a: 'sub.mqtt', b: 'broker.mqtt' }, { id: 'c1', a: 'pub.mqtt', b: 'broker.mqtt' }], []]);
  // (refused, nothing written: two boards' MQTT interfaces; a board's on a link already)
  const before = fs.readFileSync(at, 'utf8');
  for (const [op, why] of [[{ op: 'cable', a: 'sub.mqtt', b: 'pub.mqtt' }, 'sub.mqtt and pub.mqtt: an MQTT link joins a board\'s MQTT interface to an MQTT broker\'s'],
    [{ op: 'cable', a: 'sub.mqtt', b: 'broker.mqtt' }, 'sub.mqtt is on mqtt already: an interface joins one cable or link']]) {
    const no = await call('edit_circuit', { project: 'm', path: BENCH, operations: [op] });
    assert.deepEqual([no.isError, no.text], [true, `edit_circuit: operation 0 (cable): ${why} (nothing written)`]);
  }
  assert.equal(fs.readFileSync(at, 'utf8'), before);
  // (deleted as a cable is, then made again)
  const d = await ok('edit_circuit', { project: 'm', path: BENCH, operations: [{ op: 'delete', id: 'c1' }, { op: 'cable', a: 'pub.mqtt', b: 'broker.mqtt', id: 'mqtt2' }] });
  assert.deepEqual(d.text.split('\n'), ['c1 deleted', 'mqtt2: an MQTT link from pub.mqtt to broker.mqtt', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const c = await ok('check_drawing', { project: 'm', file: BENCH });
  assert.equal(c.text.split('\n').at(-1), `Process "Check Bench" of bench.circ.json completed successfully.`);
  assert.deepEqual(c.text.split('\n').filter(l => /^(device|bench|link|  mqtt)/.test(l)), ['device sub: Raspberry Pi Pico W, program sub/main.py, in MicroPython', '  mqtt: MQTT', 'device pub: Raspberry Pi Pico W, program pub/main.py, in MicroPython', '  mqtt: MQTT',
    'device broker: MQTT broker', '  mqtt: MQTT', 'bench: the bench, circuit bench.circ.json', 'link mqtt: MQTT sub.mqtt ↔ broker.mqtt', 'link mqtt2: MQTT pub.mqtt ↔ broker.mqtt']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('simulate', { project: 'm', top: BENCH, time_ns: 1200e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.deepEqual(s.data.terminals['sub.repl'], 'b\'lab/door\' b\'open\'\r\n');
  assert.deepEqual(s.data.mqtt.broker.filter(m => m.topic === 'lab/door' || m.topic === 'lab/#').map(m => [m.client, m.dir, m.type, m.topic, m.payload ?? null, m.retain ?? null]),
    [['sub', 'in', 'subscribe', 'lab/#', null, null], ['sub', 'out', 'suback', 'lab/#', null, null], ['pub', 'in', 'publish', 'lab/door', 'open', true], ['sub', 'out', 'message', 'lab/door', 'open', false]]);
  assert.ok(s.text.split('\n').some(l => /^broker broker: 8 message\(s\)/.test(l)), s.text);
});

test('#5500 a Pico\'s MQTT interface refused by edit_circuit (nothing written)', async () => {
  await ok('edit_circuit', { project: 'm', path: BENCH, operations: [{ op: 'add', type: 'pico', at: [0, 80], label: 'plain' }] });
  const P = await import('../server/projects.js'), at = path.join(P.projectDir('m'), BENCH), before = fs.readFileSync(at, 'utf8');
  const r = await call('edit_circuit', { project: 'm', path: BENCH, operations: [{ op: 'interface', id: 'RP3', add: { kind: 'mqtt' } }] });
  assert.deepEqual([r.isError, r.text], [true, 'edit_circuit: operation 0 (interface): plain: an MQTT interface is a network\'s: a Pico W\'s, a Pico 2 W\'s or an ESP32\'s (nothing written)']);
  assert.equal(fs.readFileSync(at, 'utf8'), before);
});

test('#9038 an ESP32 DevKitC subscribes as the Pico W does: edit_circuit places it and cables its MQTT; check_drawing; simulate', async () => {
  await ok('new_project', { name: 'e', start: 'multi' });
  const e = await ok('edit_circuit', { project: 'e', path: BENCH, operations: [
    { op: 'add', type: 'esp32-devkitc', at: [0, 0], label: 'sub' }, { op: 'add', type: 'pico-w', at: [0, 40], label: 'pub' }, { op: 'add', type: 'mqtt-broker', at: [60, 0] },
  ] });
  const esp = e.text.split('\n')[0].split(' ')[0];
  await ok('write_file', { project: 'e', path: 'sub/main.py', text: SUB });
  await ok('write_file', { project: 'e', path: 'pub/main.py', text: PUB });
  const pico = e.text.split('\n').find(l => / \(pico-w\) added$/.test(l)).split(' ')[0];
  await ok('edit_circuit', { project: 'e', path: BENCH, operations: [{ op: 'set', id: esp, firmware: 'sub/main.py' }, { op: 'set', id: pico, firmware: 'pub/main.py' }] });
  const L = await ok('edit_circuit', { project: 'e', path: BENCH, operations: [{ op: 'cable', a: 'sub.mqtt', b: 'broker.mqtt', id: 'mqtt' }, { op: 'cable', a: 'pub.mqtt', b: 'broker.mqtt', id: 'mqtt2' }] });
  assert.deepEqual(L.text.split('\n'), ['mqtt: an MQTT link from sub.mqtt to broker.mqtt', 'mqtt2: an MQTT link from pub.mqtt to broker.mqtt', 'Process "Check Circuit" of bench.circ.json completed successfully.']);
  const c = await ok('check_drawing', { project: 'e', file: BENCH });
  assert.deepEqual(c.text.split('\n').filter(l => /^(device|bench|link|  mqtt)/.test(l)), ['device sub: ESP32 DevKitC, program sub/main.py, in MicroPython', '  mqtt: MQTT', 'device pub: Raspberry Pi Pico W, program pub/main.py, in MicroPython', '  mqtt: MQTT',
    'device broker: MQTT broker', '  mqtt: MQTT', 'bench: the bench, circuit bench.circ.json', 'link mqtt: MQTT sub.mqtt ↔ broker.mqtt', 'link mqtt2: MQTT pub.mqtt ↔ broker.mqtt']);
  assert.deepEqual([c.data.errors, c.data.warnings], [[], []]);
  const s = await ok('simulate', { project: 'e', top: BENCH, time_ns: 1200e6 });
  assert.deepEqual([s.data.warnings, s.data.errors], [[], []]);
  assert.equal(s.data.terminals['sub.repl'], 'b\'lab/door\' b\'open\'\n');
  assert.deepEqual(s.data.mqtt.broker.filter(m => m.topic === 'lab/door').map(m => [m.client, m.dir, m.type, m.payload]), [['pub', 'in', 'publish', 'open'], ['sub', 'out', 'message', 'open']]);
});

test('#5910 #6906 no profile limits a bench: an Embedded / SoC project\'s takes a Terminal and an MQTT broker, as a multi-device project\'s', async () => {
  await ok('new_project', { name: 'emb', start: 'multi' });
  const BENCH = 'bench.circ.json';
  const r = await ok('edit_circuit', { project: 'emb', path: BENCH, operations: [{ op: 'add', type: 'arduino-uno', at: [0, 0] }, { op: 'add', type: 'terminal', at: [40, 0] }, { op: 'add', type: 'mqtt-broker', at: [60, 0] }] });
  assert.match(r.text, /^uno: on the bench, its.*\n[\s\S]*^term: on the bench, its.*\n[\s\S]*^broker: on the bench, its/m);
  await ok('new_project', { name: 'sys', start: 'multi' });
  const s = await ok('edit_circuit', { project: 'sys', path: BENCH, operations: [{ op: 'add', type: 'terminal', at: [0, 0] }, { op: 'add', type: 'mqtt-broker', at: [20, 0] }] });
  assert.match(s.text, /^term: on the bench, its.*\n[\s\S]*^broker: on the bench, its/m);
});

