// UI: the bench's Parts panel ▸ Project modules (#7488; #7052 listed them) on traffic-circuit: the project's own modules
// alone, its schematic's counter block (crossing_cnt, its HDL Silinx's, made for CNT2) and its composition's levels (INC2,
// HA) none of them, as the Design pane's Modules (#7397); in English and in Portuguese the same. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);
// the Project modules group's rows: [type, name shown, tip]
const rows = (page) => page.eval(() => [...document.querySelectorAll('.circ-lib-part[data-group="Project modules"]')].map((b) => [b.dataset.part, b.querySelector('.nm')?.textContent, b.title]));

uiTest('#7488 Project modules: the project\'s own modules alone, no palette block nor its levels; English and Portuguese', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'Crossing', template: 'traffic-circuit', start: 'circuit' });
  await page.openProject('Crossing');
  await page.eval(async () => (await import('/js/drawings.js')).openCircuit('bench.circ.json'));
  await page.waitFor(() => document.querySelectorAll('.circ-lib-part[data-group="Project modules"]').length >= 3, [], { what: 'the Project modules' });
  const en = await rows(page);
  assert.deepEqual(en.map(([t, n]) => [t, n]), [['module:crossing', 'crossing'], ['module:lamps', 'lamps'], ['module:traffic', 'traffic']]);
  try {
    await lang(page, 'pt');
    await page.waitFor(() => document.querySelector('.circ-lib-group[data-group="Project modules"], .circ-lib-part[data-group="Project modules"]'), [], { what: 'the group in Portuguese' });
    assert.deepEqual((await rows(page)).map(([t]) => t), en.map(([t]) => t), 'the same parts');
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
