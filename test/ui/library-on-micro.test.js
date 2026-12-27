// UI (#11279): a Library drawing's row under the microcontroller that lists it is as its own drawings' rows: its badges its
// drawing's and its device's language ([FSM] [C], a Pico's [Py]; before: [FSM] [Schematic] and its HDL's), its menu a
// microcontroller's drawing's (before: an FPGA module's, its Set as Top Module refused, Check for a Chip, Verify, Eject…),
// with Move to ▸, Make Local Copy and that device's Remove. The same drawing under the FPGA, a Zynq board, and on the
// Library's row keeps an FPGA module's. In Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { problems } from './console-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
const example = (f, name) => { const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'examples', f), 'utf8')); delete d.generatedFile; return JSON.stringify({ ...d, name }, null, 2); };
const benchFile = (pj) => path.join(env.server.workspace, pj, 'bench.circ.json');
const modulesOf = (pj, id) => JSON.parse(fs.readFileSync(benchFile(pj), 'utf8')).parts.find((p) => p.label === id).modules ?? [];
// the project `name` of the example `template`, `files` in it, each device of `lists` listing its Library modules
async function project(name, template, files, lists) {
  await makeProject(env, { name, template, files });
  const b = JSON.parse(fs.readFileSync(benchFile(name), 'utf8'));
  for (const [id, mods] of Object.entries(lists)) b.parts.find((p) => p.label === id).modules = mods;
  fs.writeFileSync(benchFile(name), JSON.stringify(b, null, 2));
}
const row = (key) => `#hier .row[data-key="${key}"]`;
const LIB = '#hier .row[data-key="library"] + ul .row[data-module="fsm"]';
const badges = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .badge`)].map((b) => b.textContent), sel);
const tips = (page, sel) => page.eval((s) => [...document.querySelectorAll(`${s} .badge`)].map((b) => b.title), sel);
// the items of the menu opened by a right-click on `sel` (a row's name, a badge); left open
async function menu(page, sel) {
  await page.closeMenus();
  await page.eval((s) => document.querySelector(s).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 200 })), sel);
  await page.waitForSelector('body > .menu-popup');
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup > .mi > .lbl')].map((x) => x.textContent.trim()));
}
const ready = (page, key) => page.waitFor((s) => document.querySelector(s), [row(key)], { what: `${key}'s row`, timeout: 30000 });
const MICRO = ['Open', 'Rename…', 'Duplicate…', 'Move to', 'Make Local Copy', 'Remove', 'Convert to ASM chart'];
const GATES = ['Set as Top Module', 'Eject', 'Check Syntax', 'Check for a Chip', 'View RTL Schematic', 'Verify Equivalence…', 'Verify Assertions…'];

uiTest('#11279 a Library drawing under an Arduino Uno: [FSM] [C], a microcontroller\'s drawing\'s menu; under the FPGA and in the Library an FPGA module\'s; Remove; Portuguese', E, async (page) => {
  await project('LibMicro', 'uart-avr', {
    'lib/fsm.fsm.json': example('traffic-fpga/src/traffic.fsm.json', 'fsm'), 'lib/net.pn.json': example('lock-fpga/src/alarm.pn.json', 'net'),
    'uno/fsm2.fsm.json': example('traffic-fpga/src/traffic.fsm.json', 'fsm2'),
  }, { uno: ['fsm', 'net'], fpga: ['fsm'] });
  await page.openProject('LibMicro');
  await page.leftTab('design');
  await ready(page, 'm:uno:fsm'); await ready(page, 'm:fpga:fsm'); await ready(page, 'cpu:uno/fsm2.fsm.json');
  await page.waitFor((s) => document.querySelectorAll(`${s} .badge`).length === 3, [row('m:fpga:fsm')], { what: 'its HDL made in lib/', timeout: 10000 });
  // the badges: the Uno's own drawing's; a Petri net's too
  assert.deepEqual(await badges(page, row('m:uno:fsm')), ['FSM', 'C']);
  assert.deepEqual(await badges(page, row('m:uno:fsm')), await badges(page, row('cpu:uno/fsm2.fsm.json')));
  assert.deepEqual(await tips(page, row('m:uno:fsm')), ['Open', 'The device\'s base language: C']);
  assert.deepEqual(await badges(page, row('m:uno:net')), ['Petri', 'C']);
  assert.deepEqual(await badges(page, row('m:fpga:fsm')), ['FSM', 'Schematic', 'VHDL-2008']);
  assert.deepEqual(await badges(page, LIB), ['FSM', 'Schematic']);
  // the menu, the same on its name and on its badges
  assert.deepEqual(await menu(page, `${row('m:uno:fsm')} .lbl`), MICRO);
  assert.deepEqual(await menu(page, `${row('m:uno:fsm')} .badge:last-of-type`), MICRO);
  for (const sel of [row('m:fpga:fsm'), LIB]) {
    const m = await menu(page, `${sel} .lbl`);
    assert.deepEqual(GATES.filter((x) => !m.includes(x)), [], `${sel}: ${m.join(', ')}`);
  }
  await page.closeMenus();
  // (double-clicked: the Library's one drawing)
  await page.eval((s) => document.querySelector(s).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), row('m:uno:fsm'));
  await page.waitFor(() => window.Silinx.active?.path === 'lib/fsm.fsm.json', [], { what: 'the Library\'s drawing open' });
  try {
    await lang(page, 'pt');
    await page.waitFor((s) => document.querySelector(`${s} .badge:last-of-type`)?.title === 'A linguagem de base do dispositivo: C', [row('m:uno:fsm')], { what: 'the badge\'s tip in Portuguese' });
    assert.deepEqual(await menu(page, `${row('m:uno:fsm')} .lbl`), ['Abrir', 'Mudar o Nome…', 'Duplicar…', 'Mover para', 'Fazer Cópia Local', 'Remover', 'Converter para fluxograma ASM']);
    await page.closeMenus();
  } finally {
    await lang(page, 'en');
  }
  // Remove: the Uno's use alone, nothing asked; the FPGA's and the drawing stay
  await menu(page, `${row('m:uno:fsm')} .lbl`);
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.waitFor((s) => !document.querySelector(s), [row('m:uno:fsm')], { what: 'its row under the Uno gone' });
  assert.deepEqual([modulesOf('LibMicro', 'uno'), modulesOf('LibMicro', 'fpga')], [['net'], ['fsm']]);
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'LibMicro/lib/fsm.fsm.json')));
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

uiTest('#11279 a Library drawing under a Pico: [FSM] [Py], no gates\' commands; under a Zynq board an FPGA module\'s', E, async (page) => {
  const files = { 'lib/fsm.fsm.json': example('traffic-fpga/src/traffic.fsm.json', 'fsm') };
  await project('LibPico', 'blinky-pico', files, { pico: ['fsm'] });
  await page.openProject('LibPico');
  await page.leftTab('design');
  await ready(page, 'm:pico:fsm');
  assert.deepEqual(await badges(page, row('m:pico:fsm')), ['FSM', 'Py']);
  assert.deepEqual(await menu(page, `${row('m:pico:fsm')} .lbl`), MICRO);
  await page.closeMenus();
  await project('LibZynq', 'uart-zynq', files, { zybo: ['fsm'] });
  await page.openProject('LibZynq');
  await ready(page, 'm:zybo:fsm');
  const m = await menu(page, `${row('m:zybo:fsm')} .lbl`);
  assert.deepEqual(GATES.filter((x) => !m.includes(x)), [], m.join(', '));
  await page.closeMenus();
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
