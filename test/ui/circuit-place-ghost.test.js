// UI (#9081): the Circuit editor's placing preview (a part drawn grey under the pointer, its label "?") gone once the part is
// placed, a wire's draft once the tool is changed. A multi-device bench: an Arduino Uno and an ESP32-DevKitC placed, the ESP32
// deleted: no grey ESP32 left where it was; the Wire tool's first segment, then Select: no draft left. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
const at = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, ED, fx, fy);
const ghosts = (page) => page.eval((ed) => document.querySelectorAll(`${ed} .circ-ghost`).length, ED);
const parts = (page) => page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.map((p) => p.type));
// a board picked in the Parts panel, the pointer moved over the canvas (its preview drawn), then a click there: placed
async function place(page, type, fx, fy) {
  const n = (await parts(page)).length;
  await page.click(`${ED} .circ-lib-part[data-part="${type}"]`);
  const p = await at(page, fx, fy);
  await page.mouse('mouseMoved', p.x - 20, p.y);
  await page.mouse('mouseMoved', p.x, p.y);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-ghost`), [ED], { what: `${type}'s preview` });
  await page.click(p);
  await page.waitFor((k) => window.Silinx.active.circuitEditor.getModel().parts.length === k + 1, [n], { what: `${type} placed` });
}

uiTest('#9081 Circuit editor: a placed board\'s grey preview gone, nothing left of it once deleted; a wire\'s draft gone with its tool', E, async (page) => {
  await makeProject(env, { name: 'PlaceGhost', start: 'multi' });
  await page.setViewport(1440, 900);
  await page.openProject('PlaceGhost');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="esp32-devkitc"]`), [ED], { what: 'the bench open' });
  await place(page, 'arduino-uno', 0.3, 0.3);
  assert.equal(await ghosts(page), 0, 'no preview left once the Uno is placed');
  await place(page, 'esp32-devkitc', 0.6, 0.7);
  assert.equal(await ghosts(page), 0, 'no preview left once the ESP32 is placed');
  // the ESP32 selected and deleted (no sources in its folder: the editor's own Delete): nothing of it drawn
  const id = await page.eval(() => window.Silinx.active.circuitEditor.getModel().parts.find((p) => p.type === 'esp32-devkitc').id);
  await page.click(`${ED} .circ-canvas [data-id="${id}"]`);
  await page.key('Delete');
  await page.waitFor(() => !window.Silinx.active.circuitEditor.getModel().parts.some((p) => p.type === 'esp32-devkitc'), [], { what: 'the ESP32 deleted' });
  assert.deepEqual(await parts(page), ['arduino-uno']);
  assert.equal(await page.eval((ed, i) => document.querySelectorAll(`${ed} .circ-canvas [data-id="${i}"]`).length, ED, id), 0);
  assert.equal(await ghosts(page), 0, 'no grey ESP32 left on the bench');
  // the Wire tool: a first segment to an empty point (its draft drawn), then Select: no draft left
  await page.click(`${ED} .circ-tool`, { text: 'Wire' });
  for (const [x, y] of [[0.1, 0.8], [0.2, 0.9]]) await page.click(await at(page, x, y));
  await page.waitFor((ed) => document.querySelector(`${ed} path.circ-draft`), [ED], { what: 'the draft' });
  await page.click(`${ED} [data-act=select]`);
  assert.equal(await page.eval((ed) => document.querySelectorAll(`${ed} path.circ-draft`).length, ED), 0, 'no draft left');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
