// UI (#7984): the browser edition builds and programs an FPGA device of the bench, never a real board: the project of
// #7984 (a Basys2 alone on the bench of a project that says it is a System: its silinx.json's profile 'system', its top,
// constraints and board none, its settings on its bench's part) and a simulated Basys2 behind a fake WebUSB
// (test/fixtures/adept-sim.js). Program All: its bitstream built first in the page (build/nodes/basys2/), a dialog whose
// Program programs it over the board's USB, the run's exact lines and its summary; again, up to date: no build; Skip:
// not programmed; its Try it on its Post-Synthesis model, made in the page, once (#9827); a browser with no WebUSB: refused at once, nothing built. Before, every FPGA device of the bench was
// refused ("programmed by the local server for now"). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';
import { buildSite } from './site-lib.js';
import { onBench, stopBench } from './try-device.js';
import { runRowItem } from './row-menu.js';
import { NO_WEBUSB } from '../../core/webusb-support.js';

let env, site;
before(async () => {
  env = await setupUi({ server: false });
  if (env.skip) return;
  site = await buildSite(env.tmp, { route: async (req, res) => {
    if (!req.url.startsWith('/__test/adept-sim.js')) return false;
    res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(await fs.readFile(path.join(ROOT, 'test/fixtures/adept-sim.js')));
    return true;
  } });
});
after(async () => { site?.close?.(); await env?.teardown?.(); });
const E = () => (site?.skip ? { skip: site.skip } : env);

const lines = async (page) => (await page.consoleText()).split('\n').map((l) => l.trimEnd());
// the run's own lines: Silinx's, not the toolchain's nor the board driver's
const OWN = /^(Building basys2's|basys2: (its module|done|programming|programmed)|(ERROR|WARNING): basys2: |Program summary|  basys2: |Program: |Process )/;
const ownSince = (all, from) => all.slice(from).filter((l) => OWN.test(l));
// (its bitstream built first: minutes on a slow machine; the run's lines said when it does not come)
const dialogTitled = (page, title) => page.waitFor((t) => document.querySelector('.dlg .dlg-title span')?.textContent === t, [title], { what: title, timeout: 300000 })
  .catch(async (e) => { throw new Error(`${e.message}:\n${(await lines(page)).slice(-15).join('\n')}`); });
const press = (page, label) => page.eval((l) => [...document.querySelectorAll('.dlg .dlg-buttons button')].find((b) => b.textContent === l).click(), label);
// a simulated Basys2 (its Adept USB, its JTAG chain) granted to the page
const plugIn = (page) => page.eval(async (url) => {
  const { SimAdeptBoard, simUsb } = await import(url);
  window.__board = Object.assign(new SimAdeptBoard({ fpga: 'xc3s250e', prom: 'xcf02s' }), { granted: true });
  Object.defineProperty(navigator, 'usb', { value: simUsb(window.__board), configurable: true });
}, `${site.url}__test/adept-sim.js`);
const programAll = async (page) => {
  await page.setView('impl');
  await page.treeRow('#hier', 'Lone', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Program All'), [], { what: 'Program All' });
  await page.treeRow('#procs', 'Program All', { exact: true, dbl: true });
};
const ended = (page, n) => page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Process( "Program All" completed successfully|( failed)?)/.test(l.textContent)).length >= k, [n], { what: `run ${n} ended`, timeout: 240000 });

uiTest('#7984 the browser edition: Program All of a Basys2 alone on the bench builds it in the page and programs it over WebUSB; up to date; Skip; no WebUSB; Portuguese', E, async (page) => {
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && window.Silinx.devices, [], { what: 'site boot', timeout: 60000 });
  await page.waitConsole(/Browser edition: projects are stored/);
  // the project of #7984: blinky on a Basys2 (its settings on its bench's part)
  await page.menu('File', 'New Project…');
  await page.waitDialog('New Project Wizard');
  await page.dialogButton('Next >');
  await page.fill('.dlg-overlay .wiz-main input[type=text]', 'Lone');
  await page.fill('.dlg-overlay .wiz-main select', 'blinky-fpga', { index: 0 });
  await page.fill('.dlg-overlay .wiz-main select', 'basys2', { index: 1 });
  await page.dialogButton('Next >');
  await page.dialogButton('Finish');
  await page.waitNoDialog();
  await page.waitFor(() => window.Silinx.project?.name === 'Lone');
  // (a Terminal beside it on the bench: its devices each in its folder, no type of project said, format 6, #7925)
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: [...m.parts, { id: 'T1', type: 'terminal', x: 80, y: 0, label: 'term' }] }, { mine: true });
    window.SilinxApp.setDirty(d, true);
    await window.SilinxApp.saveAll();
  });
  // (its bench its top row, its Basys2 a device row)
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json' && [...document.querySelectorAll('#hier .lbl')].some((l) => l.textContent === 'basys2'), [], { what: 'the bench, its device basys2' });
  await plugIn(page);
  // Program All: built first, then the dialog's Program
  let from = (await lines(page)).length;
  await programAll(page);
  await dialogTitled(page, 'Program the FPGA');
  assert.equal(await page.eval(() => document.querySelector('.dlg p').textContent), 'basys2: program its build/nodes/basys2/build/top.bit on the Digilent Basys2 over its USB?');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['Program', 'Skip']);
  await press(page, 'Program');
  await ended(page, 1);
  let all = await lines(page);
  assert.deepEqual(ownSince(all, from), [
    'Building basys2\'s bitstream first (no build/nodes/basys2/build/top.bit yet)',
    'basys2: its module top on basys2 (250), its constraints basys2/constraints/top.ucf, built in build/nodes/basys2/.',
    'basys2: done.',
    'basys2: programming build/nodes/basys2/build/top.bit.',
    'basys2: programmed.',
    'Program summary (each board in turn):',
    '  basys2: programmed, build/nodes/basys2/build/top.bit by the board\'s USB (WebUSB)',
    'Program: 1 device(s) programmed (basys2), 0 failed, 0 not programmed.',
    'Process "Program All" completed successfully']);
  assert.deepEqual(all.slice(from).filter((l) => /^(WARNING|ERROR)/.test(l)), [], 'no warning');
  assert.ok(all.slice(from).some((l) => /^DONE: the FPGA is configured in \d+\.\d s$/.test(l)), all.slice(from).join('\n'));
  assert.ok(await page.eval(() => window.__board.done), 'the FPGA took it');
  // again: up to date, programmed as it is
  await plugIn(page);
  from = (await lines(page)).length;
  await programAll(page);
  await dialogTitled(page, 'Program the FPGA');
  await press(page, 'Program');
  await ended(page, 2);
  all = await lines(page);
  assert.deepEqual(ownSince(all, from).slice(0, 3), ['basys2: programming build/nodes/basys2/build/top.bit.', 'basys2: programmed.', 'Program summary (each board in turn):']);
  assert.ok(await page.eval(() => window.__board.done));
  // Skip: not programmed
  from = (await lines(page)).length;
  await programAll(page);
  await dialogTitled(page, 'Program the FPGA');
  await press(page, 'Skip');
  await ended(page, 3);
  assert.deepEqual(ownSince(await lines(page), from), ['ERROR: basys2: not programmed: skipped', 'Program summary (each board in turn):', '  basys2: not programmed: skipped',
    'Program: 0 device(s) programmed, 1 failed (basys2), 0 not programmed.', 'Process failed: the device(s) basys2 not programmed']);
  // its Try it on its Post-Synthesis model (#9827): made in the page and found there (its reports this session's, no file), run;
  // again: up to date, not made again
  from = (await lines(page)).length;
  await page.leftTab('design');
  await page.treeRow('#hier', 'Lone', { exact: true });
  await page.treeRow('#procs', 'Try it Properties…', { exact: true, dbl: true });
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-model'), [], { what: 'its model\'s choice' });
  await page.eval(() => { document.querySelector('.dlg .sys-emu-model').value = 'postsynth'; });
  await press(page, 'OK');
  await page.waitNoDialog();
  for (const what of ['its model made, then run', 'its model run again']) {
    await stopBench(page);
    await runRowItem(page, '#hier', 'basys2', 'Try it');
    await onBench(page, { what, timeout: 300000 }).catch(async (e) => { throw new Error(`${e.message}:\n${(await lines(page)).slice(-15).join('\n')}`); });
    all = (await lines(page)).slice(from);
    assert.deepEqual(all.filter((l) => / model (is|could)|made no/.test(l)), ['Try it: basys2: basys2\'s post-synthesis model is not made yet: its flow makes it first.'], what);
    assert.deepEqual(all.filter((l) => /^(WARNING|ERROR)/.test(l)), [], what);
  }
  await stopBench(page);
  // a browser with no WebUSB: refused at once, nothing built, no dialog
  await page.eval(() => Object.defineProperty(navigator, 'usb', { value: undefined, configurable: true }));
  from = (await lines(page)).length;
  await programAll(page);
  await ended(page, 4);
  assert.deepEqual(ownSince(await lines(page), from), [`ERROR: basys2: not programmed: ${NO_WEBUSB}`, 'Program summary (each board in turn):', `  basys2: not programmed: ${NO_WEBUSB}`,
    'Program: 0 device(s) programmed, 0 failed, 1 not programmed (basys2).', 'Process failed: the device(s) basys2 not programmed']);
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
  // Portuguese: the dialog (its build kept for the page's session: built again after the reload)
  await page.eval(() => localStorage.setItem('silinx.lang', 'pt'));
  await page.goto(site.url);
  await page.waitFor(() => window.SilinxApp && document.documentElement.lang === 'pt', [], { what: 'Portuguese', timeout: 60000 });
  if (await page.eval(() => window.Silinx.project?.name !== 'Lone')) await page.eval(() => window.SilinxApp.openProject('Lone'));
  await page.waitFor(() => window.Silinx.project?.name === 'Lone' && [...document.querySelectorAll('#hier .lbl')].some((l) => l.textContent === 'basys2'), [], { what: 'Lone' });
  await plugIn(page);
  await page.setView('impl');
  await page.treeRow('#hier', 'Lone', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => l.textContent.trim() === 'Programar Tudo'), [], { what: 'Programar Tudo' });
  await page.treeRow('#procs', 'Programar Tudo', { exact: true, dbl: true });
  await dialogTitled(page, 'Programar a FPGA');
  assert.equal(await page.eval(() => document.querySelector('.dlg p').textContent), 'basys2: programar o seu build/nodes/basys2/build/top.bit na Digilent Basys2 através da sua USB?');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg .dlg-buttons button')].map((b) => b.textContent)), ['Programar', 'Saltar']);
  await press(page, 'Saltar');
  await page.waitConsole(/^O processo falhou: o\(s\) dispositivo\(s\) basys2 não programado\(s\)$/m);
  await page.eval(() => localStorage.removeItem('silinx.lang'));
}, { url: () => 'about:blank', timeout: 600000 });
