// UI (#6394, phase 5): a part's link. A project's part's ⋮ ▸ Copy Part Link: its link said in the console (#part=…);
// the link given to the running app: its part shown as text in a dialog (its number, name, behaviour, licence), added
// to your library or to the open project (checked again); a broken link and one whose part the check refuses: said in
// the console, no dialog, nothing kept, nothing run, no request to another host; the hash cleared; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';
import { newCircuit } from '../../core/circuit.js';
import { browserCodec } from '../../core/zip.js';
import { toBase64url } from '../../core/base64.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const MAJ3 = fs.readFileSync(new URL('../fixtures/parts/maj3.silinx-part.json', import.meta.url), 'utf8');
const packed = async (text) => toBase64url(new Uint8Array(await browserCodec().deflate(new TextEncoder().encode(text))));

uiTest('#6394 a part\'s link: copied from the Parts panel, given to the running app, its part shown and added; broken and hostile links refused; Portuguese', E, async (page) => {
  const m = newCircuit('pl', 'vhdl');
  await makeProject(env, { name: 'PartLink', top: '', files: { 'xc3s250e/src/pl.circ.json': JSON.stringify(m, null, 2), 'parts/maj3.silinx-part.json': MAJ3 } });
  await makeProject(env, { name: 'PartLink2', top: '', files: { 'xc3s250e/src/pl.circ.json': JSON.stringify(m, null, 2) } });
  await page.setViewport(1440, 900);
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  await page.openProject('PartLink');
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/pl.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/maj3.silinx-part.json"]`), [ED], { what: 'the part in the panel' });
  // ⋮ ▸ Copy Part Link
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="parts/maj3.silinx-part.json"] + .circ-pkg-more`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="parts/maj3.silinx-part.json"] + .circ-pkg-more`);
  await page.eval(() => [...document.querySelectorAll('.menu-popup .mi')].find((x) => x.textContent.includes('Copy Part Link')).click());
  await page.waitConsole(/^The link of the part maj3 \(MAJ3\), copied: http:\/\/[^\s#]+#part=[A-Za-z0-9_-]+$/m);
  const link = (/copied: (\S+)/.exec(await page.eval(() => window.__console())) ?? [])[1];
  // another project open: the link given to the app (pasted in the address)
  await page.openProject('PartLink2');
  await page.waitFor(() => window.Silinx.linksWatched, [], { what: 'the links watched' });
  await page.eval((h) => { location.hash = h; }, link.slice(link.indexOf('#')));
  await page.waitDialog('A Part from a Link');
  const shown = await page.eval(() => [...document.querySelectorAll('.dlg-overlay .part-link-info tr')].map((r) => [r.querySelector('th').textContent, r.querySelector('td').textContent]));
  assert.deepEqual(shown, [['Part number', 'MAJ3'], ['Name', 'Majority of three'], ['Behaviour', 'a truth table of 3 input(s) and 1 output(s), its delay 20 ns'],
    ['Description', 'High when two or more of its three inputs are high'], ['Author', 'Silinx'], ['Licence', 'CC-BY-4.0']]);
  assert.equal(await page.eval(() => location.hash), '', 'the hash cleared');
  await page.dialogButton('Add to the Project');
  await page.waitNoDialog();
  await page.waitConsole(/^parts\/maj3\.silinx-part\.json written: MAJ3, Majority of three: .* \(from a link\)$/m);
  assert.equal(await readWs(env, 'PartLink2', 'parts/maj3.silinx-part.json'), MAJ3);
  // again, into your library
  await page.eval((h) => { location.hash = h; }, link.slice(link.indexOf('#')));
  await page.waitDialog('A Part from a Link');
  await page.dialogButton('Add to Your Library');
  await page.waitNoDialog();
  await page.waitConsole(/^maj3 added to your library from a link: MAJ3, Majority of three: /m);
  assert.equal(JSON.parse(await page.eval(() => localStorage.getItem('silinx.parts.library'))).maj3, MAJ3);
  // a broken link and a hostile one: said, no dialog, nothing run
  await page.eval(() => { location.hash = '#part=AAAA'; });
  await page.waitFor(() => /Open a part's link: the part in the link does not decode/.test(window.__console()), [], { what: 'the broken link said' });
  const evil = await packed(MAJ3.replace('"name": "Majority of three"', '"name": "<img src=x onerror=\\"window.__pwned = 1\\">"').replace('"behaviour": {', '"drawing": "<svg xmlns=\\"http://www.w3.org/2000/svg\\" onload=\\"window.__pwned = 1\\"/>",\n  "behaviour": {'));
  await page.eval((h) => { location.hash = h; }, `#part=${evil}`);
  await page.waitFor(() => /Open a part's link: the part in the link is refused: "drawing": <svg> has an attribute onload/.test(window.__console()), [], { what: 'the hostile link refused' });
  assert.equal(await page.eval(() => document.querySelectorAll('.dlg-overlay').length), 0);
  assert.equal(await page.eval(() => window.__pwned ?? null), null);
  const out = await page.eval(() => performance.getEntriesByType('resource').map((e) => e.name).filter((u) => !u.startsWith(location.origin) && !u.startsWith('data:') && !u.startsWith('blob:')));
  assert.deepEqual(out, []);
  // at start-up: the page loaded with the link, its part offered once the app is up
  await page.eval((h) => history.replaceState(null, '', h), link.slice(link.indexOf('#')));   // (no hashchange: the page's load reads it)
  await page.reload();
  await page.waitDialog('A Part from a Link');
  await page.dialogButton('Cancel');
  await page.waitConsole(/^Open a part's link: cancelled\.$/m);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.eval((h) => { location.hash = h; }, link.slice(link.indexOf('#')));
  await page.waitDialog('Uma peça de uma ligação');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay .dlg-buttons button')].map((b) => b.textContent)), ['Acrescentar à sua biblioteca', 'Acrescentar ao projeto', 'Cancelar']);
  await page.dialogButton('Cancelar');
  await page.waitNoDialog();
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  await page.eval(() => localStorage.removeItem('silinx.parts.library'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 180000 });
