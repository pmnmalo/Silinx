// UI (#7632, #7630): a multi-device project's bench opened, fresh (no Parts panel thumbnail loaded) and after a refresh
// (uart-two-fpga): its default view, its components, drawn at once (before, the editor took it for drawn and showed its parts: the Parts panel's lazy board
// thumbnails no longer drew the editor again, #7616); flipped to its parts, the Cable tool shown, its cable deleted and
// drawn again with it (the sender's UART, then the receiver's). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const comps = (page) => page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-components .circ-comp`).length === 2 && document.querySelector(`${ed} .circ-comp-btn`).classList.contains('active'), [ED], { what: 'its components' });
const pressPart = (page, id) => page.eval((ed, i) => { const g = document.querySelector(`${ed} .circ-canvas [data-id="${i}"]`), r = g.getBoundingClientRect(); g.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 })); }, ED, id);
const menu = (page) => page.waitFor(() => { const m = document.querySelector('body > .menu-popup'); return m && [...m.querySelectorAll('.mi')].map((x) => x.textContent.trim()); }, [], { what: 'the menu' });
const choose = (page, label) => page.eval((l) => [...document.querySelectorAll('body > .menu-popup .mi')].find((x) => x.textContent.trim() === l).click(), label);

uiTest('#7632 a two-FPGA bench, fresh and after a refresh: its components drawn; its parts: the Cable tool, a cable drawn', () => env, async (page) => {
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
  // its parts: the Cable tool
  await page.click(`${ED} .circ-comp-btn`);
  await page.waitFor((ed) => !document.querySelector(`${ed} .circ-components`) && document.querySelector(`${ed} .circ-canvas [data-id=F1]`), [ED], { what: 'its parts' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-cable-tool`)?.hidden, ED), false);
  // its cable deleted, then drawn again with the Cable tool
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
