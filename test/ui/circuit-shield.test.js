// UI (#6321, core/circuit-shields.js, web/js/circuit-draw-shield.js): the Multi-function Shield on an Arduino Uno in a
// single device project's assembly. The Circuit editor: the Parts panel's Shields list it; drawn over the Uno (its PCB, its
// display's 4 digits, its LEDs D1–D4, its buttons S1–S3); Check says nothing; Try it: a button held while the pointer is
// down (its cap down, its input on), released when it is up; its Part info. The Uno's Try it runs it with it: drawn in
// the System Emulator, a button pressed there. In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// (the shield the System of the single device project, #6477: the Uno's node settings on its part, as the example's; its
// firmware in its build/, #7787)
const CIRC = { format: 'silinx-circuit', version: 1, name: 'bench', lang: 'vhdl', system: 'blinky_arduino',
  parts: [{ id: 'A1', type: 'arduino-uno', x: 0, y: 0, label: 'uno', firmware: 'uno/build/blinky.hex', lang: 'c', interfaces: [{ name: 'Serial', kind: 'uart', baud: 9600, frame: '8N1' }] }, { id: 'SH1', type: 'mfs', x: 0, y: 0 }], wires: [] };
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
async function open(page, name) {
  await makeProject(env, { name, template: 'blinky-arduino', files: { 'bench.circ.json': JSON.stringify(CIRC, null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject(name);
}
// a pointer event on the shield's button i, in the container `at`
const press = (page, at, i, type) => page.eval((a, k, t) => document.querySelector(`${a} [data-id=SH1] [data-input=key][data-lever="${k}"]`).dispatchEvent(new PointerEvent(t, { bubbles: true, button: 0, clientX: 1, clientY: 1 })), at, i, type);

uiTest('#6321 Circuit editor: the Multi-function Shield on the Uno: the Parts panel\'s Shields, drawn, Check, a button held in Try it, its Part info; Portuguese', E, async (page) => {
  await open(page, 'ShieldEd');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=SH1]`), [ED], { what: 'the circuit editor' });
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  assert.deepEqual(await page.eval((ed) => { const b = document.querySelector(`${ed} .circ-lib-part[data-part="mfs"]`); return [b?.dataset.group, b?.textContent]; }, ED), ['Shields', 'Multi-function Shield']);
  // (drawn: its PCB, 4 digits of 7 segments and a point, 4 LEDs, 3 buttons, over the Uno)
  assert.deepEqual(await page.eval((ed) => { const g = document.querySelector(`${ed} .circ-canvas [data-id=SH1]`); return [!!g.querySelector('.circ-sh-pcb'), g.querySelectorAll('.circ-seg').length, g.querySelectorAll('rect.circ-led').length, g.querySelectorAll('[data-input=key]').length]; }, ED), [true, 32, 4, 3]);
  assert.ok(await page.eval((ed) => { const all = [...document.querySelectorAll(`${ed} .circ-canvas [data-kind=part]`)]; return all.indexOf(document.querySelector(`${ed} .circ-canvas [data-id=SH1]`)) > all.indexOf(document.querySelector(`${ed} .circ-canvas [data-id=A1]`)); }, ED), 'over the Uno');
  await page.click(`${ED} .circ-check`);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Process "Check Circuit" completed successfully$/.test(l.textContent)), [], { what: 'Check' });
  // Try it: S2 held while the pointer is down
  await page.click(`${ED} .circ-sim-btn`);
  // (its firmware built first, #7787: the example ships no .hex)
  await page.waitFor((ed) => document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'trying it', timeout: 90000 });
  // (the bench run whole, #7785: its button pressed once the run is ready, compiled and its worker started)
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((x) => /^Try it: bench: uno, bench ready, 2 board\(s\)\.$/.test(x.textContent)), [], { what: 'the bench ready', timeout: 30000 });
  await press(page, ED, 1, 'pointerdown');
  await page.waitFor((ed) => document.querySelector(`${ed} [data-id=SH1] [data-lever="1"] .circ-btn-cap.down`), [ED], { what: 'S2 down' });
  assert.deepEqual(await page.eval(() => window.Silinx.active.circuitEditor.sim().inputs().SH1), [false, true, false]);
  await page.eval(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  await page.eval((ed) => document.querySelector(`${ed} .circ-canvas svg`)?.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })), ED);
  await page.waitFor(() => !window.Silinx.active.circuitEditor.sim().inputs().SH1[1], [], { what: 'S2 up' });
  await page.key('Escape');
  await page.waitFor((ed) => !document.querySelector(ed).classList.contains('circ-simulating'), [ED], { what: 'stopped' });
  // its Part info, in Portuguese; its name in the Parts panel
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'part', id: 'SH1' }));
  await page.waitFor((ed) => /^A shield placed on an Arduino Uno/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'SH1 selected' });
  try {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
    await page.waitFor((ed) => /^Um shield colocado num Arduino Uno/.test(document.querySelector(`${ed} .circ-selection .circ-info .circ-note`)?.textContent), [ED], { what: 'Portuguese' });
    assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="mfs"]`)?.textContent, ED), 'Shield multifunções');
  } finally {
    await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  }
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#6321 Try it: the Uno and its Multi-function Shield in the System Emulator, a button pressed there', E, async (page) => {
  await open(page, 'ShieldEmu');
  await page.leftTab('design');
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Simulate Node'), [], { what: 'its processes' });   // (no Try it row, #8444)
  // (in the System Emulator's view: its row's Try it runs on the bench's drawing since #8372, the view kept until #8372's phase 6)
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'uno' } }, { emu: true }));
  // (the emulator in the Design task, where Try it was run: the Emulate task's before #8051)
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  const EMU = '.doc:not([hidden]) .sys-emu-circuit[data-node="bench"]';
  await page.waitFor((e) => document.querySelector(`${e} [data-id=SH1] .circ-sh-pcb`), [EMU], { what: 'the shield emulated', timeout: 60000 });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sysemu-run')?.textContent.includes('⏸'), [], { what: 'running', timeout: 60000 });
  await press(page, EMU, 0, 'pointerdown');
  await page.waitFor((e) => document.querySelector(`${e} [data-id=SH1] [data-lever="0"] .circ-btn-cap.down`), [EMU], { what: 'S1 down', timeout: 20000 });
  await page.eval(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })));
  await page.waitFor((e) => !document.querySelector(`${e} [data-id=SH1] [data-lever="0"] .circ-btn-cap.down`), [EMU], { what: 'S1 up', timeout: 20000 });
  assert.deepEqual(await problems(page), []);
}, { timeout: 180000 });
