// UI (#7568): a device's row ▸ Properties… shows the bench's Circuit editor with the device selected and its Properties
// panel shown: unfolded when it was folded, opened over the canvas (its ☰ Properties) on a narrow window. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const props = async (page, row) => {
  await page.leftTab('design');
  await page.treeRow('#hier', row, { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Properties…' });
};
const state = (page) => page.eval((ed) => { const r = document.querySelector(ed); return { folded: r.classList.contains('props-folded'), open: r.classList.contains('side-open'), title: r.querySelector('.circ-selection h3')?.textContent ?? null }; }, ED);

uiTest('#7568 a device\'s Properties…: the bench\'s Properties panel unfolded, opened on a narrow window, its fields shown', E, async (page) => {
  await makeProject(env, { name: 'DevProps', template: 'uart-avr' });
  await page.setViewport(1440, 900);
  await page.openProject('DevProps');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => !!document.querySelector(ed), [ED], { what: 'the bench' });
  // folded by its button
  await page.click(`${ED} .asm-side .asm-fold`);
  assert.equal((await state(page)).folded, true);
  await props(page, 'fpga');
  await page.waitFor((ed) => !document.querySelector(ed)?.classList.contains('props-folded'), [ED], { what: 'unfolded' });
  // (its part selected once the bench has laid out, #7623)
  await page.waitFor((ed) => /^F1: /.test(document.querySelector(`${ed} .circ-selection h3`)?.textContent ?? ''), [ED], { what: 'F1\'s properties' });
  // a narrow window: its ☰ Properties closed, then opened by Properties…
  await page.setViewport(900, 800);
  await page.eval((ed) => { const r = document.querySelector(ed); if (r.classList.contains('side-open')) r.querySelector('.circ-props-btn').click(); }, ED);
  assert.equal((await state(page)).open, false);
  await props(page, 'uno');
  await page.waitFor((ed) => document.querySelector(ed)?.classList.contains('side-open'), [ED], { what: 'opened over the canvas' });
  // (its part selected once the bench has laid out, #7623)
  await page.waitFor((ed) => /^M1: /.test(document.querySelector(`${ed} .circ-selection h3`)?.textContent ?? ''), [ED], { what: 'M1\'s properties' });
  await page.setViewport(1440, 900);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
