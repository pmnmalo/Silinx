// UI (#9591): a build started from the Implementation tab with the bench open leaves that tab in front, with its marks: Build
// All (the bench in front, then behind the Uno's program) and a processor's Build that writes the bench (its firmware set),
// each opening the bench again; no other tab in front even for a moment. The bench's document's tab chosen by the user brings the Design
// tab forward, as before (#8840). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const run = (page, label, node) => page.eval((l, n) => {
  const rows = [...document.querySelectorAll('#procs .row')], name = (r) => r.querySelector('.lbl').textContent;
  const from = n ? rows.findIndex((r) => name(r) === n) : 0;
  rows.slice(from).find((r) => name(r) === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
}, label, node ?? null);
// the side panel's tabs in front since the last look, and the bench's document (a new one once it is opened again)
const watch = (page) => page.eval(() => {
  const left = document.getElementById('left');
  window.__pages = [left.dataset.page];
  window.__bench = window.SilinxApp.findDoc('circ:bench.circ.json');
  window.__eye?.disconnect();
  window.__eye = new MutationObserver(() => window.__pages.push(left.dataset.page));
  window.__eye.observe(left, { attributes: true, attributeFilter: ['data-page'] });
});
const reopened = (page, what) => page.waitFor(() => {
  const d = window.SilinxApp.findDoc('circ:bench.circ.json');
  return d && d !== window.__bench && !document.documentElement.hasAttribute('data-reopening') && !document.querySelector('#procs .status[data-status="running"]');
}, [], { what: `the bench opened again after ${what}`, timeout: 180000 });
const seen = async (page) => { await new Promise((r) => setTimeout(r, 300)); return page.eval(() => [...new Set(window.__pages)]); };

uiTest('#9591 Build All and a processor\'s Build keep the Implementation tab in front, the bench opened again; its document chosen brings Design', E, async (page) => {
  await makeProject(env, { name: 'KeepTab', template: 'uart-avr' });
  await page.openProject('KeepTab');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => !!window.SilinxApp.findDoc('circ:bench.circ.json')?.circuitEditor, [], { what: 'the bench open' });
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .row')].some((r) => /^uno: not built/.test(r.title)), [], { what: 'the plan' });
  // the Uno's Build, the bench in front
  await watch(page);
  await run(page, 'Build', 'uno');
  await reopened(page, 'the Uno\'s Build');
  assert.deepEqual(await seen(page), ['impl']);
  assert.equal(await page.eval(() => window.Silinx.active.id), 'circ:bench.circ.json');
  // Build All, the bench behind the Uno's program
  await page.eval(() => window.SilinxApp.openFile('uno/hello.asm'));
  await page.implementation();
  await watch(page);
  await run(page, 'Build All');
  await reopened(page, 'Build All');
  assert.deepEqual(await seen(page), ['impl']);
  assert.equal(await page.eval(() => window.Silinx.active.id), 'file:uno/hello.asm');
  await page.waitFor(() => ['fpga', 'uno'].every((id) => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === id)?.querySelector('.status')?.dataset.status === 'ok'), [], { what: 'both marked up to date' });
  // the bench's document chosen by the user: Design, as before
  const at = await page.eval(() => [...document.querySelectorAll('#doc-tabs .tab')].indexOf(window.SilinxApp.findDoc('circ:bench.circ.json').tab));
  await page.click('#doc-tabs .tab', { index: at });
  await page.waitFor(() => document.getElementById('left').dataset.page === 'design', [], { what: 'the Design tab for the bench chosen' });
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
}, { timeout: 300000 });
