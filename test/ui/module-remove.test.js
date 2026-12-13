// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#7625): one Remove for a module. A Library module's use removed from its place only, asked nothing (a chip on the
// bench deleted, a device's listing dropped; an instance in another module has no Remove); its Library row's Remove asks,
// its uses named in a warning above the question (keep its files, or delete them), and removes it everywhere; one Undo
// brings all back. In Portuguese. #8231: a used one's asked first, Remove or Make Local Copies.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const EXTRA = 'library ieee;\nuse ieee.std_logic_1164.all;\n\nentity extra is\n  port (a : in std_logic; y : out std_logic);\nend entity;\n\narchitecture rtl of extra is\nbegin\n  y <= not a;\nend architecture;\n';
const row = (key) => `#hier .row[data-key="${key}"] .lbl`;
// the row `key`'s menu's items, closed
async function menuOf(page, key) {
  await page.waitFor((k) => document.querySelector(`#hier .row[data-key="${k}"]`), [key], { what: key, timeout: 30000 });
  await page.rightClick(row(key));
  const m = await page.waitFor(() => { const x = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => i.textContent.trim()); return x.length ? x : null; }, [], { what: `${key}'s menu` });
  await page.closeMenus();
  return m;
}
const removeAt = async (page, key) => { await page.rightClick(row(key)); await page.click('body > .menu-popup .mi', { text: 'Remove' }); };
const buttons = (page) => page.eval(() => [...[...document.querySelectorAll('.dlg-overlay')].pop().querySelectorAll('.dlg-buttons .btn')].map((b) => `${b.textContent}${b.classList.contains('primary') ? '*' : ''}`));
const usesText = (page) => page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .msg-uses')].map((d) => d.textContent).join('\n') || null, [], { what: 'the warning' });
const lines = async (page, re) => (await page.consoleText()).split('\n').filter((l) => re.test(l));
const lang = (page, l) => page.eval(async (x) => (await import('/js/i18n.js')).setLanguage(x), l);

uiTest('#7625 one Remove: a Library module\'s use removed from its place alone; its Library row\'s asks, its uses named, and removes it everywhere; Undo; Portuguese', E, async (page) => {
  // (pong: its debounce the Library's, a chip U9 of it on the bench, basys2 listing it; extra, the Library's, basys2 listing it)
  await makeProject(env, { name: 'OneRemove', template: 'pong-fpga', files: { 'lib/extra.vhd': EXTRA } });
  await env.server.api('POST', '/api/projects/OneRemove/rename', { from: 'basys2/src/debounce.v', to: 'lib/debounce.v' });
  const bp = `${env.server.workspace}/OneRemove/bench.circ.json`, b = JSON.parse(fs.readFileSync(bp, 'utf8'));
  b.parts.push({ id: 'U9', type: 'module:debounce', x: 0, y: 400 });
  b.parts.find((p) => p.label === 'basys2').modules = ['debounce', 'extra'];
  fs.writeFileSync(bp, JSON.stringify(b, null, 2));
  const bench = () => JSON.parse(fs.readFileSync(bp, 'utf8'));
  const inProject = (f) => page.eval((x) => window.Silinx.project.files.some((e) => e.path === x), f);
  await page.openProject('OneRemove');
  // an instance in another module (pong's dbR): no Remove, that module's code; its Library row and its chip: one Remove
  assert.ok(!(await menuOf(page, 'm:pong/dbR')).includes('Remove'));
  for (const k of ['m:chip:U9', 'm:basys2:extra', 'm:debounce']) {
    const m = await menuOf(page, k);
    assert.ok(m.includes('Remove') && !m.includes('Remove from Project') && !m.includes('Remove and Delete Files…'), `${k}: ${m.join(' | ')}`);
  }
  // a chip's Remove: the chip deleted from the bench, asked nothing; the module stays
  await removeAt(page, 'm:chip:U9');
  await page.waitFor(() => !document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip gone' });
  assert.ok(!bench().parts.some((p) => p.id === 'U9') && await inProject('lib/debounce.v'));
  // a device's listing's Remove: basys2 no longer lists extra; the Library keeps it
  await removeAt(page, 'm:basys2:extra');
  await page.waitFor(() => !document.querySelector('#hier .row[data-key="m:basys2:extra"]'), [], { what: 'the listing gone' });
  assert.deepEqual(bench().parts.find((p) => p.label === 'basys2').modules, ['debounce']);
  assert.ok(await inProject('lib/extra.vhd'));
  assert.deepEqual(await lines(page, /deleted from the bench|no longer lists/), ['U9 (debounce) deleted from the bench.', 'basys2 no longer lists extra.']);
  // (both back: one Undo each)
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:basys2:extra"]'), [], { what: 'the listing back' });
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip back' });
  // the Library row's Remove: its uses named, asked first whether to remove it or to make local copies (#8231); Cancel
  // changes nothing
  const WARN = 'debounce is used 6 times: as dbR in pong, as dbL in pong, as db1 in pong, as db2 in pong, as U9 on the bench, listed in basys2.';
  await removeAt(page, 'm:debounce');
  assert.equal(await usesText(page), `${WARN} Remove debounce (its instances then shown as missing), or make a local copy of it in each place that uses it?`);
  assert.deepEqual(await buttons(page), ['Make Local Copies*', 'Remove', 'Cancel']);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // (Remove: then the question of its files, its uses not named again)
  await removeAt(page, 'm:debounce');
  await page.dialogButton('Remove');
  await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === 'Remove from Project'), [], { what: 'the question of its files' });
  assert.deepEqual(await buttons(page), ['Remove from Project*', 'Remove and Delete File', 'Cancel']);
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay .msg-uses').length), 0);
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.ok(await inProject('lib/debounce.v') && bench().parts.some((p) => p.id === 'U9'));
  // (in Portuguese)
  await lang(page, 'pt');
  try {
    await page.rightClick(row('m:debounce'));
    await page.click('body > .menu-popup .mi', { text: 'Remover' });
    assert.equal(await usesText(page), 'debounce é usado 6 vezes: como dbR em pong, como dbL em pong, como db1 em pong, como db2 em pong, como U9 na bancada, listado em basys2. Remover debounce (as suas instâncias ficam então em falta), ou fazer uma cópia local dele em cada sítio que o usa?');
    assert.deepEqual(await buttons(page), ['Fazer Cópias Locais*', 'Remover', 'Cancelar']);
    await page.dialogButton('Remover');
    await page.waitFor(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((b) => b.textContent === 'Remover do Projeto'), [], { what: 'a pergunta dos ficheiros' });
    assert.deepEqual(await buttons(page), ['Remover do Projeto*', 'Remover e Apagar Ficheiro', 'Cancelar']);
    await page.dialogButton('Cancelar');
    await page.waitNoDialog();
  } finally { await lang(page, 'en'); }
  // Remove from Project: its uses on the bench removed with it, the file kept; one Undo brings all back
  const removeIt = async (button) => {
    await removeAt(page, 'm:debounce');
    await page.dialogButton('Remove');
    await page.waitFor((b) => [...document.querySelectorAll('.dlg-overlay .dlg-buttons .btn')].some((x) => x.textContent === b), [button], { what: button });
    await page.dialogButton(button);
  };
  await removeIt('Remove from Project');
  await page.waitFor(() => !document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip gone with it' });
  await page.waitFor(async () => !window.Silinx.project.files.some((e) => e.path === 'lib/debounce.v'), [], { what: 'out of the project' });
  assert.ok(fs.existsSync(`${env.server.workspace}/OneRemove/lib/debounce.v`));
  assert.deepEqual(bench().parts.find((p) => p.label === 'basys2').modules, ['extra']);
  assert.deepEqual((await lines(page, /^(basys2 no longer lists debounce|U9 \(debounce\) deleted|Removed lib\/debounce)/)).slice(-3), ['basys2 no longer lists debounce.', 'U9 (debounce) deleted from the bench.',
    'Removed lib/debounce.v from the project (the file is kept in the project folder).']);
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'all back' });
  assert.ok(await inProject('lib/debounce.v'));
  assert.deepEqual(bench().parts.find((p) => p.label === 'basys2').modules, ['debounce', 'extra']);
  // Remove and Delete File: into the workspace's .trash, its uses removed too; Undo writes it back
  await removeIt('Remove and Delete File');
  await page.waitFor(() => !document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'the chip gone with it' });
  await page.waitFor(() => !window.Silinx.project.files.some((e) => e.path === 'lib/debounce.v'), [], { what: 'out of the project' });
  assert.ok(!fs.existsSync(`${env.server.workspace}/OneRemove/lib/debounce.v`));
  await page.menu('Edit', 'Undo Remove');
  await page.waitFor(() => document.querySelector('#hier .row[data-key="m:chip:U9"]'), [], { what: 'all back' });
  assert.ok(fs.existsSync(`${env.server.workspace}/OneRemove/lib/debounce.v`));
  assert.deepEqual(await lines(page, /^(WARNING|ERROR)\b/), []);
});
