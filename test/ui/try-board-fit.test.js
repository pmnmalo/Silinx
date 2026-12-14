// UI (#8135: the Board Emulator's #6816 in Try it; on the bench's drawing since #8372): Try it's board fitted to its room,
// as large as fits, the whole board above Try it's panel (fitted once when its panel opens, #8459): blinky-fpga on the
// Nexys2 in a wide and a narrow window; the bench's toolbar's Zoom In / Zoom Out (a zoom of the user's own, kept when the
// window changes) and Zoom to Full View (back to the fit); its zoom figure; Portuguese. No warnings. (Fitted again at every
// change of its room, the console's, the side panel's, the window's, as the old view's: not the bench's, the maintainer's
// decision on #8459.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { tryOwnOnBench, boardArtOf } from './try-device.js';

let env, handle, id = 0;
before(async () => { env = await setupUi(); process.env.SILINX_WORKSPACE = env.server.workspace; ({ handle } = await import('../../server/mcp.js')); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const mcp = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
const D = '.doc:not([hidden])';
/** The board and its canvas: { k (the view's zoom), stat (the zoom figure), inside (the whole board in the canvas, above
 *  Try it's panel), fills (as large as fits: most of the canvas's width or height), aspect }. */
const board = (page, sel) => page.eval((s, d) => {
  const art = document.querySelector(s), svg = art.ownerSVGElement.closest('svg.circuit-editor') ?? art.ownerSVGElement, panel = document.querySelector(`${d} .try-panel`);
  const b = art.getBoundingClientRect(), c = svg.getBoundingClientRect(), p = panel?.getBoundingClientRect();
  const k = +(/scale\(([\d.]+)\)/.exec(document.querySelector(`${d} .circ-world`).getAttribute('transform'))?.[1] ?? NaN);
  return { k, stat: document.querySelector(`${d} .asm-zoom`).textContent, inside: b.left >= c.left - 1 && b.top >= c.top - 1 && b.right <= c.right + 1 && b.bottom <= Math.min(c.bottom, p ? p.top : Infinity) + 1,
    fills: b.width >= 0.8 * c.width || b.height >= 0.8 * (Math.min(c.bottom, p ? p.top : Infinity) - c.top), aspect: +(b.width / b.height).toFixed(2) };
}, sel, D);
const settled = async (page, sel, what, fn = (b) => b.inside && b.fills) => {
  let last;
  for (let k = 0; k < 40; k++) { last = await board(page, sel); if (fn(last)) return last; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const zoom = (title) => `${D} .asm-toolbar button[title^="${title}"]`;

uiTest('#8135 Try it\'s board fitted to its room (wide, narrow), whole above its panel; its zoom, kept when the window changes; Zoom to Full View; Portuguese', E, async (page) => {
  await mcp('new_project_from_example', { name: 'tryfit', example: 'blinky-fpga' });
  await mcp('set_design_properties', { project: 'tryfit', board: 'nexys2' });
  for (const [w, h] of [[1920, 1200], [1100, 900]]) {
    await page.setViewport(w, h);
    await page.openProject('tryfit');
    assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    await settled(page, sel, `${w}×${h}`);
    await page.eval(() => window.Silinx.active.circuitEditor.toggleSim());
    await page.eval(() => window.SilinxApp.closeDoc(window.Silinx.active));
  }
  await page.setViewport(1400, 800);
  await page.openProject('tryfit');
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  const fit = await settled(page, sel, 'fitted');
  assert.equal(fit.stat, `${Math.round(fit.k * 100)}%`);
  // Zoom In twice, Zoom Out once: its own zoom, kept when the window changes; Zoom to Full View: the fit again
  await page.click(zoom('Zoom In')); await page.click(zoom('Zoom In'));
  const z2 = await settled(page, sel, 'zoomed in', (b) => Math.abs(b.k - fit.k * 1.25 * 1.25) < 0.01 && b.stat === `${Math.round(b.k * 100)}%`);
  await page.click(zoom('Zoom Out'));
  const z3 = await settled(page, sel, 'zoomed out', (b) => Math.abs(b.k - z2.k * 0.8) < 0.01);
  await page.setViewport(1300, 760);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await board(page, sel)).k, z3.k, 'its own zoom kept');
  await page.click(zoom('Zoom to Full View'));
  const again = await settled(page, sel, 'fitted again');
  assert.ok(Math.abs(again.aspect - fit.aspect) < 0.02, `aspect ${again.aspect} against ${fit.aspect}`);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => !!document.querySelector(`${d} .asm-toolbar button[title="Ver Tudo (F)"]`), [D], { what: 'Portuguese' });
  assert.equal(await page.eval((d) => [...document.querySelectorAll(`${d} .asm-toolbar button[title]`)].map((b) => b.title).filter((t) => /^(Ampliar|Reduzir|Ver Tudo)/.test(t)).join(' | '), D), 'Ampliar (+) | Reduzir (−) | Ver Tudo (F)');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { timeout: 300000 });
