// UI (#7632, #7630): a multi-device project's bench opened, fresh (no Parts panel thumbnail loaded) and after a refresh
// (uart-two-fpga): its default view, its components, drawn at once (before, the editor took it for drawn and showed its parts: the Parts panel's lazy board
// thumbnails no longer drew the editor again, #7616); there the Cable tool shown (and not in its parts view, which has Wire
// in its place, #8552), its cable deleted and drawn again with it (the sender's UART, then the receiver's). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const comps = (page) => page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2 && document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), [ED], { what: 'its components' });
const pressPart = (page, id) => page.click(`${ED} .circ-canvas [data-id="${id}"]`);   // (a real mouse click: its mousedown closed the menu, #7795, #7799)
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => x.textContent.trim()); }, [], { what: 'the menu' });
const choose = (page, label) => page.click('body > .menu-popup .mi', { text: label });

uiTest('#7632 a two-FPGA bench, fresh and after a refresh: its components drawn, the Cable tool, a cable drawn; its parts: Wire, no Cable', () => env, async (page) => {
  await makeProject(env, { name: 'TwoCable', template: 'uart-two-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('TwoCable');
  // (no Parts panel thumbnail loaded: their observer never told a row is near, #7616; the components drawn all the same)
  await page.eval(() => { window.__io = window.IntersectionObserver; window.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }; });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await comps(page);
  assert.ok(await page.eval((ed) => document.querySelectorAll(`${ed} .circ-lib .circ-pv-wait`).length > 0, ED), 'the board thumbnails not loaded');
  await page.eval(() => { window.IntersectionObserver = window.__io; });
  // after a refresh (the bench open again as the page loads)
  await page.reload();
  await page.waitFor(() => !!window.Silinx.active?.circuitEditor, [], { what: 'the bench again', timeout: 30000 });
  await comps(page);
  // its parts: Wire, no Cable (#8552)
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .circ-cable-tool`).hidden, document.querySelector(`${ed} .circ-cable-tool + .circ-tool`).hidden], ED), [true, false]);
  // its components again: the Cable tool; its cable deleted, then drawn again with it
  await page.click(`${ED} .circ-comp-btn`);
  await comps(page);
  assert.deepEqual(await page.eval((ed) => [document.querySelector(`${ed} .circ-cable-tool`).hidden, document.querySelector(`${ed} .circ-cable-tool + .circ-tool`).hidden], ED), [false, true]);
  await page.eval(() => window.Silinx.active.circuitEditor.fit());
  await page.eval(() => window.Silinx.active.circuitEditor.select({ kind: 'cable', id: 'serial' }));
  await page.key('Delete');
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-canvas [data-id=serial]`), [ED], { what: 'deleted' });
  await page.click(`${ED} .circ-cable-tool`);
  await pressPart(page, 'F1');
  assert.ok((await menu(page)).includes('uart (UART)'));
  await choose(page, 'uart (UART)');
  await pressPart(page, 'F2');
  assert.ok((await menu(page)).includes('uart (UART)'));
  await choose(page, 'uart (UART)');
  await page.waitFor(() => (window.Silinx.active.circuitEditor.getModel().cables ?? []).some((c) => c.a === 'sender.uart' && c.b === 'receiver.uart'), [], { what: 'the cable drawn' });
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
