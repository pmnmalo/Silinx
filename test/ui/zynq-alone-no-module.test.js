// UI (#9657): a Zynq device alone on its bench with a PS program and EMIO lines and no module of its own (gpio-zynq's, its
// module deleted): the Implementation tab has its flow's processes, none of a module's source, ports or models; the toolbar's
// Implement builds Silinx's top; its Design Summary by that top's name; Try it opens. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const procs = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].map((x) => x.textContent));
const has = (page, label) => page.waitFor((l) => [...document.querySelectorAll('#procs .row .lbl')].some((x) => x.textContent === l), [label], { what: label });

uiTest('#9657 a Zynq alone with no module of its own: implemented, its summary, tried', E, async (page) => {
  await makeProject(env, { name: 'AloneNoModule', template: 'gpio-zynq' });
  await page.openProject('AloneNoModule');
  await page.eval(async () => { const { api } = await import('/js/api.js'); await api.deleteFile('AloneNoModule', 'zybo/blink.vhd'); });
  await page.openProject('AloneNoModule');
  await page.implementation();
  for (const l of ['zybo_zynq', 'Implement Design', 'Design Summary/Reports']) await has(page, l);
  const list = await procs(page);
  for (const l of ['Check Syntax', 'View RTL Schematic', 'I/O Pin Planning']) assert.ok(!list.includes(l), `${l} in ${list.join(', ')}`);
  assert.ok(!list.some((l) => /Simulation Model/.test(l)), list.join(', '));
  await page.eval(() => document.querySelector('.m-step[data-step="implement"]').click());
  await page.waitConsole(/^Process "Generate Programming File" completed successfully$/m, { timeout: 180000 });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === 'Design Summary/Reports').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor(() => /zybo_zynq/.test(document.querySelector('.doc:not([hidden]) .page')?.textContent || ''), [], { what: 'its Design Summary' });
  await page.eval(() => document.querySelector('.m-step[data-step="try"]').click());
  await page.waitConsole(/^Try it: zybo_zynq on its board$/m);
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => ['warning', 'warn', 'error'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 300000 });
