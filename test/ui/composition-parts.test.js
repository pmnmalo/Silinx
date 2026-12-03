// UI: the bench's Parts panel ▸ Project modules (#7052) on traffic-circuit: its schematic's counter block under its
// palette symbol's name, CNT2 (what is placed its module crossing_cnt), its composition's levels INC2 and HA as parts of
// their own, as the Design pane shows them; their tips in English and in Portuguese. No warnings.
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

uiTest('#7052 Project modules: the palette block CNT2, its levels INC2 and HA, as the Design pane names them; English and Portuguese', E, async (page) => {
  await env.server.api('POST', '/api/projects', { name: 'Crossing', template: 'traffic-circuit', kind: 'design' });
  await page.openProject('Crossing');
  await page.eval(async () => (await import('/js/drawings.js')).openCircuit('bench/bench.circ.json'));
  await page.waitFor(() => document.querySelectorAll('.circ-lib-part[data-group="Project modules"]').length >= 6, [], { what: 'the Project modules' });
  const en = await rows(page);
  assert.deepEqual(en.map(([t, n]) => [t, n]), [['module:crossing', 'crossing'], ['module:crossing_cnt', 'CNT2'], ['module:lamps', 'lamps'], ['module:traffic', 'traffic'],
    ['module:inc2', 'INC2'], ['module:ha', 'HA']]);
  assert.equal(en[1][2], 'CNT2, the palette\'s symbol, the project\'s module crossing_cnt: click it, then the drawing (Esc: done)');
  assert.equal(en[5][2], 'HA, a level of the CNT2 symbol\'s composition: click it, then the drawing (Esc: done)');
  // (the Design pane's names the same: its block's row CNT2, its levels INC2 and HA)
  const design = await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent).join(' | '));
  for (const n of ['CNT2', 'INC2', 'HA']) assert.ok(new RegExp(`- ${n}\\b`).test(design), `${n} in ${design}`);
  try {
    await lang(page, 'pt');
    await page.waitFor(() => /símbolo da paleta/.test(document.querySelector('.circ-lib-part[data-part="module:crossing_cnt"]')?.title ?? ''), [], { what: 'the tips in Portuguese' });
    const pt = await rows(page);
    assert.equal(pt[1][2], 'CNT2, o símbolo da paleta, o módulo do projeto crossing_cnt: clique nele e depois no desenho (Esc: terminar)');
    assert.equal(pt[5][2], 'HA, um nível da composição do símbolo CNT2: clique nele e depois no desenho (Esc: terminar)');
    assert.deepEqual(pt.map(([, n]) => n), en.map(([, n]) => n), 'the names as they are');
  } finally {
    await lang(page, 'en');
  }
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
});
