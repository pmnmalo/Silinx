// UI (#7790): the Cable tool on a board with no interface, with the harness's real mouse (as #7795's). A multi-device
// project's bench, a Basys2 (an FPGA: no interface until one is added), an Arduino Uno and a Pico W on it. The Basys2
// clicked with the Cable tool: a menu of the interfaces its board takes (+ UART, + GPIO, + SPI, + I²C), which stays open;
// + UART chosen: its UART added as its Properties add it (its console line), the cable from it, the Uno's Serial chosen:
// the cable drawn. Undo takes the cable off, then the interface. The Uno's Serial first, then the Basys2: its menu the
// cable's kind alone (+ UART). The Pico W's MQTT first, then the Basys2: no MQTT interface its board takes, the console says
// why, no menu. In English, then in Portuguese (the console's lines translated). An interface saved, then taken off by Undo
// (#11102): the Basys2 clicked at once has none, as before it was added. No other warning.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const at = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, ED, fx, fy);
// the menu open now and still a moment later (two frames: the press's events all past), its entries
const menuStays = (page) => page.eval(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok([...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent.trim()))))));
const noMenu = (page) => page.eval(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok(!document.querySelector('body > .menu-popup'))))));
const model = (page) => page.eval(() => { const m = window.Silinx.active.circuitEditor.getModel(); return { cables: m.cables ?? [], ifaces: m.parts.find((p) => p.type === 'fpga-basys2').interfaces ?? null }; });
// a board clicked with the Cable tool, its menu's entry chosen: both with the mouse
async function cableEnd(page, id, menu, entry) {
  await page.click(`${ED} .circ-canvas [data-id="${id}"]`);
  assert.deepEqual(await menuStays(page), menu, `${id}'s menu`);
  await page.click('body > .menu-popup .mi', { text: entry });
}

// the bench: a Basys2, an Uno and a Pico W placed, in the parts view; its parts' ids
async function bench(page, name) {
  await makeProject(env, { name, start: 'multi' });
  await page.setViewport(1440, 900);
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  for (const [fx, type, n] of [[0.05, 'arduino-uno', 'uno'], [0.35, 'pico-w', 'pico'], [0.62, 'fpga-basys2', 'fpga']]) {
    await page.click(`${ED} .circ-lib-part[data-part="${type}"]`);
    await page.click(await at(page, fx, 0.4));
    await page.waitFor((l) => [...document.querySelectorAll('#hier .row .lbl')].some((x) => x.textContent.trim() === l), [n], { what: `${n} in the Design pane` });
  }
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // (its component view, where its cables are edited, #8552)
  if (!(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED))) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 3, [ED], { what: 'its components' });
  return page.eval(() => Object.fromEntries(window.Silinx.active.circuitEditor.getModel().parts.map((p) => [p.label, p.id])));
}

uiTest('#7790 the Cable tool on a board with no interface: a menu of those its board takes, the one chosen added (one Undo), the cable on it; none of the cable\'s kind: the console says why', () => env, async (page) => {
  const id = await bench(page, 'CableIface');
  assert.deepEqual(Object.keys(id).sort(), ['fpga', 'pico', 'uno']);
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, id.fpga, ['+ UART', '+ GPIO', '+ SPI', '+ I²C'], '+ UART');
  await page.waitConsole(/bench\.circ\.json: fpga\.uart1: a UART interface added to fpga, for the cable\n.*bench\.circ\.json: Cable: from fpga\.uart1; now click the other board/);
  assert.deepEqual((await model(page)).ifaces, [{ name: 'uart1', kind: 'uart', baud: 9600, frame: '8N1' }]);
  await cableEnd(page, id.uno, ['Serial (UART)'], 'Serial (UART)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).some((c) => c.a === 'fpga.uart1' && c.b === 'uno.Serial'), [], { what: 'the cable drawn' });
  // (Undo: the cable, then the interface)
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.deepEqual(await model(page), { cables: [], ifaces: [{ name: 'uart1', kind: 'uart', baud: 9600, frame: '8N1' }] });
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.deepEqual(await model(page), { cables: [], ifaces: null });
  // (the Uno's Serial first: the Basys2's menu the cable's kind alone)
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, id.uno, ['Serial (UART)'], 'Serial (UART)');
  await cableEnd(page, id.fpga, ['+ UART'], '+ UART');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).some((c) => c.a === 'uno.Serial' && c.b === 'fpga.uart1'), [], { what: 'the cable drawn' });
  // (the Pico W's MQTT first: the Basys2 takes no MQTT interface; no menu, the console says why)
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, id.pico, ['UART0 (UART)', 'UART1 (UART)', 'mqtt (MQTT)'], 'mqtt (MQTT)');
  await page.eval(() => window.Silinx.active.circuitEditor.undo());   // (the Basys2's UART taken off again: none)
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.deepEqual(await model(page), { cables: [], ifaces: null });
  await page.click(`${ED} .circ-canvas [data-id="${id.fpga}"]`);
  assert.equal(await noMenu(page), true);
  await page.waitConsole(/WARNING: bench\.circ\.json: fpga has no interface to join, and its board takes no MQTT interface a cable could join/);
  assert.deepEqual(await problems(page), ['WARNING: bench.circ.json: fpga has no interface to join, and its board takes no MQTT interface a cable could join']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#7790 in Portuguese: the interface added and the refusal said in the console in Portuguese', () => env, async (page) => {
  await lang(page, 'pt');
  try {
    const id = await bench(page, 'CableIfacePt');
    await page.click(`${ED} .circ-cable-tool`);
    await cableEnd(page, id.fpga, ['+ UART', '+ GPIO', '+ SPI', '+ I²C'], '+ UART');
    await page.waitConsole(/bench\.circ\.json: fpga\.uart1: uma interface UART acrescentada a fpga, para o cabo\n.*bench\.circ\.json: Cabo: de fpga\.uart1; agora clique na outra placa/);
    await cableEnd(page, id.uno, ['Serial (UART)'], 'Serial (UART)');
    await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).length === 1, [], { what: 'the cable drawn' });
    await page.eval(() => window.Silinx.active.circuitEditor.undo());
    await page.eval(() => window.Silinx.active.circuitEditor.undo());
    await page.click(`${ED} .circ-cable-tool`);
    await cableEnd(page, id.pico, ['UART0 (UART)', 'UART1 (UART)', 'mqtt (MQTT)'], 'mqtt (MQTT)');
    await page.click(`${ED} .circ-canvas [data-id="${id.fpga}"]`);
    await page.waitConsole(/WARNING: bench\.circ\.json: fpga não tem nenhuma interface para ligar, e a sua placa não aceita nenhuma interface MQTT que um cabo possa ligar/);
    assert.deepEqual(await problems(page), ['WARNING: bench.circ.json: fpga não tem nenhuma interface para ligar, e a sua placa não aceita nenhuma interface MQTT que um cabo possa ligar']);
  } finally { await lang(page, 'en'); }
}, { timeout: 240000 });

uiTest('#11102 an interface saved, then taken off by Undo: the Cable tool no longer offers it, the bench not saved again yet', () => env, async (page) => {
  const id = await bench(page, 'CableIfaceUndo');
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, id.fpga, ['+ UART', '+ GPIO', '+ SPI', '+ I²C'], '+ UART');
  // (the bench saved and read again: the page's System has the interface)
  await page.waitFor(async () => (await import('/js/design-bench.js')).shownSystem()?.system?.nodes.find((n) => n.id === 'fpga')?.interfaces?.some((f) => f.name === 'uart1'), [], { what: 'the interface saved' });
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, id.pico, ['UART0 (UART)', 'UART1 (UART)', 'mqtt (MQTT)'], 'mqtt (MQTT)');
  await page.eval(() => window.Silinx.active.circuitEditor.undo());
  assert.deepEqual(await model(page), { cables: [], ifaces: null });
  await page.click(`${ED} .circ-canvas [data-id="${id.fpga}"]`);
  assert.equal(await noMenu(page), true);
  await page.waitConsole(/WARNING: bench\.circ\.json: fpga has no interface to join, and its board takes no MQTT interface a cable could join/);
  assert.deepEqual(await problems(page), ['WARNING: bench.circ.json: fpga has no interface to join, and its board takes no MQTT interface a cable could join']);
}, { timeout: 240000 });
