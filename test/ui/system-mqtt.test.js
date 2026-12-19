// UI (#5500, #9038: an ESP32 a client too): network links and an MQTT broker on a multi-device project's bench. A System of two Pico Ws (each with its MQTT
// interface) and a broker, linked, written as a System document: migrated onto its bench, the broker an MQTT broker part
// holding both links; Simulate Bench runs them (rp2040js on MicroPython, #5494), the broker's view (a terminal's: each
// message) shows b's publication reaching a, a's console its callback's print; a line typed to the broker's view published
// to a. Portuguese. The firmware's files from the tests' shared folder (SILINX_RP2040_CACHE). (The
// System editor's MQTT Broker tool, its + MQTT and its Link tool are gone with it: the links are written here.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const SYS = JSON.stringify({ format: 'silinx-system', version: 2, name: 'net', nodes: [
  { id: 'a', kind: 'mcu', board: 'pico-w', lang: 'micropython', firmware: 'a/main.py', interfaces: [{ name: 'mqtt', kind: 'mqtt' }], x: 0, y: 0 },
  { id: 'b', kind: 'mcu', board: 'pico-w', lang: 'micropython', firmware: 'b/main.py', interfaces: [{ name: 'mqtt', kind: 'mqtt' }], x: 0, y: 220 },
  { id: 'broker', kind: 'broker', interfaces: [{ name: 'mqtt', kind: 'mqtt' }], x: 360, y: 100 }],
links: [{ id: 'wa', kind: 'mqtt', a: 'a.mqtt', b: 'broker.mqtt' }, { id: 'mqtt', kind: 'mqtt', a: 'b.mqtt', b: 'broker.mqtt' }] }, null, 2);
const A = 'from umqtt.simple import MQTTClient\nc = MQTTClient("a", "broker")\nc.set_callback(lambda t, m: print("got", t, m))\nc.connect()\nc.subscribe(b"room/#")\nwhile True:\n    c.wait_msg()\n';
const B = 'import time\nfrom umqtt.simple import MQTTClient\nc = MQTTClient("b", "broker")\nc.connect()\ntime.sleep_ms(300)\nc.publish(b"room/t", b"21")\n';
const term = (page, id) => page.eval((ed, id) => document.querySelector(`${ed} .sys-term-out[data-term="${id}"]`)?.textContent ?? null, ED, id);

uiTest('#5500 the MQTT broker on the bench, the Pico Ws linked to it; Simulate Bench: b\'s message through the broker to a, a line typed to the broker; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NetSys', template: 'uart-fpga', files: { 'net.sys.json': SYS, 'a/main.py': A, 'b/main.py': B } });
  oldSystemProject(env, 'NetSys', { system: { simulate: { ms: 1500 } } });   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('NetSys');
  // (on its bench: the Pico Ws' parts, the broker's part with both links, #6477)
  const bench = JSON.parse(await fsp.readFile(path.join(env.server.workspace, 'NetSys', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.map((p) => [p.id, p.type, p.links ?? null]), [['RP1', 'pico-w', null], ['RP2', 'pico-w', null],
    ['MB1', 'mqtt-broker', [{ id: 'wa', a: 'a.mqtt', b: 'broker.mqtt' }, { id: 'mqtt', a: 'b.mqtt', b: 'broker.mqtt' }]]]);
  // Simulate Bench: b's publication through the broker to a
  await page.eval(() => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation('bench.circ.json'); }));
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${ed} .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed) => /broker -> a: message room\/t "21"/.test(document.querySelector(`${ed} .sys-term-out[data-term="broker"]`)?.textContent || '') && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [ED], { what: 'the message through the broker', timeout: 240000 });
  assert.equal(await term(page, 'a.repl'), 'got b\'room/t\' b\'21\'\r\n');
  assert.ok((await page.eval((ed) => [...document.querySelectorAll(`${ed} .sys-term-cap`)].map((c) => c.textContent), ED)).includes('broker · MQTT broker'));
  // a line typed to the broker's view: published, a gets it
  await page.click(`${ED} .sys-term:has([data-term="broker"]) .sys-term-in`);
  await page.type('room/door open');
  await page.key('Enter');
  await page.waitFor((ed) => /got b'room\/door' b'open'/.test(document.querySelector(`${ed} .sys-term-out[data-term="a.repl"]`)?.textContent || '') && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [ED], { what: 'the typed message at a', timeout: 240000 });
  assert.match(await term(page, 'broker'), /you -> broker: publish room\/door "open"\nbroker -> a: message room\/door "open"\n$/);
  const s = await page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state());
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  // Portuguese: the simulation's buttons, the broker part's name
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((ed) => document.querySelector(`${ed} .sys-waves`)?.textContent === 'Ondas' && document.querySelector(`${ed} .sys-restart`)?.textContent === 'Reiniciar', [ED], { what: 'Portuguese' });
  assert.equal(await page.eval(async () => (await import('/js/i18n.js')).t('MQTT broker')), 'broker MQTT');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 600000 });

// (#9038: an ESP32 DevKitC a client as the Pico W is, its MQTT interface its board's; Simulate Bench: the Pico W's
// message through the broker to the ESP32's callback)
uiTest('#9038 an ESP32 on the bench subscribes through the broker: Simulate Bench, the Pico W\'s message in the ESP32\'s console; no warning', E, async (page) => {
  const sys = JSON.parse(SYS);
  sys.nodes[0].board = 'esp32-devkitc';
  await makeProject(env, { name: 'NetEsp', template: 'uart-fpga', files: { 'net.sys.json': JSON.stringify(sys, null, 2), 'a/main.py': A, 'b/main.py': B } });
  oldSystemProject(env, 'NetEsp', { system: { simulate: { ms: 1500 } } });
  await page.openProject('NetEsp');
  const bench = JSON.parse(await fsp.readFile(path.join(env.server.workspace, 'NetEsp', 'bench.circ.json'), 'utf8'));
  assert.deepEqual(bench.parts.map((p) => [p.type, p.links ?? null]), [['esp32-devkitc', null], ['pico-w', null],
    ['mqtt-broker', [{ id: 'wa', a: 'a.mqtt', b: 'broker.mqtt' }, { id: 'mqtt', a: 'b.mqtt', b: 'broker.mqtt' }]]]);
  await page.eval(() => import('/js/bench-sim-open.js').then((m) => { m.openSystemSimulation('bench.circ.json'); }));
  await page.waitFor((ed) => window.Silinx.active?.id === 'syssim:bench.circ.json' && document.querySelector(`${ed} .sys-run-for`), [ED], { what: 'the simulation view' });
  await page.click(`${ED} .sys-run-for`);
  await page.waitFor((ed) => /broker -> a: message room\/t "21"/.test(document.querySelector(`${ed} .sys-term-out[data-term="broker"]`)?.textContent || '') && /got/.test(document.querySelector(`${ed} .sys-term-out[data-term="a.repl"]`)?.textContent || '') && !window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state()?.running, [ED], { what: 'the message at the ESP32', timeout: 240000 });
  assert.equal(await term(page, 'a.repl'), 'got b\'room/t\' b\'21\'\n');
  const s = await page.eval(() => window.SilinxApp.findDoc('syssim:bench.circ.json').sim.state());
  assert.deepEqual([s.warnings, s.errors], [[], []]);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()).filter(Boolean));
  assert.deepEqual(lines.filter((l) => /^(ERROR|WARNING)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 600000 });
