// UI (#9761, difference 12): a file deleted that is not there any more (another tab of the browser edition deleted it): the
// console says so and its row goes, by the Files page's Delete File… (a file not in the project) and by the Design pane's
// Remove and Delete File, which does not say after it that the file is kept in the project folder;
// and by Remove… of a part package in the Parts panel. (Its Portuguese: test/web-i18n.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { newCircuit } from '../../core/circuit.js';
import { setupUi, uiTest } from './harness.js';
import { buildSite } from './site-lib.js';
import { memStorage } from '../fixtures/mem-storage.js';
import { browserStore, projectOps } from '../../web/js/project-store.js';

const src = (name) => `library ieee; use ieee.std_logic_1164.all;\nentity ${name} is port (a : in std_logic; y : out std_logic); end ${name};\narchitecture r of ${name} is begin y <= a; end r;\n`;
const TOP = 'xc3s250e/src/top.vhd', IN = 'xc3s250e/src/within.vhd', OUT = 'xc3s250e/src/aside.vhd';

let env, site;
before(async () => {
  env = await setupUi();
  if (!env.skip) site = await buildSite(env.tmp);
});
after(async () => { site?.close?.(); await env?.teardown?.(); });

const said = async (page) => (await page.consoleText()).split('\n').map((l) => l.trim()).filter((l) => /^(ERROR|WARNING|ERRO|AVISO)/.test(l));
// (as another tab does: this page is not told)
const goneElsewhere = (page, file, name = 'Gone') => page.eval((k, f) => { const p = JSON.parse(localStorage.getItem(k)); delete p.files[f]; p.json.files = p.json.files.filter((x) => x.path !== f); p.json.excluded = (p.json.excluded || []).filter((x) => x !== f); localStorage.setItem(k, JSON.stringify(p)); }, `silinx.standalone.project:${name}`, file);
const start = async (page, ls) => {
  await page.goto(site.url);
  await page.booted({ devices: true, what: 'site boot' });
  await page.eval((all) => { for (const [k, v] of all) localStorage.setItem(k, v); }, [...ls.m]);
};
const row = (page, file) => page.eval((f) => !!document.querySelector(`#files-page tr[data-file="${f}"]`), file);

uiTest('#9761 browser edition: a file another tab deleted, deleted here: said, its row gone', () => (site?.skip ? { skip: site.skip } : env), async (page) => {
  const ls = memStorage(), store = browserStore(ls), ops = projectOps(() => store);
  await ops.create({ name: 'Gone' });
  for (const [f, t] of [[TOP, src('top')], [IN, src('within')], [OUT, src('aside')]]) await ops.writeFile('Gone', f, t);
  const pj = await ops.project('Gone');
  await ops.saveProject('Gone', { ...pj, top: 'top', files: pj.files.filter((f) => f.path !== OUT), excluded: [OUT] });   // (one taken out of the project)
  await start(page, ls);
  await page.openProject('Gone');
  await page.leftTab('files');

  // a file not in the project: Delete File…
  await page.waitFor((f) => !!document.querySelector(`#files-page tr[data-file="${f}"]`), [OUT], { what: 'its row' });
  await goneElsewhere(page, OUT);
  assert.ok(await row(page, OUT), 'this page not told');
  await page.rightClick(`#files-page tr[data-file="${OUT}"]`);
  await page.click('body > .menu-popup .mi', { text: 'Delete File…' });
  await page.waitDialog('Delete File');
  await page.dialogButton('Yes');
  await page.waitFor((f) => !document.querySelector(`#files-page tr[data-file="${f}"]`), [OUT], { what: 'its row gone' });
  const first = `ERROR: cannot delete ${OUT}: no file or folder '${OUT}' in the project 'Gone'`;
  assert.deepEqual(await said(page), [first]);

  // a file of the project: Remove and Delete File
  await goneElsewhere(page, IN);
  await page.rightClick(`#files-page tr[data-file="${IN}"]`);
  await page.click('body > .menu-popup .mi', { text: 'Remove' });
  await page.waitDialog('Remove Source');
  await page.dialogButton('Remove and Delete File');
  await page.waitFor((f) => !document.querySelector(`#files-page tr[data-file="${f}"]`), [IN], { what: 'the source\'s row gone' });
  assert.deepEqual(await said(page), [first, `ERROR: cannot delete ${IN}: no file or folder '${IN}' in the project 'Gone'`]);
  assert.doesNotMatch(await page.consoleText(), /kept in the project folder|and deleted it/);
  assert.ok(await row(page, TOP));
}, { url: () => 'about:blank', timeout: 240000 });

uiTest('#9761 browser edition: a part another tab deleted, removed here: said, off the Parts panel', () => (site?.skip ? { skip: site.skip } : env), async (page) => {
  const ls = memStorage(), store = browserStore(ls), ops = projectOps(() => store), CIRC = 'src/pk.circ.json', PART = 'parts/maj3.silinx-part.json';
  await ops.create({ name: 'GoneParts', start: 'circuit' });
  await ops.writeFile('GoneParts', CIRC, JSON.stringify(newCircuit('pk', 'vhdl'), null, 2));
  await ops.writeFile('GoneParts', PART, fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8'));
  await start(page, ls);
  await page.openProject('GoneParts');
  await page.eval((f) => window.SilinxApp.openFile(f), CIRC);
  const part = `.doc:not([hidden]) .circuit-editor .circ-lib-part[data-part="${PART}"]`;
  await page.waitFor((q) => !!document.querySelector(q), [part], { what: 'the part in the panel' });
  await goneElsewhere(page, PART, 'GoneParts');
  await page.eval((q) => document.querySelector(q).scrollIntoView({ block: 'center' }), `${part} + .circ-pkg-more`);
  await page.click(`${part} + .circ-pkg-more`);
  await page.click('.menu-popup .mi', { text: 'Remove…' });
  await page.waitDialog('Remove Part');
  await page.dialogButton('Remove');
  await page.waitFor((q) => !document.querySelector(q), [part], { what: 'the part off the panel' });
  assert.deepEqual(await said(page), [`ERROR: cannot delete ${PART}: no file or folder '${PART}' in the project 'GoneParts'`]);
}, { url: () => 'about:blank', timeout: 240000 });
