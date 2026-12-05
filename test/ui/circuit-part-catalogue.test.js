// Copyright 2026 Pedro Maló
// SPDX-License-Identifier: AGPL-3.0-only
// UI: the Parts panel's Parts Catalogue… (#6563, web/js/part-catalogue-dialog.js): Silinx's online catalogue of part
// packages (the browser's fetches of GitHub's raw files answered here by the catalogue at its pinned commit, the
// fixture), its parts listed and searched, the one picked read and shown, added to the project or saved to your library
// as Import Part… does; a part whose bytes are not its index's refused, said in the console, nothing written; its names
// shown as text; Portuguese. No browser warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { catalogueUrl } from '../../core/part-catalogue.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const DIR = new URL('../fixtures/part-catalogue/', import.meta.url);
const file = (rel) => fs.readFileSync(new URL(rel, DIR), 'utf8');
const WEB = { [catalogueUrl('index.json')]: file('index.json'), ...Object.fromEntries(['button_led', 'maj3', 'pot_module', 'toggle'].map((id) => [catalogueUrl(`parts/${id}.silinx-part.json`), file(`parts/${id}.silinx-part.json`)])) };
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const shown = (page) => page.eval(() => [...document.querySelectorAll('.dlg-overlay .part-cat-row')].map((r) => [r.dataset.part, r.textContent]));

uiTest('#6563 Parts Catalogue…: its parts searched, one read and shown, added to the project and to your library; bytes not the pinned ones refused; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircCat', top: '', files: { 'xc3s250e/src/cc.circ.json': JSON.stringify(newCircuit('cc', 'vhdl'), null, 2) } });
  await page.setViewport(1440, 900);
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  await page.openProject('CircCat');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/cc.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-part-catalogue`), [ED], { what: 'the Parts panel' });
  // (GitHub's raw files: the catalogue at its pinned commit; each URL asked for kept)
  await page.eval((web) => { window.__web = web; window.__asked = []; const orig = window.fetch; window.fetch = (u, o) => { const k = String(u); if (!k.startsWith('https://raw.githubusercontent.com/')) return orig(u, o); window.__asked.push(k); return Promise.resolve(k in window.__web ? new Response(window.__web[k]) : new Response('', { status: 404 })); }; }, WEB);
  await page.click(`${ED} .circ-part-catalogue`);
  await page.waitDialog('Parts Catalogue');
  await page.waitFor(() => document.querySelectorAll('.dlg-overlay .part-cat-row').length === 4, [], { what: 'its parts listed' });
  assert.deepEqual(await shown(page), [['button_led', 'BTNLEDButton and LED moduleInput · CC-BY-4.0'], ['maj3', 'MAJ3Majority of threeLogic · CC-BY-4.0'],
    ['pot_module', 'POT10KPotentiometer moduleAnalog · CC-BY-4.0'], ['toggle', 'TGL1ToggleSequential · CC-BY-4.0']]);
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-act=project]').disabled), true, 'nothing picked: nothing to add');
  await page.eval(() => { const s = document.querySelector('.dlg-overlay .part-cat-search'); s.value = 'majority'; s.dispatchEvent(new Event('input')); });
  assert.deepEqual((await shown(page)).map(([id]) => id), ['maj3']);
  await page.click('.dlg-overlay .part-cat-row[data-part=maj3]');
  await page.waitFor(() => document.querySelector('.dlg-overlay .part-cat-title')?.textContent === 'MAJ3 — Majority of three', [], { what: 'its info' });
  const info = await page.eval(() => Object.fromEntries([...document.querySelectorAll('.dlg-overlay .part-cat-info tr')].map((r) => [r.querySelector('th').textContent, r.querySelector('td').textContent])));
  assert.deepEqual(info, { Behaviour: 'a truth table of 3 input(s) and 1 output(s), its delay 20 ns', Category: 'Logic', Revision: '1.0', Author: 'Silinx', Licence: 'CC-BY-4.0' });
  await page.dialogButton('Add to Project');
  await page.waitNoDialog();
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/maj3.silinx-part.json"]`), [ED], { what: 'in the project\'s parts' });
  assert.ok((await lines(page)).includes('parts/maj3.silinx-part.json written: MAJ3, Majority of three: a truth table of 3 input(s) and 1 output(s), its delay 20 ns (from the parts catalogue)'));
  // saved to your library
  await page.click(`${ED} .circ-part-catalogue`);
  await page.waitDialog('Parts Catalogue');
  await page.click('.dlg-overlay .part-cat-row[data-part=toggle]');
  await page.waitFor(() => !document.querySelector('.dlg-overlay [data-act=library]').disabled, [], { what: 'toggle read' });
  await page.dialogButton('Save to Your Library');
  await page.waitNoDialog();
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => l.textContent.startsWith('toggle added to your library from the parts catalogue: TGL1, Toggle: a state machine')), [], { what: 'saved to your library' });
  // a part whose bytes are not its index's: refused, said, nothing to add
  await page.eval((u) => { window.__web[u] = window.__web[u].replace('10 kΩ', '20 kΩ'); }, catalogueUrl('parts/pot_module.silinx-part.json'));
  await page.click(`${ED} .circ-part-catalogue`);
  await page.waitDialog('Parts Catalogue');
  await page.click('.dlg-overlay .part-cat-row[data-part=pot_module]');
  await page.waitFor(() => /The catalogue's part pot_module was not read: .*pot_module\.silinx-part\.json's SHA-256 is [0-9a-f]{64}, not the [0-9a-f]{64} it should be: not read\./.test(document.querySelector('#console-log').textContent), [], { what: 'refused' });
  assert.equal(await page.eval(() => document.querySelector('.dlg-overlay [data-act=project]').disabled), true);
  await page.key('Escape');
  await page.waitNoDialog();
  // in Portuguese: its labels, its refusal
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-part-catalogue`).textContent === 'Catálogo de peças…', [ED], { what: 'Portuguese' });
  await page.click(`${ED} .circ-part-catalogue`);
  await page.waitDialog('Catálogo de peças');
  assert.deepEqual(await page.eval(() => [document.querySelector('.dlg-overlay [data-act=project]').textContent, document.querySelector('.dlg-overlay [data-act=library]').textContent, document.querySelector('.dlg-overlay .part-cat-search').placeholder,
    document.querySelector('.dlg-overlay .part-cat-info .hint').textContent]),
  ['Acrescentar ao Projeto', 'Guardar na sua biblioteca', 'Pesquisar: referência, nome, categoria…', 'Escolha uma peça: a sua informação; depois acrescente-a ao projeto ou guarde-a na sua biblioteca.']);
  await page.click('.dlg-overlay .part-cat-row[data-part=pot_module]');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.textContent.startsWith('ERROR: A peça pot_module do catálogo não foi lida: ')).length === 2, [], { what: 'its refusal in Portuguese' });
  await page.key('Escape');
  await page.waitNoDialog();
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  // the pinned commit's files only, the index once
  const asked = await page.eval(() => window.__asked);
  assert.deepEqual(asked, [catalogueUrl('index.json'), catalogueUrl('parts/maj3.silinx-part.json'), catalogueUrl('parts/toggle.silinx-part.json'), catalogueUrl('parts/pot_module.silinx-part.json'), catalogueUrl('parts/pot_module.silinx-part.json')]);
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
