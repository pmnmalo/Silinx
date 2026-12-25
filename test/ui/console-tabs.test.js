// UI (#8386): the console's tabs are All, Design, Simulation and Implementation, in English and in Portuguese, no Try it
// tab (Try it is part of Design since #8051): a Try it run's lines (its board's too) are Design's, shown under Design
// and under All, hidden under Simulation and Implementation (Try it on the bench's drawing since #8372).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryOwnOnBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const tabs = (page) => page.eval(() => [...document.querySelectorAll('#mc-filters .filt')].map((b) => [b.dataset.src, b.textContent.trim()]));
const setLang = (page, l) => page.eval(async (x) => { (await import('/js/i18n.js')).setLanguage(x); }, l);
// Try it's lines: [source, shown]
const tryLines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^((ERROR|WARNING): )?Try it:/.test(l.textContent))
  .map((l) => [l.dataset.src, l.getClientRects().length > 0]));
const pick = (page, src) => page.click(`#mc-filters .filt[data-src="${src}"]`);

uiTest('#8386 the console\'s tabs: All, Design, Simulation, Implementation (English, Portuguese); Try it\'s lines under Design and All', E, async (page) => {
  await makeProject(env, { name: 'ConsTabs', template: 'blinky-fpga' });
  await page.openProject('ConsTabs');
  await page.showMessages();
  assert.deepEqual(await tabs(page), [['all', 'All'], ['check', 'Design'], ['sim', 'Simulation'], ['impl', 'Implementation']]);
  await setLang(page, 'pt');
  assert.deepEqual(await tabs(page), [['all', 'Todas'], ['check', 'Projeto'], ['sim', 'Simulação'], ['impl', 'Implementação']]);
  await setLang(page, 'en');
  // Try it: its lines Design's, shown in the Design task's filter
  await tryOwnOnBench(page);
  await page.waitConsole(/^Try it: basys2: basys2 ready/m, { timeout: 30000 });
  await page.showMessages();
  let ls = await tryLines(page);
  assert.ok(ls.length >= 2 && ls.every(([src, shown]) => src === 'check' && shown), JSON.stringify(ls));
  for (const [src, shown] of [['all', true], ['check', true], ['sim', false], ['impl', false]]) {
    await pick(page, src);
    ls = await tryLines(page);
    assert.ok(ls.every(([, s]) => s === shown), `${src}: ${JSON.stringify(ls)}`);
  }
  assert.equal(await page.eval(() => document.querySelector('#mc-filters .filt[data-src="emu"]')), null, 'no Try it tab');
});
