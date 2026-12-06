// UI (#7484, regression): Add Source on a single device project's (format 4) bench row, the project's: the new source
// in the project root's src/, the bench's own module, not in the device's folder (its Location src, kept as written);
// the device's row's Add Source in its folder as before. In Portuguese too.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { pickSourceType, waitNewSourcePage } from './new-source-helpers.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const has = (f) => fs.existsSync(path.join(env.server.workspace, 'BenchSrc', f));

// the row `key`'s Add Source: a state diagram named `name` made (its pages' buttons `L`'s), its Location as offered
async function newFsm(page, key, name, L = { next: 'Next >', finish: 'Finish', file: 'File Name and Location' }) {
  await page.eval((k) => document.querySelector(`#hier .row[data-key="${k}"] .row-tag[data-tag=add]`).click(), key);
  await page.waitDialog();
  await pickSourceType(page, L.fsm ?? 'Finite State Machine (FSM)');
  await page.dialogButton(L.next);
  await waitNewSourcePage(page, L.file);
  const at = await page.eval(() => document.querySelectorAll('.dlg-overlay .wiz-main input[type=text]')[1].value);
  await page.fill('.dlg-overlay .wiz-main input[type=text]', name);
  for (let i = 0; i < 4 && await page.eval(() => !!document.querySelector('.dlg-overlay')); i++) {
    const labels = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons button, .dlg-overlay .wiz-buttons button')].map((b) => b.textContent));
    await page.dialogButton(labels.includes(L.finish) ? L.finish : L.next);
  }
  await page.waitNoDialog();
  return at;
}

uiTest('#7484 Add Source on the bench\'s row: the source in the root\'s src/, not the device\'s folder; the device\'s in its folder; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchSrc', board: 'basys2', top: '' });
  await page.openProject('BenchSrc');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"] .row-tag[data-tag=add]'), [], { what: 'the bench\'s Add Source' });
  assert.equal(await newFsm(page, 'project', 'ctl'), 'src');
  await page.waitFor(() => !!document.querySelector('#console-log') && document.querySelector('#console-log').textContent.includes("'src/ctl.fsm.json'"), [], { what: 'created at the root' });
  assert.ok(has('src/ctl.fsm.json') && !has('basys2/src/ctl.fsm.json'));
  // (the device's row: its folder, as before)
  assert.equal(await newFsm(page, 'device', 'dev'), 'basys2/src');
  await page.waitFor(() => document.querySelector('#console-log').textContent.includes("'basys2/src/dev.fsm.json'"), [], { what: 'created in its folder' });
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await newFsm(page, 'project', 'ctl2', { next: 'Seguinte >', finish: 'Concluir', file: 'Nome do Ficheiro e Localização', fsm: 'Máquina de Estados Finitos (FSM)' });
    await page.waitFor(() => document.querySelector('#console-log').textContent.includes("'src/ctl2.fsm.json'"), [], { what: 'created at the root in Portuguese' });
    assert.ok(has('src/ctl2.fsm.json') && !has('basys2/src/ctl2.fsm.json'));
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
