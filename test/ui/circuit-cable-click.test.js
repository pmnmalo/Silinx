// UI (#7795): the Cable tool with a real mouse (pressed, released, clicked: not a pointerdown dispatched alone). A new
// multi-device project's bench, two Arduino Unos placed on it; the Cable tool's click on a board opens the menu of its
// interfaces, which stays open (the press's mousedown closed it as it opened); Serial chosen, the other board clicked,
// its Serial chosen: the cable drawn. In the parts view, then again in the component view (the cable deleted first).
// No warnings. A board pressed while its placement is still being saved (#7867): its menu once it is.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l)));
// the canvas's point at its fractions (fx, fy)
const at = (page, fx, fy) => page.eval((ed, x, y) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + r.width * x, y: r.top + r.height * y }; }, ED, fx, fy);
// the menu open now and still a moment later (two frames: the press's events all past)
const menuStays = (page) => page.eval(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok([...document.querySelectorAll('body > .menu-popup .mi')].map((x) => x.textContent.trim()))))));
// a board clicked with the Cable tool, its interface chosen in its menu: both with the mouse
async function cableEnd(page, id) {
  await page.click(`${ED} .circ-canvas [data-id="${id}"]`);
  assert.deepEqual(await menuStays(page), ['Serial (UART)'], `${id}'s menu stays open`);
  await page.click('body > .menu-popup .mi', { text: 'Serial (UART)' });
}
const cabled = (page) => page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).some((c) => c.a === 'uno.Serial' && c.b === 'uno2.Serial'), [], { what: 'the cable drawn' });

uiTest('#7795 the Cable tool with the mouse: a board\'s menu stays open, an interface chosen, the other board: the cable drawn, in the parts view and the component view', () => env, async (page) => {
  await makeProject(env, { name: 'CableClick', kind: 'system' });
  await page.setViewport(1440, 900);
  await page.openProject('CableClick');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  for (const [fx, n] of [[0.3, 'uno'], [0.75, 'uno2']]) {
    await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
    await page.click(await at(page, fx, 0.4));
    await page.waitFor((l) => [...document.querySelectorAll('#hier .row .lbl')].some((x) => x.textContent.trim() === l), [n], { what: `${n} in the Design pane` });
  }
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  // the parts view
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelector(`${ed} .circ-canvas [data-id=A2]`), [ED], { what: 'its parts' });
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, 'A1');
  await page.waitConsole(/Cable: from uno\.Serial; now click the other board/);
  await cableEnd(page, 'A2');
  await cabled(page);
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=c1] .circ-cable-label`)?.textContent === 'c1 · UART · 9600 8N1', [ED], { what: 'the cable' });
  // the component view: the cable deleted, then drawn again
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'c1' }));
  await page.key('Delete');
  await page.waitFor(() => !(window.Silinx.active.circuitEditor.getModel().cables ?? []).length, [], { what: 'the cable deleted' });
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2, [ED], { what: 'its components' });
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, 'A1');
  await cableEnd(page, 'A2');
  await cabled(page);
  // (each Uno joined nothing until the cable: the circuit's warnings, none now)
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });

uiTest('#7867 a board pressed with the Cable tool while its placement is still being saved: its menu once it is, not "no board of the bench"', () => env, async (page) => {
  await makeProject(env, { name: 'CableSaving', kind: 'system' });
  await page.setViewport(1440, 900);
  await page.openProject('CableSaving');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas`), [ED], { what: 'the bench open' });
  await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
  await page.click(await at(page, 0.3, 0.4));
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((x) => x.textContent.trim() === 'uno'), [], { what: 'uno in the Design pane' });
  // (the second board's save slow, as on a busy machine: its node not the project's yet when it is pressed)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const write = api.writeFile;
    api.writeFile = async (...a) => { await new Promise((r) => setTimeout(r, 1500)); api.writeFile = write; return write(...a); };
  });
  await page.click(`${ED} .circ-lib-part[data-part="arduino-uno"]`);
  await page.click(await at(page, 0.75, 0.4));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-canvas [data-id=A2]`), [ED], { what: 'the second board' });
  if (await page.eval((ed) => document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), ED)) await page.click(`${ED} .circ-comp-btn`);
  await page.click(`${ED} .circ-cable-tool`);
  await cableEnd(page, 'A1');
  await page.click(`${ED} .circ-canvas [data-id="A2"]`);
  await page.waitFor(() => document.querySelector('body > .menu-popup'), [], { what: 'its menu, once its node is saved', timeout: 15000 });
  assert.deepEqual(await menuStays(page), ['Serial (UART)']);
  await page.click('body > .menu-popup .mi', { text: 'Serial (UART)' });
  await cabled(page);
  assert.deepEqual(await problems(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 180000 });
