// UI (#6816): the Board Emulator's board fitted to its frame, as large as fits and as small as needed, its aspect kept:
// blinky-fpga on the Nexys2 (its LEDs and display were cut at the bottom at the old 0.7) in a wide, a short and a narrow
// window; fitted again when the console is made taller, closed, and the side panel folded; the toolbar's Zoom In /
// Zoom Out (a zoom of the user's own, kept when the window changes) and Zoom to Fit (back to the fit); the status
// line's zoom; the Properties panel scrolled to its oscilloscope's bottom; Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { openBoardEmulator } from './board-emulator.js';

let env, handle, id = 0;
before(async () => { env = await setupUi(); process.env.SILINX_WORKSPACE = env.server.workspace; ({ handle } = await import('../../server/mcp.js')); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const mcp = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
const EMU = '.doc:not([hidden]) .emu';

/** The board and its frame: { zoom, stat, inside (the whole board in the frame), fills (its width or its height the
 *  frame's, within 3 %), aspect (its picture's width over height) }. */
const board = (page) => page.eval((e) => {
  const emu = document.querySelector(e), wrap = emu.querySelector('.emu-board-wrap'), main = emu.querySelector('.emu-main');
  const b = wrap.getBoundingClientRect(), m = main.getBoundingClientRect();
  const room = { w: m.width - 24 - 16, h: m.height - 24 };
  return { zoom: Number(wrap.style.zoom), stat: emu.querySelector('.emu-zoom-stat').textContent, inside: b.bottom <= m.bottom + 1 && b.right <= m.right + 1,
    fills: b.width >= 0.97 * room.w || b.height >= 0.97 * room.h, aspect: +(b.width / b.height).toFixed(2) };
}, EMU);
const settled = async (page, what, fn = (b) => b.inside && b.fills) => {
  let last;
  await page.waitFor(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; }, []);
  for (let k = 0; k < 40; k++) { last = await board(page); if (fn(last)) return last; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const click = (page, sel) => page.eval((s) => document.querySelector(s).click(), sel);

uiTest('#6816 the emulator\'s board fitted to its frame (wide, short, narrow), refitted (the console, the side panel); its zoom; the Properties scrolled; Portuguese', E, async (page) => {
  await mcp('new_project_from_example', { name: 'fit', example: 'blinky-fpga' });
  await mcp('set_design_properties', { project: 'fit', board: 'nexys2' });
  await page.setViewport(1400, 800);
  await page.openProject('fit');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.setView('impl');
  await page.treeRow('#hier', 'top');
  await openBoardEmulator(page);
  await page.waitFor(() => window.Silinx.active?.id === 'emulator' && window.Silinx.active.view?.outputs, [], { what: 'the emulator', timeout: 120000 });
  // a short frame (Pedro's, the console open): the whole board in it, below the old 0.7
  const short = await settled(page, 'short');
  assert.ok(short.zoom < 0.7, JSON.stringify(short));
  assert.match(short.stat, /^Zoom \d+ % \(fit\)$/);
  const aspect = short.aspect;
  // wide: larger; narrow: smaller; the aspect kept
  await page.setViewport(1920, 1200);
  const wide = await settled(page, 'wide', (b) => b.inside && b.fills && b.zoom > short.zoom);
  await page.setViewport(1000, 900);
  const narrow = await settled(page, 'narrow', (b) => b.inside && b.fills && b.zoom < wide.zoom);
  for (const b of [wide, narrow]) assert.ok(Math.abs(b.aspect - aspect) < 0.02, `aspect ${b.aspect} against ${aspect}`);
  // the console taller, then closed: fitted again
  await page.setViewport(1400, 800);
  const before = await settled(page, 'again');
  await page.eval(() => { document.getElementById('console-wrap').style.height = '320px'; });
  const taller = await settled(page, 'the console taller', (b) => b.inside && b.fills && b.zoom < before.zoom);
  await page.eval(() => { const c = document.getElementById('console-wrap'); c.style.height = ''; c.style.display = 'none'; });
  const closed = await settled(page, 'the console closed', (b) => b.inside && b.fills && b.zoom > taller.zoom);
  await page.eval(() => { document.getElementById('console-wrap').style.display = ''; });
  const back = await settled(page, 'the console back', (b) => b.inside && b.fills && b.zoom < closed.zoom);
  // the side panel folded in a tall window (its width deciding): more room, larger
  await page.setViewport(1300, 1200);
  const open = await settled(page, 'tall', (b) => b.inside && b.fills && b.zoom > back.zoom);
  await click(page, `${EMU} .emu-side .asm-fold`);
  await settled(page, 'the side panel folded', (b) => b.inside && b.zoom > open.zoom);
  await click(page, `${EMU} .emu-side .asm-fold`);
  const fit = await settled(page, 'the side panel unfolded', (b) => b.inside && b.fills && b.zoom === open.zoom);
  // Zoom In twice, Zoom Out once: its own zoom, kept when the window changes; Zoom to Fit: the fit again
  const titles = await page.eval((e) => [...document.querySelectorAll(`${e} .emu-bar .emu-zoom`)].map((b) => b.title), EMU);
  assert.deepEqual(titles, ['Zoom In', 'Zoom Out', 'Zoom to Fit: the whole board in the window']);
  await click(page, `${EMU} .emu-zin`); await click(page, `${EMU} .emu-zin`);
  const z2 = Math.min(3, Math.round(100 * Math.round(100 * fit.zoom * 1.25) / 100 * 1.25) / 100);
  await settled(page, 'zoomed in', (b) => b.zoom === z2 && b.stat === `Zoom ${Math.round(z2 * 100)} %`);
  await click(page, `${EMU} .emu-zout`);
  const z3 = Math.round(100 * z2 / 1.25) / 100;
  await settled(page, 'zoomed out', (b) => b.zoom === z3);
  await page.setViewport(1300, 760);
  await new Promise((r) => setTimeout(r, 300));
  assert.equal((await board(page)).zoom, z3, 'its own zoom kept');
  await click(page, `${EMU} .emu-fit`);
  await settled(page, 'fitted again', (b) => b.inside && b.fills && /\(fit\)$/.test(b.stat));
  // the Properties panel: scrolled to its end, the oscilloscope whole
  assert.ok(await page.eval((e) => {
    const side = document.querySelector(`${e} .emu-side`); side.scrollTop = side.scrollHeight;
    return getComputedStyle(side).overflowY === 'auto' && side.querySelector('.emu-scope-svg').getBoundingClientRect().bottom <= side.getBoundingClientRect().bottom + 1;
  }, EMU), 'the scope reached');
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((e) => document.querySelector(`${e} .emu-fit`)?.title === 'Ajustar: a placa inteira na janela', [EMU], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((e) => [...document.querySelectorAll(`${e} .emu-bar .emu-zoom`)].map((b) => b.title), EMU), ['Ampliar', 'Reduzir', 'Ajustar: a placa inteira na janela']);
  await page.setViewport(1350, 780);
  await page.waitFor((e) => /^Zoom \d+ % \(ajustado\)$/.test(document.querySelector(`${e} .emu-zoom-stat`).textContent), [EMU], { what: 'the zoom in Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 300000 });
