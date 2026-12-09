// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#7940): a missing source's row removed. A chip of the bench whose module's source is gone (U2 : aaa (missing)), a
// device's listing of a Library module whose files are gone: their Remove (the menu's, the Delete key's) takes the
// reference away, asked nothing, no file deleted, the console saying so; an instance of a missing module in another
// module's HDL has no Remove (that module's code). Undo brings it back. In Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const row = (key) => `#hier .row[data-key="${key}"] .lbl`;
const has = (page, key) => page.eval((k) => !!document.querySelector(`#hier .row[data-key="${k}"]`), key);
const gone = (page, key) => page.waitFor((k) => !document.querySelector(`#hier .row[data-key="${k}"]`), [key], { what: `${key} gone` });
async function menuOf(page, key) {
  await page.waitFor((k) => document.querySelector(`#hier .row[data-key="${k}"]`), [key], { what: key, timeout: 30000 });
  await page.rightClick(row(key));
  const m = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return x.length ? x : null; }, [], { what: `${key}'s menu` });
  await page.closeMenus();
  return m;
}
const lines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

uiTest('#7940 a missing source\'s row removed: a bench chip\'s, a device\'s listing\'s; asked nothing, no file deleted; Delete; Undo; Portuguese', E, async (page) => {
  // (pong: debounce in the Library, listed by basys2, its file then lost; chips U2 and U3 of aaa, a module never there)
  await makeProject(env, { name: 'Missing', template: 'pong-fpga' });
  await env.server.api('POST', '/api/projects/Missing/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  const dir = `${env.server.workspace}/Missing`, bp = `${dir}/bench.circ.json`, b = JSON.parse(fs.readFileSync(bp, 'utf8'));
  b.parts.push({ id: 'U2', type: 'module:aaa', x: 0, y: 400 }, { id: 'U3', type: 'module:aaa', x: 0, y: 500 });
  b.parts.find((p) => p.label === 'basys2').modules = ['debounce'];
  fs.writeFileSync(bp, JSON.stringify(b, null, 2));
  fs.rmSync(`${dir}/lib/debounce.v`);
  const bench = () => JSON.parse(fs.readFileSync(bp, 'utf8'));
  const files = () => fs.readdirSync(dir, { recursive: true }).filter((f) => !/^\.silinx|bench\.circ\.json$/.test(f)).sort();
  const tree = files();
  await page.openProject('Missing');
  // the missing rows: said missing; their menu Remove and Add Source…, a missing instance's (pong's dbR) no Remove
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:basys2:debounce"]'), [], { what: 'the listing', timeout: 30000 });
  assert.equal(await page.eval(() => document.querySelector('#hier .row[data-key="m:chip:U2"]').textContent.replace(/\s+/g, ' ')), 'U2 : aaa(missing)Virtual');
  for (const k of ['m:chip:U2', 'm:basys2:debounce']) assert.deepEqual(await menuOf(page, k), ['Remove', 'Add Source…'], k);
  assert.deepEqual(await menuOf(page, 'm:pong/dbR'), ['Add Source…']);
  // the chip's Remove: asked nothing, the chip deleted from the bench, no file deleted
  await page.rightClick(row('m:chip:U2'));
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await gone(page, 'm:chip:U2');
  assert.equal(await page.eval(() => !!document.querySelector('.dlg-overlay')), false);
  assert.deepEqual(bench().parts.filter((p) => /^module:/.test(p.type)).map((p) => p.id), ['U3']);
  assert.deepEqual(await lines(page, /aaa/), ['U2 (aaa) deleted from the bench.', 'aaa removed from the project: its source is missing, no file to delete.']);
  // the listing's, by the Delete key: basys2 no longer lists debounce
  await page.click(row('m:basys2:debounce'));
  await page.key('Delete');
  await gone(page, 'm:basys2:debounce');
  assert.equal(bench().parts.find((p) => p.label === 'basys2').modules, undefined);
  assert.deepEqual(await lines(page, /lists debounce|^debounce removed/), ['basys2 no longer lists debounce.', 'debounce removed from the project: its source is missing, no file to delete.']);
  // (Undo: the listing back)
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:basys2:debounce"]'), [], { what: 'the listing back' });
  assert.deepEqual(bench().parts.find((p) => p.label === 'basys2').modules, ['debounce']);
  // (in Portuguese: the other chip's Remove, its lines)
  await lang(page, 'pt');
  try {
    await page.rightClick(row('m:chip:U3'));
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    await gone(page, 'm:chip:U3');
    assert.deepEqual((await lines(page, /U3|aaa removido/)).slice(-2), ['U3 (aaa) apagado da bancada.', 'aaa removido do projeto: a sua fonte está em falta, nenhum ficheiro a apagar.']);
  } finally { await lang(page, 'en'); }
  assert.equal(await has(page, 'm:chip:U3'), false);
  assert.deepEqual(files(), tree);
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
