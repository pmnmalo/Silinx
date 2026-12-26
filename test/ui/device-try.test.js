// UI (#7785: Try it runs whatever it is started on; a device's, the device on its board, as Emulate did): a single FPGA
// project's device row's Try it runs its top on its board on the bench's drawing (#8372: Try it runs on the circuit); a
// bench's devices (uart-avr: an Uno and an FPGA): the Uno's row's Try it, in its menu, runs the Uno (and its bench) on
// the bench's drawing, the FPGA's the same; no Try it row in their Processes nor the bench's, nor the FPGA's models
// (#8444: the Processes' before, the FPGA's models under it); what ran said in the console. In Portuguese: the menu's
// item, the Processes' rows, the console's line and its warnings. The warnings: each device's serial link's other end not run (a terminal instead);
// no errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((e) => e.textContent));
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
// the item `item` of the menu of the row labelled `label` in the Design pane, run
async function runItem(page, label, item) {
  await page.rightClick('#hier .row .lbl', { text: label });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}

uiTest('#7785 a single FPGA project\'s device: its Try it on the board; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryFpga', template: 'gates-fpga' });
  await page.openProject('TryFpga');
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  const top = await page.eval(() => window.Silinx.project.top);
  await runItem(page, dev, 'Try it');
  await onBench(page, { what: 'its board on the bench' });
  await page.waitConsole(new RegExp(`^Try it: ${top} on its board$`, 'm'));
  await stopBench(page);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.leftTab('design');   // (the Design pane's page again, its board in front)
    await runItem(page, dev, 'Experimentar');
    await onBench(page, { what: 'its board on the bench again' });
    await page.waitConsole(new RegExp(`^Experimentar: ${top} na sua placa$`, 'm'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await bad(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#7785 #8444 a bench\'s devices: a microcontroller\'s and an FPGA\'s Try it on their boards from their rows\' menus, no Try it nor model row in their Processes nor the bench\'s; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryBench', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('TryBench');
  // the bench's row: its Processes no Try it (#8444: its menu's and the toolbar's)
  await page.treeRow('#hier', 'TryBench', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Check Bench'), [], { what: 'the bench\'s processes' });
  assert.ok(!(await procs(page)).includes('Try it'), 'no Try it row of the bench');
  // the Uno's row: its Try it first in its menu after Open; its Processes no Try it (#8444: before Simulate Device before)
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Simulate Device'), [], { what: 'its processes' });
  assert.ok(!(await procs(page)).includes('Try it'), 'no Try it row of the Uno');
  await runItem(page, 'uno', 'Try it');
  await onBench(page, { what: 'the Uno on the bench' });
  await page.waitConsole(/^Try it: uno on its board$/m);
  await stopBench(page);

  // the FPGA's: no Try it nor its models in its Processes (#8444: under its Try it before; its model Try it Properties'),
  // its Try it its menu's, its RTL run
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Program Device'), [], { what: 'its processes' });
  const f = await procs(page);
  for (const x of ['Try it', 'Behavioral Model (RTL)', 'Post-Synthesis Model']) assert.ok(!f.includes(x), `no ${x} row: ${f}`);
  await runItem(page, 'fpga', 'Try it');
  await onBench(page, { what: 'the FPGA on the bench', timeout: 180000 });
  await page.waitConsole(/^Try it: fpga on its board$/m);
  await stopBench(page);

  // Portuguese: the Processes' rows (no Experimentar), the menu's, the console's line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.treeRow('#hier', 'uno', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Simular Dispositivo'), [], { what: 'its processes in Portuguese' });
    assert.ok(!(await procs(page)).includes('Experimentar'), 'no Experimentar row');
    await runItem(page, 'uno', 'Experimentar');
    await onBench(page, { what: 'the Uno on the bench again' });
    await page.waitConsole(/^Experimentar: uno na sua placa$/m);
    // (its warning in Portuguese)
    const w = await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /Experimentar: uno: /.test(l)).pop(), [], { what: 'its warning in Portuguese' });
    assert.ok(!/is not run|its end/.test(w), w);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // (the warnings: each device run without the other, its serial link's end a terminal; the Uno's twice, run twice)
  const UNO = 'WARNING: Try it: uno: link serial: fpga is not run, its end uno.Serial is the terminal serial here (9600 baud, 8N1)';
  assert.deepEqual(await bad(page), [UNO, 'WARNING: Try it: fpga: link serial: uno is not run, its end fpga.uart is the terminal serial here (9600 baud, 8N1)', UNO]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 420000 });
