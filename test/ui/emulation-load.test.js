// UI: the load of a bench's emulation (#7199, the project model #7189's phase 11): the bench's own Try it (on its drawing
// since #8372): its status line says its devices and its rate against real time; a run below half its rate for 5 s (the page's clock sped up 8 times: a loaded
// machine) is said once in the console, slowed down, never stopped; in Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const BAR = '.doc:not([hidden]) .try-panel';
const rateLine = (page) => page.eval(() => document.querySelector('.doc:not([hidden]) .doc-status .circ-load')?.textContent ?? null);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#7199 the bench\'s Try it: its devices and rate on its status line; slowed down, said once in the console; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'EmuLoad', template: 'uart-avr' });
  await page.openProject('EmuLoad');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'EmuLoad' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await tryBenchItself(page);
    await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pausa', [BAR], { what: 'running once ready', timeout: 60000 });
    await page.waitFor(() => /^2 dispositivos: emulação a [\d.]+× o tempo real$/.test(document.querySelector('.doc:not([hidden]) .doc-status .circ-load')?.textContent ?? ''), [], { what: 'its load', timeout: 30000 });
    // (a loaded machine: the page's clock 8 times as fast, the run at most 1/8 of real time)
    await page.eval(() => { const now = performance.now.bind(performance), t0 = now(); performance.now = () => t0 + (now() - t0) * 8; });
    await page.waitConsole(/^(WARNING|AVISO): Experimentar: bancada: a emulação corre a [\d.]+× o tempo real \(2 dispositivos\), abrandada para acompanhar$/m, { timeout: 30000 });
    assert.match(await rateLine(page), /^2 dispositivos: emulação a 0\.\d+× o tempo real$/);
    // (said once; still running)
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal((await lines(page)).filter((l) => /abrandada para acompanhar/.test(l)).length, 1);
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-run`).textContent, BAR), '⏸ Pausa');
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
});
