// UI: New Project from an FPGA example on a board that lacks some of what it uses (#10324, core/board-example-bench.js): its
// bench opened first, the board and around it the missing parts on its header pins; the console says which, in Portuguese too;
// no warning. Its board changed (Design Properties, Change…): its bench made again, or kept with its constraints; one Undo.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';
import { resolveBoard } from '../../core/devices.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// a field of the wizard's page by its label: its select's index among the page's
const wizSelect = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg-overlay .wiz-main select')].indexOf([...document.querySelectorAll('.dlg-overlay .wiz-main label')].find((x) => x.textContent === l)?.nextElementSibling), label);
const consoleLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#10324 New Project from blinky on the Tang Nano 20K: its bench the board, its switches and its display wired to it, opened first; the console says it, in Portuguese too; no warning', E, async (page) => {
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');   // (its kind: With an FPGA)
  await page.waitFor(() => document.querySelector('.dlg-overlay .wiz-main h3')?.textContent === 'Create New Project');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'NanoUi');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'tangnano20k', { index: await wizSelect(page, 'Evaluation Development Board:') });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench opened' });
  const m = await page.eval(() => window.Silinx.active.circuitEditor.getModel()), kinds = {};
  for (const p of m.parts) kinds[p.type] = (kinds[p.type] ?? 0) + 1;
  assert.deepEqual(kinds, { 'fpga-tangnano20k': 1, 'logic-switch': 4, 'seg7-ca': 4, 7404: 1 });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('NanoUi: its bench')), [], { what: 'the console\'s line' });
  const lines = await consoleLines(page);
  assert.ok(lines.includes('NanoUi: its bench bench.circ.json: the Sipeed Tang Nano 20K and, wired to its header pins, what the example uses and the board lacks: switches, a 7-segment display.'), lines.join('\n'));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.includes('o que o exemplo usa e a placa não tem: interruptores, um mostrador de 7 segmentos')), [], { what: 'the line in Portuguese' });
});

// the project's board changed, its bench open: made again as New Project makes it there, one Undo for the board and the bench
const onBench = (page) => page.eval(() => { const { parts, wires } = window.Silinx.active.circuitEditor.getModel(); return { parts: parts.map((p) => (p.id === 'F1' ? { ...p, label: 'device' } : p)), wires }; });
const settled = (page) => page.waitFor(() => window.SilinxApp.history.settled() && !window.Silinx.actions, [], { what: 'the command ended' });
const saved = (name) => { const { parts, wires } = JSON.parse(fs.readFileSync(path.join(env.server.workspace, name, 'bench.circ.json'), 'utf8')); return { parts: parts.map((p) => (p.id === 'F1' ? { ...p, label: 'device' } : p)), wires }; };
// (the console's warnings and errors, by their colour: but the XDC's not converted to the new device's CST, said by Design Properties,
// and the start's line of a computer with no programmer installed)
const warnings = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln.warn, #console-log .ln.err')].map((l) => l.textContent).filter((l) => !/was not converted\.$|^Programmers found: none /.test(l)));
async function openBench(page, name) {
  await makeProject(env, { name, template: 'blinky-fpga', board: 'arty-s7', device: resolveBoard('arty-s7').device });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench opened' });
  await settled(page);
}
async function checked(page, name, undo) {
  await settled(page);
  await makeProject(env, { name: `${name}New`, template: 'blinky-fpga', board: 'tangnano20k', device: resolveBoard('tangnano20k').device });
  assert.deepEqual(saved(name), saved(`${name}New`));
  await page.waitFor(() => window.Silinx.active?.circuitEditor?.getModel().parts.some((p) => p.type === 'fpga-tangnano20k'), [], { what: 'the open bench\'s new board' });
  assert.deepEqual(await onBench(page), saved(name));
  const said = await consoleLines(page);
  assert.ok(said.includes('its bench bench.circ.json: the Sipeed Tang Nano 20K and, wired to its header pins, what the example uses and the board lacks: switches, a 7-segment display.'), said.join('\n'));
  assert.deepEqual(await warnings(page), []);
  await page.menu('Edit', undo);
  await page.waitFor(() => window.Silinx.project.board === 'arty-s7', [], { what: 'the board of before' });
  await settled(page);
}

uiTest('#10324 Design Properties: an example\'s bench made again with its new board\'s constraints; one Undo takes both back; the constraints kept, the bench kept and said', E, async (page) => {
  await openBench(page, 'DpUi');
  const was = saved('DpUi');
  const set = async (answer) => {
    await page.menu('Project', 'Design Properties…');
    await page.waitDialog('Design Properties');
    await page.fill('.dlg-overlay select', 'tangnano20k', { index: 0 });
    await page.dialogButton('OK');
    await page.waitDialog('Update Constraints');
    await page.dialogButton(answer);
    await page.waitNoDialog();
  };
  await set('Yes');
  await checked(page, 'DpUi', 'Undo Design Properties');
  assert.deepEqual(saved('DpUi'), was);
  await set('No');
  await settled(page);
  assert.deepEqual(saved('DpUi').parts.slice(1), was.parts.slice(1));
  // (of the 15 ends on the Arty S7's Pmods, the 8 on their pins 1–6's row, where the Tang Nano 20K has none, #10440)
  assert.deepEqual((await warnings(page)).filter((l) => /bench/.test(l)), ['its bench bench.circ.json: its Digilent Arty S7 the Sipeed Tang Nano 20K now, where it was; 8 wire end(s) no longer on one of its pins']);
});

uiTest('#10324 Change…: an example\'s bench made again for its new board, the dialog saying no wire lost; one Undo takes both back', E, async (page) => {
  await openBench(page, 'ChUi');
  const was = saved('ChUi'), sel = '.doc:not([hidden]) .circuit-editor [data-kind=part][data-id=F1]';
  await page.waitForSelector(sel);
  const at = await page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
  await page.click(at, { button: 'right' });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Change…' });
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .form-grid select').length === 6, [], { what: 'the Change dialog' });
  await page.eval(() => { const s = document.querySelector('.dlg-overlay .form-grid select'); s.value = 'tangnano20k'; s.dispatchEvent(new Event('change')); });
  assert.doesNotMatch(await page.eval(() => document.querySelector('.dlg-overlay .chg-lines').textContent), /wire\(s\)/);
  await page.click('.dlg-overlay button', { text: 'Change' });
  await page.waitFor(() => window.Silinx.project.board === 'tangnano20k', [], { what: 'the new board' });
  await checked(page, 'ChUi', 'Undo Change Device arty_s7');
  assert.deepEqual(saved('ChUi'), was);
});

// (its four digits are lit one at a time, 1 ms each: every one drawn lit in every frame, #10483)
uiTest('#10483 blinky tried on the Tang Nano 20K\'s bench: its display\'s four digits shown at once, steady; no warning', E, async (page) => {
  await makeProject(env, { name: 'SteadyUi', template: 'blinky-fpga', board: 'tangnano20k', device: resolveBoard('tangnano20k').device });
  await page.openProject('SteadyUi');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench opened' });
  await settled(page);
  await tryBenchItself(page);
  await page.waitFor(() => (window.Silinx.active.circuitEditor.sim()?.time ?? 0) > 60e6, [], { what: '60 ms of the run', timeout: 90000 });
  // (each frame drawn in 2 s: the segments a to g lit of each display, as drawn)
  const seen = await page.eval(async () => {
    const ed = window.Silinx.active.circuitEditor, ids = ed.getModel().parts.filter((p) => p.type === 'seg7-ca').map((p) => p.id), out = [];
    for (const t0 = performance.now(); performance.now() - t0 < 2000;) {
      await new Promise((r) => { requestAnimationFrame(r); });
      out.push(ids.map((id) => document.querySelectorAll(`.circuit-editor [data-kind="part"][data-id="${id}"] .circ-seg.lit`).length));
    }
    return { out, time: ed.sim().time };
  });
  assert.ok(seen.time > 60e6 && seen.out.length > 5, `${seen.out.length} frames`);
  assert.deepEqual(seen.out.filter((n) => n.length !== 4 || n.some((k) => k < 2)), [], 'a digit dark in a frame');
  assert.deepEqual(await warnings(page), []);
});
