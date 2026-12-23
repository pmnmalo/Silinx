// UI (#9657): a Zynq device with a PS program and EMIO lines and no module of its own, beside a terminal: the Implementation
// tab has its Design Summary and its processes; its Implement Design builds Silinx's top alone; its Design Summary and its
// synthesis report by that top's name; the console's line in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const has = (page, label) => page.waitFor((l) => [...document.querySelectorAll('#procs .row .lbl')].some((x) => x.textContent === l), [label], { what: label });

uiTest('#9657 a Zynq device with no module of its own implemented from the Implementation tab, its summary and its report; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoModule', template: 'uart-zynq' });
  await page.openProject('NoModule');
  // (its module unset and its lines on, on the bench's file, before it is read)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const b = JSON.parse(await api.readFile('NoModule', 'bench.circ.json')), p = b.parts.find((x) => x.id === 'F1');
    delete p.module;
    p.psEmio = { 0: 'led[0]', 1: 'sw[0]' };
    await api.writeFile('NoModule', 'bench.circ.json', JSON.stringify(b, null, 1));
  });
  await page.openProject('NoModule');
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'zybo'), [], { what: 'the device' });
  await page.implementation();
  for (const l of ['Design Summary/Reports', 'Implement Design', 'View Synthesis Report']) await has(page, l);
  await run(page, 'Implement Design');
  await page.waitConsole(/^Process "Implement Design \(zybo\)" completed successfully$/m, { timeout: 180000 });
  await run(page, 'Design Summary/Reports');
  await page.waitFor(() => window.Silinx.active?.id === 'summary:zybo' && /zybo_zynq/.test(document.querySelector('.doc:not([hidden]) .page')?.textContent || ''), [], { what: 'its Design Summary' });
  await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .page a')].find((a) => a.closest('tr').firstChild.textContent === 'Synthesis Report (Yosys)').click());
  await page.waitFor(() => window.Silinx.active?.id === 'file:build/nodes/zybo/build/open/zybo_zynq_stat.txt', [], { what: 'its synthesis report' });
  const lines = () => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
  assert.ok((await lines()).some((l) => /zybo: no module of its own on zybo-z7 \(20\), its constraints zybo\.xdc from its EMIO lines/.test(l)), (await lines()).join('\n'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await has(page, 'Ver o Relatório de Síntese');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines()).filter((l) => /^WARNING/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 300000 });
