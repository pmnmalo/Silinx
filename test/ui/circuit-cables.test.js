// UI (#6328, the assembly model's phase 3; core/circuit-cables.js, web/js/circuit-cables-ui.js): a multi-device project's bench
// and its communication cables, uart-fpga-esp32 on a bench (its UART a cable, its stored link removed). The Circuit
// editor: the cable drawn between the ESP32 and the Basys2, two wires, its label (`c1 · UART · 9600 8N1`); selected, its
// Properties (what it carries, its ends); Check says nothing of the boards it joins. Its cables are edited in the component
// view alone, its wires in the parts view alone (#8552): the parts view has Wire, not Cable, and refuses the cable's Del
// (the console says where); the component view has Cable in Wire's place, not Wire (the Wire tool chosen there: none); there
// the cable deleted (Del) and made again with the Cable tool (a board's interface in a menu, then the other's: the other
// kinds and the same board's not offered). The Cable tool not on a circuit that is no bench, Wire there. An MQTT link drawn with the Cable tool, the broker's part keeping it (#6701).
// In Portuguese. No warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setupUi, uiTest, makeProject } from './harness.js';
import { exampleFiles } from '../example-system.mjs';
import { cableTool } from './bench-view.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
// (the example's bench, its devices' settings on their parts (E1 the ESP32, B1 the Basys2), its cable c1: a System document of
// before is its migration's alone, #7925)
const EX = JSON.parse(exampleFiles('uart-fpga-esp32').texts['bench.circ.json']);
const BENCH = { ...EX, parts: EX.parts.map((p) => ({ ...p, id: { esp: 'E1', fpga: 'B1' }[p.label] })), cables: [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }] };
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const model = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel());
// the tools shown, their names, and where the second one stands (#8552: Cable and Wire in the same place)
const tools = (page) => page.eval((ed) => { const b = [...document.querySelectorAll(`${ed} .circ-toolbar .circ-tool`)].filter((x) => !x.hidden); return { names: b.map((x) => x.textContent.trim()), at: Math.round(b[1].getBoundingClientRect().left) }; }, ED);
const THERE = /Cables are edited in the Components view: Components, on the toolbar$/m;
// a pointer press on a part of the canvas (the Cable tool's click)
const pressPart = (page, id) => page.click(`${ED} .circ-canvas [data-id="${id}"]`);   // (a real mouse click: its mousedown closed the menu, #7795, #7799)
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => [x.textContent.trim(), x.classList.contains('disabled')]); }, [], { what: 'the menu' });
const choose = (page, label) => page.click('body > .menu-popup .mi', { text: label });

async function openBench(page, name) {
  await makeProject(env, { name, template: 'uart-fpga-esp32', files: { 'bench.circ.json': JSON.stringify(BENCH, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  // (the bench of several devices opens on its component view, #7925: waited for, then its parts view)
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-comp-btn`)?.classList.contains('active'), [ED], { what: 'its component view' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`), [ED], { what: 'the cable drawn' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
}

uiTest('#6328 a bench\'s cable: drawn, its Properties, deleted, made again with the Cable tool; Check; Portuguese', E, async (page) => {
  await openBench(page, 'Cables');
  assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} .circ-canvas [data-id=c1]`); return [g.dataset.kind, g.querySelectorAll('.circ-cable-wire').length, g.querySelector('.circ-cable-label').textContent]; }, ED), ['cable', 2, 'c1 · UART · 9600 8N1']);
  // (the parts view: Wire, no Cable, #8552)
  const parts = await tools(page);
  assert.deepEqual(parts.names, ['', 'Wire']);
  // (selected: its Properties)
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-selection h3`)?.textContent === 'Cable c1', [ED], { what: 'its Properties' });
  assert.deepEqual(await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field`)].map((f) => { const i = f.querySelector('input'); return [f.querySelector('span').textContent, i.type === 'checkbox' ? i.checked : i.value]; }), ED),
    [['Carries', 'UART · 9600 8N1'], ['From', 'esp.UART2'], ['To', 'fpga.uart'], ['Level shifter', false]]);
  // (Check: nothing of the two boards, a cable joining them)
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  // (Del refused in the parts view, #8552: the console says where; the Delete button off)
  await page.click(`${ED} .circ-canvas`);
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .asm-danger`).disabled, ED), true);
  await page.key('Delete');
  await page.waitConsole(THERE);
  assert.deepEqual((await model(page)).cables, [{ id: 'c1', a: 'esp.UART2', b: 'fpga.uart' }]);
  // (the Wire tool chosen, then the component view: Cable in Wire's place, no Wire; the tool Select)
  await page.click(`${ED} .circ-toolbar .circ-tool`, { text: 'Wire' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-components [data-id=c1]`), [ED], { what: 'its component view' });
  const comps = await tools(page);
  assert.deepEqual([comps.names, comps.at], [['', 'Cable'], parts.at]);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-toolbar .circ-tool.active`)?.textContent.trim(), ED), '');
  // (no wire drawn there: two clicks on its background)
  const wires = (await model(page)).wires.length;
  await page.click(`${ED} .circ-canvas`, { index: 0 }); await page.click(`${ED} .circ-canvas`, { index: 0 });
  assert.equal((await model(page)).wires.length, wires);
  // (deleted there)
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.key('Delete');
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-canvas [data-id=c1]`), [ED], { what: 'deleted' });
  assert.equal('cables' in await model(page), false);
  // (the Cable tool: the ESP32's interfaces, then the Basys2's of that kind)
  await cableTool(page, ED);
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
    await page.waitFor((ed) => [...document.querySelectorAll(`${ed} .circ-selection .asm-field span`)].map((s) => s.textContent).join() === 'Leva,De,Para,Conversor de nível', [ED], { what: 'its Properties in Portuguese' });
    // (the parts view: Fio, its cable's Del refused in Portuguese, #8552)
    await page.click(`${ED} .circ-comp-btn`);
    await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas .circ-cable[data-id=c1]`), [ED], { what: 'its parts view' });
    assert.deepEqual((await tools(page)).names, ['', 'Fio']);
    await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
    await page.key('Delete');
    await page.waitConsole(/Os cabos editam-se na vista dos componentes: Componentes, na barra de ferramentas$/m);
    assert.equal((await model(page)).cables.length, 1);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  // (its two refusals, #8552: the console's warnings, nothing else)
  assert.deepEqual(await problems(page), ['WARNING: bench.circ.json: Cables are edited in the Components view: Components, on the toolbar',
    'WARNING: bench.circ.json: Os cabos editam-se na vista dos componentes: Componentes, na barra de ferramentas']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6701 an MQTT link drawn with the Cable tool: a Pico W\'s MQTT interface to the broker\'s, kept by the broker\'s part; two boards\' refused; Portuguese', E, async (page) => {
  const NET = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', wires: [],
    parts: [{ id: 'RP1', type: 'pico-w', x: 0, y: 0, label: 'w' }, { id: 'RP2', type: 'pico-w', x: 0, y: 40, label: 'v' }, { id: 'MB1', type: 'mqtt-broker', x: 60, y: 0, label: 'broker' }] };
  await makeProject(env, { name: 'MqttLink', template: 'uart-fpga-esp32', files: { 'bench.circ.json': JSON.stringify(NET, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('MqttLink');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=MB1]`), [ED], { what: 'the bench' });
  // (refused: two boards' MQTT interfaces, the broker's words in the console; in the component view, #8552)
  await cableTool(page, ED);
  await pressPart(page, 'RP1');
  await choose(page, 'mqtt (MQTT)');
  await pressPart(page, 'RP2');
  await choose(page, 'mqtt (MQTT)');
  await page.waitFor(() => /w\.mqtt and v\.mqtt: an MQTT link joins a board's MQTT interface to an MQTT broker's/.test(window.__console()), [], { what: 'refused' });
  // (made: the broker's part keeps it, no cable)
  await cableTool(page, ED);
  await pressPart(page, 'RP1');
  await choose(page, 'mqtt (MQTT)');
  await pressPart(page, 'MB1');
  await choose(page, 'mqtt (MQTT)');
  await page.waitFor(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.id === 'MB1').links?.length === 1, [], { what: 'the link made' });
  const m = await model(page);
  assert.deepEqual([m.parts.find((p) => p.id === 'MB1').links, m.cables ?? []], [[{ id: 'c1', a: 'w.mqtt', b: 'broker.mqtt' }], []]);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await cableTool(page, ED);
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
  await makeProject(env, { name: 'NoBench', start: 'circuit', top: '', files: { 'src/c.circ.json': JSON.stringify({ format: 'silinx-circuit', version: 1, name: 'c', parts: [{ id: 'S1', type: 'logic-switch', x: 0, y: 0 }], wires: [] }) } });
  await page.openProject('NoBench');
  await page.eval(() => window.SilinxApp.openFile('src/c.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=S1]`), [ED], { what: 'the circuit editor' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`)?.hidden, ED), true);
  assert.deepEqual((await tools(page)).names, ['', 'Wire']);   // (#8552: as before)
  assert.deepEqual(await problems(page), []);
});
