// UI (#7526): a multi-device project's node whose top is a Library module (uart-avr's FPGA, its uart moved into lib/): its
// top's row under its node's row, as the top, tagged Library; not under the System's row; the Library's row lists it, its
// own icon. In Portuguese the same rows. #8228: Unset and Set as Top Module on that row, that node's top (before: refused,
// its file in no node's folder).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// each row of uart: the key of the row it is under, its classes, its Library tag
const rowsOf = (page) => page.eval(() => [...document.querySelectorAll('#hier .row[data-module="uart"]')].map((r) => {
  const parent = r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row');
  return [parent?.dataset.key ?? null, r.classList.contains('top-mod'), r.querySelector('.row-tag[data-tag=library]')?.textContent ?? null];
}));

uiTest('#7526 a node\'s Library top under its node, as the top; not under the System; the Library\'s row its own; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'LibTopNode', template: 'uart-avr' });
  await env.server.api('POST', '/api/projects/LibTopNode/rename', { from: 'fpga/uart.vhd', to: 'lib/uart.vhd' });
  await page.openProject('LibTopNode');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="library"]') && document.querySelector('#hier .row[data-key$=":fpga"]'), [], { what: 'the Library\'s and the FPGA\'s rows', timeout: 30000 });
  const rows = await rowsOf(page);
  const fpga = await page.eval(() => document.querySelector('#hier .row[data-key$=":fpga"]').dataset.key);
  assert.deepEqual(rows.sort(), [['library', false, 'Library'], [fpga, true, 'Library']].sort(), JSON.stringify(rows));
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor(() => document.querySelector('#hier .row[data-module="uart"] .row-tag[data-tag=library]')?.textContent === 'Biblioteca', [], { what: 'Biblioteca' });
    assert.deepEqual((await rowsOf(page)).map(([k, t]) => [k, t]).sort(), [['library', false], [fpga, true]].sort());
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});

// the menu of uart's row under fpga: its items
async function fpgaRowMenu(page) {
  await page.waitFor(() => [...document.querySelectorAll('#hier .row[data-module="uart"]')].some((r) => r.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')?.dataset.key?.endsWith(':fpga')), [], { what: 'uart under fpga' });
  await page.eval(() => {
    const r = [...document.querySelectorAll('#hier .row[data-module="uart"]')].find((x) => x.parentElement.parentElement.closest('li')?.querySelector(':scope > .row')?.dataset.key?.endsWith(':fpga'));
    r.querySelector('.lbl').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 200, clientY: 200 }));
  });
  await page.waitForSelector('body > .menu-popup');
  return page.eval(() => [...document.querySelectorAll('body > .menu-popup .mi')].map((m) => m.textContent.trim()));
}
const fpgaTop = async () => JSON.parse(fs.readFileSync(path.join(env.server.workspace, 'LibTopSet/bench.circ.json'), 'utf8')).parts.find((p) => p.label === 'fpga').module ?? null;

uiTest('#8228 Unset and Set as Top Module on a node\'s Library top, from its row under its node: that node\'s top, no error; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'LibTopSet', template: 'uart-avr' });
  await env.server.api('POST', '/api/projects/LibTopSet/rename', { from: 'fpga/uart.vhd', to: 'lib/uart.vhd' });
  // (listed by fpga, as Move to Library makes it: its row under fpga with no top too)
  const file = path.join(env.server.workspace, 'LibTopSet/bench.circ.json'), bench = JSON.parse(fs.readFileSync(file, 'utf8'));
  bench.parts.find((p) => p.label === 'fpga').modules = ['uart'];
  fs.writeFileSync(file, JSON.stringify(bench, null, 2));
  await page.openProject('LibTopSet');
  await page.leftTab('design');
  // (before #8228: Set as Top Module offered, then refused: 'uart' is in no board's folder of the bench)
  assert.ok((await fpgaRowMenu(page)).includes('Unset as Top Module'));
  await page.click('body > .menu-popup .mi', { text: 'Unset as Top Module' });
  await page.waitConsole(/^Unset as Top Module: 'uart' is no longer fpga's top module: fpga has none \(Set as Top Module makes one; the bench stays the project's top\)\.$/m);
  assert.equal(await fpgaTop(page), null);
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    assert.ok((await fpgaRowMenu(page)).includes('Definir como Módulo de Topo'));
    await page.click('body > .menu-popup .mi', { text: 'Definir como Módulo de Topo' });
    await page.waitConsole(/^Definir como Módulo de Topo: 'uart' é agora o módulo de topo de fpga \(a bancada continua o topo do projeto\)\.$/m);
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.equal(await fpgaTop(page), 'uart');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
