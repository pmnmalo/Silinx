// UI (#6328, the assembly model's phase 3; core/circuit-cables.js, web/js/circuit-cables-ui.js): a multi-device project's bench
// and its communication cables, uart-fpga-esp32 on a bench (its UART a cable, its stored link removed). The Circuit
// editor: the cable drawn between the ESP32 and the Basys2, two wires, its label (`c1 · UART · 9600 8N1`); selected, its
// Properties (what it carries, its ends); deleted (Del); made again with the Cable tool (a board's interface in a menu,
// then the other's: the other kinds and the same board's not offered); Check says nothing of the boards it joins. The
// Cable tool not on a circuit that is no bench. An MQTT link drawn with the Cable tool, the broker's part keeping it (#6701).
// In Portuguese. No warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject } from './harness.js';
import { exampleSystemText } from '../example-system.mjs';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SYS = JSON.parse(exampleSystemText('uart-fpga-esp32'));
SYS.links = [];
SYS.nodes.push({ id: 'bench', kind: 'circuit', circuit: 'bench/bench.circ.json', interfaces: [], x: 0, y: 300 });
const BENCH = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl',
  parts: [{ id: 'E1', type: 'esp32-devkitc', x: 0, y: 0, label: 'esp' }, { id: 'B1', type: 'fpga-basys2', x: 40, y: 0, label: 'fpga' }], wires: [],
  cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }] };
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
// a pointer press on a part of the canvas (the Cable tool's click)
const pressPart = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, ED, id);
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label);

async function openBench(page, name) {
  await makeProject(env, { name, template: 'uart-fpga-esp32', files: { 'uart_fpga_esp32.sys.json': JSON.stringify(SYS, null, 2), 'bench/bench.circ.json': JSON.stringify(BENCH, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1]`), [ED], { what: 'the cable drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
}

uiTest('#6328 a bench\'s cable: drawn, its Properties, deleted, made again with the Cable tool; Check; Portuguese', E, async (page) => {
  await openBench(page, 'Cables');
  assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} .circ-canvas [data-id=c1]`); return [g.dataset.kind, g.querySelectorAll('.circ-cable-wire').length, g.querySelector('.circ-cable-label').textContent]; }, ED), ['cable', 2, 'c1 · UART · 9600 8N1']);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`)?.hidden, ED), false);
  // (selected: its Properties)
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [ED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => [f.querySelector('span').textContent, f.querySelector('input').value]), ED),
    [['Carries', 'UART · 9600 8N1'], ['From', 'esp.UART2'], ['To', 'fpga.uart']]);
  // (Check: nothing of the two boards, a cable joining them)
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  // (deleted)
  await page.click(`${ED} .circ-canvas`);
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.key('Delete');
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-canvas [data-id=c1]`), [ED], { what: 'deleted' });
  assert.equal('cables' in await model(page), false);
  // (the Cable tool: the ESP32's interfaces, then the Basys2's of that kind)
  await page.click(`${ED} .circ-cable-tool`);
  await pressPart(page, 'E1');
  assert.deepEqual(await menu(page), [['UART2 (UART)', false]]);
  await choose(page, 'UART2 (UART)');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /Cable: from esp\.UART2; now click the other board$/.test(l.textContent)), [], { what: 'its first end' });
  await pressPart(page, 'B1');
  const second = await menu(page);
  assert.deepEqual(second.find(([l]) => l === 'uart (UART)'), ['uart (UART)', false]);
  await choose(page, 'uart (UART)');
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1] .circ-cable-label`)?.textContent === 'c1 · UART · 9600 8N1', [ED], { what: 'the cable made' });
  assert.deepEqual((await model(page)).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-cable-tool`)?.textContent.trim() === 'Cabo', [ED], { what: 'Portuguese' });
    await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((s) => s.textContent).join() === 'Leva,De,Para', [ED], { what: 'its Properties in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6701 an MQTT link drawn with the Cable tool: a Pico W\'s MQTT interface to the broker\'s, kept by the broker\'s part; two boards\' refused; Portuguese', E, async (page) => {
  const NET = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', wires: [],
    parts: [{ id: 'RP1', type: 'pico-w', x: 0, y: 0, label: 'w' }, { id: 'RP2', type: 'pico-w', x: 0, y: 40, label: 'v' }, { id: 'MB1', type: 'mqtt-broker', x: 60, y: 0, label: 'broker' }] };
  await makeProject(env, { name: 'MqttLink', template: 'uart-fpga-esp32', files: { 'bench/bench.circ.json': JSON.stringify(NET, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('MqttLink');
  await page.eval(() => window.SilinxApp.openFile('bench/bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=MB1]`), [ED], { what: 'the bench' });
  await page.eval(() => { const ed = window.Silinx.active.circuitEditor; if (ed.componentView?.()) ed.setComponentView?.(false); ed.fit(); });
  // (refused: two boards' MQTT interfaces, the broker's words in the console)
  await page.click(`${ED} .circ-cable-tool`);
  await pressPart(page, 'RP1');
  await choose(page, 'mqtt (MQTT)');
  await pressPart(page, 'RP2');
  await choose(page, 'mqtt (MQTT)');
  await page.waitFor(() => /w\.mqtt and v\.mqtt: an MQTT link joins a board's MQTT interface to an MQTT broker's/.test(window.__console()), [], { what: 'refused' });
  // (made: the broker's part keeps it, no cable)
  await page.click(`${ED} .circ-cable-tool`);
  await pressPart(page, 'RP1');
  await choose(page, 'mqtt (MQTT)');
  await pressPart(page, 'MB1');
  await choose(page, 'mqtt (MQTT)');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'MB1').links?.length === 1, [], { what: 'the link made' });
  const m = await model(page);
  assert.deepEqual([m.parts.find((p) => p.id === 'MB1').links, m.cables ?? []], [[{ id: 'c1', a: 'w.mqtt', b: 'broker.mqtt' }], []]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.click(`${ED} .circ-cable-tool`);
    await pressPart(page, 'RP2');
    await choose(page, 'mqtt (MQTT)');
    await pressPart(page, 'RP1');
    await choose(page, 'mqtt (MQTT)');
    await page.waitFor(() => /v\.mqtt e w\.mqtt: uma ligação MQTT liga a interface MQTT de uma placa à de um broker MQTT/.test(window.__console()), [], { what: 'refused in Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6328 a circuit that is no System\'s bench: no Cable tool', E, async (page) => {
  await makeProject(env, { name: 'NoBench', top: '', files: { 'xc3s250e/src/c.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [{ id: 'S1', type: 'logic-switch', x: 0, y: 0 }], wires: [] }) } });
  await page.openProject('NoBench');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/c.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=S1]`), [ED], { what: 'the circuit editor' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`)?.hidden, ED), true);
  assert.deepEqual(await problems(page), []);
});
