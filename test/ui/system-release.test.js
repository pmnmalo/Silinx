// UI (#5202): Systems off in a release (core/build-channel.js), the local server's channel 'release'
// (SILINX_CHANNEL): New Project's System card disabled, the reason said under it (in Portuguese too), the FPGA kind's
// Start from with no System example; a multi-device project made in a development build: no System row in the Design
// pane, its bench simulated (Simulate Bench) or checked (Check Bench) says why in the console, its Try it its circuit's
// own parts alone, its boards on their device's Try it (said)
// (no simulation, no emulator); the Circuit editor's Parts panel without its Boards in a device's circuit (#5215), a Circuit
// project's bench offering its first board or chip, not a second (#7726); About without the Systems
// (#6329). (In the development build:
// test/ui/system-new-project.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { oldSystemProject } from './old-system.js';
import { EXAMPLE_ORDER, CIRCUIT_ORDER, SIM_ORDER } from '../../core/examples.js';
import { newCircuit } from '../../core/circuit.js';

let env;
before(async () => { process.env.SILINX_CHANNEL = 'release'; env = await setupUi(); delete process.env.SILINX_CHANNEL; });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const OFF = 'A bench of several devices is not in this release yet: it is in the development build (the site\'s dev/) until it is stable.';
const OFF_PT = 'Uma bancada de vários dispositivos ainda não está nesta versão: está na versão de desenvolvimento (a dev/ do site) até estar estável.';
const card = (page) => page.eval(() => { const c = document.querySelector('.dlg-overlay .kind-card[data-start=multi]'); return { off: c.classList.contains('off'), disabled: c.querySelector('input').disabled, why: c.querySelector('.kind-not-yet')?.textContent }; });

uiTest('#5202 a release: New Project\'s System card disabled with its reason, no System example; Portuguese', E, async (page) => {
  assert.equal(await page.eval(() => globalThis.SILINX_CHANNEL), 'release');
  await page.menu('File', 'New Project…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'New Project\'s kind' });
  assert.deepEqual(await card(page), { off: true, disabled: true, why: OFF });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .kind-card')].map(c => [c.dataset.start, c.querySelector('input').disabled])), [['circuit', false], ['single', false], ['multi', true]]);   // (the three starts, #7892: the cards' data-start alone)
  await page.dialogButton('Next >');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .wiz-main select'), [], { what: 'Start from' });
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg-overlay .wiz-main select').options].map(o => o.value)), ['empty', ...EXAMPLE_ORDER, ...CIRCUIT_ORDER, ...SIM_ORDER]);   // (the Circuit versions, hidden for a single device project, #5779; the simulation-only ones, #9116)
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.menu('Ficheiro', 'Novo Projeto…');
  await page.waitFor(() => !!document.querySelector('.dlg-overlay .kind-cards'), [], { what: 'Novo Projeto' });
  assert.deepEqual(await card(page), { off: true, disabled: true, why: OFF_PT });
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

// (#5215's circuit was a device's, which offers no board, #6809; an FPGA takes no circuit since #8042: a circuit of the
// bench's offers them, in a release too, #7716, #7726)
uiTest('#5215 #7716 a release: a bench circuit\'s Parts panel has the Boards', E, async (page) => {
  await makeProject(env, { name: 'CircRel', start: 'circuit', top: '', files: { 'src/c.circ.json': JSON.stringify(newCircuit('c'), null, 2) } });
  await page.openProject('CircRel');
  await page.eval(() => window.SilinxApp.openFile('src/c.circ.json'));
  const ed = '.doc:not([hidden]) .circuit-editor';
  await page.waitFor((e) => document.querySelector(`${e} .circ-lib-part[data-part="supply"]`), [ed], { what: 'the Parts panel' });
  assert.deepEqual(await page.eval((e) => [document.querySelectorAll(`${e} .circ-lib-part[data-group="Boards"]`).length, [...document.querySelectorAll(`${e} .circ-lib-title > span:first-child`)].map((t) => t.textContent).includes('Boards')], ed), [69, true]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#7726 a release: a Circuit project\'s bench offers its first board or chip, not a second device', E, async (page) => {
  const ed = '.doc:not([hidden]) .circuit-editor';
  const groups = () => page.eval((e) => ['fpga-basys2', 'chip:xc3s250e-cp132'].map((t) => !!document.querySelector(`${e} .circ-lib-part[data-part="${t}"]`)), ed);
  const open = async (name) => {
    await page.openProject(name);
    await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
    await page.waitFor((e) => document.querySelector(`${e} .circ-lib-part[data-part="supply"]`), [ed], { what: 'the Parts panel' });
    // (the groups unfolded, as a search shows them)
    await page.eval((e) => { for (const t of document.querySelectorAll(`${e} .circ-lib-title:not(.open)`)) t.click(); }, ed);
  };
  await makeProject(env, { name: 'CircFirst', template: 'breadboard-circuit' });
  await open('CircFirst');
  assert.deepEqual(await groups(), [true, true]);
  // (a bench holding a board already: no other board nor chip)
  const bench = { ...newCircuit('bench'), parts: [{ id: 'X1', type: 'fpga-basys2', x: 0, y: 0, label: 'basys2' }] };
  await makeProject(env, { name: 'CircSecond', template: 'breadboard-circuit', files: { 'bench.circ.json': JSON.stringify(bench, null, 2) } });
  await open('CircSecond');
  assert.deepEqual(await groups(), [false, false]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#5202 a release: a multi-device project\'s System not shown, its bench simulated, emulated or checked refused in the console', E, async (page) => {
  const sys = JSON.stringify({ format: 'silinx-system', version: 2, name: 'cd', nodes: [], links: [] }, null, 2);
  await makeProject(env, { name: 'CdRel', template: 'uart-fpga', files: { 'cd.sys.json': sys } });
  oldSystemProject(env, 'CdRel');   // (a multi-device project of before format 6, its System migrated onto its bench, #7925)
  await page.openProject('CdRel');
  await page.leftTab('design');
  await page.waitFor(() => document.querySelectorAll('#hier .row').length > 0, [], { what: 'the Design pane' });
  assert.equal(await page.eval(() => [...document.querySelectorAll('#hier .row .badge')].some((b) => b.textContent === 'System')), false);
  // (Simulate Bench)
  await page.eval(async () => { await (await import('/js/bench-sim-open.js')).openSystemSimulation('bench.circ.json'); });
  await page.waitConsole(/^ERROR: cannot simulate bench\.circ\.json: A bench of several devices is not in this release yet/m);
  assert.equal(await page.eval(() => !!document.querySelector('.sys-sim-doc') || (window.Silinx.active?.id || '').startsWith('syssim:')), false);
  // (Check Bench)
  await page.eval(async () => { await (await import('/js/bench-open.js')).checkBench('bench.circ.json'); });
  await page.waitConsole(/^ERROR: cannot check bench\.circ\.json: A bench of several devices is not in this release yet/m);
  // (a bench of several devices' Try it too, #5212: on the bench's drawing since #8372; its System of before an FPGA and
  // an Uno, migrated onto its bench, a release making none)
  const two = JSON.stringify({ format: 'silinx-system', version: 2, name: 'two', nodes: [
    { id: 'fpga', kind: 'fpga', board: 'basys2', interfaces: [], x: 0, y: 0 },
    { id: 'uno', kind: 'mcu', board: 'arduino-uno', interfaces: [], x: 300, y: 0 }], links: [] }, null, 2);
  await makeProject(env, { name: 'TwoRel', template: 'uart-fpga', files: { 'two.sys.json': two } });
  oldSystemProject(env, 'TwoRel');
  await page.openProject('TwoRel');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench open' });
  const from = await page.eval(() => document.querySelectorAll('#console-log .ln').length);
  if (await page.eval(() => !!document.querySelector('.doc:not([hidden]) .circ-comp-btn.active'))) await page.click('.doc:not([hidden]) .circ-comp-btn');
  await page.click('.doc:not([hidden]) .circ-sim-btn');
  // (its circuit's own parts tried, its boards not run: said, #7550; no bench run of several devices)
  const NOTE = 'bench.circ.json: Try it runs the circuit\'s own parts; its boards (fpga, uno) run on their device\'s Try it';
  await page.waitFor((n, t) => [...document.querySelectorAll('#console-log .ln')].slice(n).some((l) => l.textContent === t), [from, NOTE], { what: 'its boards not run, said', timeout: 60000 });
  await new Promise((r) => setTimeout(r, 2000));
  assert.deepEqual(await page.eval((n) => [...document.querySelectorAll('#console-log .ln')].slice(n).map((l) => l.textContent), from), [NOTE]);
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .try-panel .sysemu-run')), null, 'no bench run');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});

uiTest('#6329 a release: About says what Silinx is without the Systems; Portuguese', E, async (page) => {
  const about = async (menu, item, title) => {
    await page.menu(menu, item);
    await page.waitDialog(title);
    const text = await page.eval(() => document.querySelector('.dlg-overlay').innerText);
    await page.key('Enter');
    await page.waitNoDialog();
    return text;
  };
  const en = await about('Help', 'About Silinx', 'About');
  assert.ok(en.includes("processor boards: Arduino, Raspberry Pi Pico, ESP32, PIC24 and the Zynq's Cortex-A9; the board programmed from the browser over USB too."), en);
  assert.doesNotMatch(en, /systems of several boards/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await about('Ajuda', 'Acerca do Silinx', 'Acerca');
    assert.ok(pt.includes('placas de processador: Arduino, Raspberry Pi Pico, ESP32, PIC24 e o Cortex-A9 do Zynq; a placa programada também a partir do browser por USB.'), pt);
    assert.doesNotMatch(pt, /sistemas de várias placas/);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
