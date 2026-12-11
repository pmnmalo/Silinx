// UI (#7785: Try it runs whatever it is started on; a device's, the device on its board, as Emulate did): a single FPGA
// project's device row's Try it opens its top on the board (its bench of one in the System Emulator's view since #8051
// phase 4, titled Try it); a bench's devices
// (uart-avr: an Uno and an FPGA): the Uno's row's Try it, in its menu and in the Processes, opens the bench's emulator
// with the Uno (and its bench), titled Try it; the FPGA's has its models under it (Behavioral Model (RTL), the Silinx
// toolchain's), one run; what ran said in the console. In Portuguese: the menu's and the Processes' rows, the tab's title,
// the console's line and its warnings. The warnings: each device's serial link's other end not run (a terminal instead);
// no errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_PATH } from '../../core/system-doc.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const SYS = `sysemu:${BENCH_PATH}`;
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((e) => e.textContent));
const bad = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));
const title = (page) => page.eval(() => window.Silinx.active?.title);
// the item `item` of the menu of the row labelled `label` in the Design pane, run
async function runItem(page, label, item) {
  await page.rightClick('#hier .row .lbl', { text: label });
  await page.waitFor((t) => [...document.querySelectorAll('body > .menu-popup .mi')].some((i) => i.textContent.trim() === t), [item], { what: item });
  await page.click('body > .menu-popup .mi', { text: item });
}
const close = (page, id) => page.eval((d) => window.SilinxApp.closeDoc(window.SilinxApp.findDoc(d)), id);

uiTest('#7785 a single FPGA project\'s device: its Try it on the board; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryFpga', template: 'gates-fpga' });
  await page.openProject('TryFpga');
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  const top = await page.eval(() => window.Silinx.project.top);
  await runItem(page, dev, 'Try it');
  await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'its board', timeout: 120000 });
  assert.equal(await title(page), `Try it (${top})`);
  await page.waitConsole(new RegExp(`^Try it: ${top} on its board$`, 'm'));
  await close(page, SYS);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.leftTab('design');   // (the Design pane's page again, its board in front)
    await runItem(page, dev, 'Experimentar');
    await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'its board again', timeout: 120000 });
    await page.waitFor((t) => window.Silinx.active?.tab?.querySelector('.tlabel')?.textContent === `Experimentar (${t})`, [top], { what: 'its tab in Portuguese' });
    await page.waitConsole(new RegExp(`^Experimentar: ${top} na sua placa$`, 'm'));
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(await bad(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#7785 a bench\'s devices: a microcontroller\'s and an FPGA\'s Try it on their boards, the FPGA\'s models; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TryBench', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('TryBench');
  // the Uno's row: its Try it first in its menu after Open, and in the Processes before Simulate Node
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Try it'), [], { what: 'its Try it' });
  const p = await procs(page);
  assert.ok(p.indexOf('Try it') < p.indexOf('Simulate Node'), p.join());
  assert.ok(!p.includes('Behavioral Model (RTL)'), 'a microcontroller has no models');
  await runItem(page, 'uno', 'Try it');
  await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'the bench\'s emulator', timeout: 120000 });
  assert.match(await title(page), /^Try it \(.+: uno\)$/);
  await page.waitConsole(/^Try it: uno on its board$/m);
  await close(page, SYS);

  // the FPGA's: its models under its Try it (the Silinx toolchain's), its RTL run
  await page.treeRow('#hier', 'fpga', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Behavioral Model (RTL)'), [], { what: 'its models' });
  const f = await procs(page), at = f.indexOf('Try it');
  assert.deepEqual(f.slice(at, at + 6), ['Try it', 'Behavioral Model (RTL)', 'Post-Synthesis Model', 'Post-Translate Model', 'Post-Map Model', 'Post-Place & Route Model']);
  await page.treeRow('#procs', 'Behavioral Model (RTL)', { dbl: true, exact: true });
  await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'the FPGA on its board', timeout: 180000 });
  assert.match(await title(page), /^Try it \(.+: fpga, Behavioral \(RTL\)\)$/);
  await page.waitConsole(/^Try it: fpga on its board$/m);
  await close(page, SYS);

  // Portuguese: the Processes' rows, the tab, the console's line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.treeRow('#hier', 'fpga', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Modelo Comportamental (RTL)'), [], { what: 'its models in Portuguese' });
    assert.ok((await procs(page)).includes('Modelo Pós-Síntese'));
    await page.treeRow('#hier', 'uno', { exact: true });
    await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((e) => e.textContent === 'Experimentar'), [], { what: 'Experimentar' });
    await page.treeRow('#procs', 'Experimentar', { dbl: true, exact: true });
    await page.waitFor((d) => window.Silinx.active?.id === d, [SYS], { what: 'the bench\'s emulator again', timeout: 120000 });
    await page.waitFor(() => /^Experimentar \(.+: uno\)$/.test(window.Silinx.active?.tab?.querySelector('.tlabel')?.textContent ?? ''), [], { what: 'its tab in Portuguese' });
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
