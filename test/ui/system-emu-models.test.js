// UI (#5612, #8051, #8444): a System's FPGA node tried on its models. Its Processes (the Design pane's, the node's row
// selected) have no Try it nor its models (#8444: its Try it its row's menu's, its models Try it Properties'; under its Try
// it in its Processes before, the Emulate task's tree's before #8051); its Post-Synthesis Model makes the model first (its
// node's flow, its run's lines) and runs the node alone on it, on the bench's drawing (#8372): its box in Try it's panel
// names the model, a byte typed in its serial terminal comes back and its LEDs show it as the RTL's. Try it Properties… chooses each FPGA node's model (silinx.json), the bench's
// Try it runs it. A model out of date (a source changed) made again, once (#9827). Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench, untilBenchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const BAR = '.doc:not([hidden]) .try-panel', BOX = `${BAR} .sysemu-fpga[data-node=fpga]`;
const MODELS = ['Behavioral Model (RTL)', 'Post-Synthesis Model', 'Post-Translate Model', 'Post-Map Model', 'Post-Place & Route Model'];
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// the Processes of the Design pane's row `row` (the FPGA node's, the project's: the bench's), its labels
async function procsOf(page, row, label) {
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  await page.treeRow('#hier', row, { exact: true });
  await page.waitFor((l) => [...document.querySelectorAll('#procs .row .lbl')].some((x) => x.textContent === l), [label], { what: label });
  return page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((x) => x.textContent));
}
// a process of the row `row` run (double-clicked)
async function run(page, row, label) {
  await procsOf(page, row, label);
  await page.eval((l) => [...document.querySelectorAll('#procs .row')].find((x) => x.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
}

uiTest('#5612 #8444 an FPGA node emulated on its models: no Try it nor model rows in its Processes; Post-Synthesis made first and run (its tab, its status line, a byte echoed); the Try it Properties\' model; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysModels', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.openProject('SysModels');
  // no Try it nor its models in its Processes (#8444: under its Try it before; Emulate Node's before #8051)
  await page.waitFor(() => document.querySelectorAll('#hier .row-tags').length >= 3, [], { what: 'the nodes' });
  const procs = await procsOf(page, 'fpga', 'Program Node');
  for (const p of ['Try it', ...MODELS]) assert.ok(!procs.includes(p), `no ${p} row: ${procs}`);
  // its Post-Synthesis Model: made first by its node's flow, then the node alone on it
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'fpga' }, model: 'postsynth' }));
  await page.waitConsole(/^Process "Generate Post-Synthesis Simulation Model \(fpga\)" completed successfully$/m, { timeout: 180000 });
  assert.ok((await lines(page)).includes('Try it: fpga: fpga\'s post-synthesis model is not made yet: its flow makes it first.'));
  await onBench(page, { what: 'the node on its model' });
  await page.waitFor((b, t) => /Model: Post-Synthesis/.test(document.querySelector(b)?.textContent ?? '') && document.querySelector(`${t} .sys-term-in`), [BOX, BAR], { what: 'its model named in its box, its serial terminal' });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready (#5619)', timeout: 60000 });
  await page.click(`${BAR} .sys-term-in`);
  await page.type('A');
  await page.key('Enter');
  await untilBenchLeds(page, 'fpga', (l) => l.join() === '0,1,0,1,0,0,0,0', { what: 'LF on its LEDs', timeout: 120000 });
  await page.waitFor((b) => document.querySelector(`${b} .sys-term-out`)?.textContent === 'A\n', [BAR], { what: 'the echo', timeout: 60000 });
  await page.click(`${BAR} .sysemu-run`);
  // again: up to date, not made again; a source of its folder changed: out of date, made again, once (#9827)
  const FIRST = 'Try it: fpga: fpga\'s post-synthesis model is not made yet: its flow makes it first.', AGAIN = 'Try it: fpga: fpga\'s post-synthesis model is out of date: its flow makes it again.';
  const made = async () => { const l = await lines(page); return [FIRST, AGAIN].map((x) => l.filter((y) => y === x).length); };
  const again = async (what) => {
    await stopBench(page);
    await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'fpga' }, model: 'postsynth' }));
    await onBench(page, { what, timeout: 240000 });
  };
  await again('its model as it is');
  assert.deepEqual(await made(), [1, 0]);
  await stopBench(page);
  fs.appendFileSync(path.join(env.server.workspace, 'SysModels', 'fpga', 'uart.vhd'), '-- changed\n');
  await again('its model made again');
  assert.deepEqual(await made(), [1, 1]);
  await again('its model made again once');
  assert.deepEqual(await made(), [1, 1]);
  await stopBench(page);
  // the Try it Properties: its Post-Map model
  await run(page, 'SysModels', 'Try it Properties…');   // (the bench's Processes')
  await page.waitFor(() => document.querySelector('.dlg .sys-emu-model'), [], { what: 'its model\'s choice' });
  assert.deepEqual(await page.eval(() => [...document.querySelector('.dlg .sys-emu-model').options].map((o) => o.textContent)), ['Behavioral (RTL)', 'Post-Synthesis', 'Post-Translate', 'Post-Map', 'Post-Place & Route']);
  // (its device's name beside its list, apart, #8118)
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg .sys-emu-model-row span').textContent, Math.round((() => { const r = document.querySelector('.dlg .sys-emu-model-row'), s = r.querySelector('span').getBoundingClientRect(); return r.querySelector('select').getBoundingClientRect().left - s.right; })())]), ['fpga', 8]);
  await page.eval(() => { document.querySelector('.dlg .sys-emu-model').value = 'postmap'; [...document.querySelectorAll('.dlg .btn')].find((b) => b.textContent === 'OK').click(); });
  await page.waitConsole(/^Try it Properties: Try it runs every device; fpga on its Post-Map model$/m);
  const json = () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'SysModels', 'silinx.json'), 'utf8'));
  for (let k = 0; k < 50 && !json().system; k++) await new Promise((r) => setTimeout(r, 100));
  assert.deepEqual(json().system, { emulate: { models: { fpga: 'postmap' } } });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  const pt = await procsOf(page, 'fpga', 'Ver Esquemático RTL');
  assert.ok(!pt.includes('Experimentar') && !pt.includes('Modelo Pós-Síntese'), String(pt));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l) && !/^WARNING: Try it: fpga: link serial:/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 480000 });
