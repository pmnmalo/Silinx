// UI (#7834): a project started as Circuit (no device) with two Arduino Unos placed on its bench is what its bench holds
// (#6906, #7925): its System made from them, the Design pane's rows the two Unos, and the bench's Components view and its
// Cable tool shown (circuit-cables-ui.js ctx: a bench with a System), as a Multi-device start's. No error.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, ED, fx, fy);

uiTest('#7834 a Circuit-start project with two Unos on its bench: its devices in the Design pane, the Components view and the Cable tool shown', () => env, async (page) => {
  // (Circuit: start 'circuit', a design project's kind, core/project-start.js)
  await makeProject(env, { name: 'CircUnos', start: 'circuit' });
  await page.setViewport(1440, 900);
  await page.openProject('CircUnos');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  // (no device yet: no Components view, no Cable tool)
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).parentElement.hidden, ED), true, 'no Components before');
  for (const [fx, n] of [[0.1, 'uno'], [0.5, 'uno2']]) {
    await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
    await page.click(await at(page, fx, 0.4));
    await page.waitFor((l) => [...document.querySelectorAll('#hier .row .lbl')].some((x) => x.textContent.trim() === l), [n], { what: `${n} in the Design pane` });
  }
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-comp-btn`).parentElement.hidden, [ED], { what: 'the Components view offered' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its two boards as components' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`).hidden, ED), false, 'the Cable tool shown');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^ERROR/.test(l))), []);
});
