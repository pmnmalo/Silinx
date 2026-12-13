// UI (#8135: the Board Emulator's #6816 in Try it): Try it's board fitted to its frame, as large as fits and as small as
// needed, its aspect kept: blinky-fpga on the Nexys2 in a wide, a short and a narrow window; fitted again when the
// console is made taller, closed, and its side panel folded; the toolbar's Zoom In / Zoom Out (a zoom of the user's own,
// kept when the window changes) and Zoom to Fit (back to the fit); the status line's zoom; Portuguese. No warnings.
// (The Board Emulator's own test, test/ui/emu-board-fit.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env, handle, id = 0;
before(async () => { env = await setupUi(); process.env.SILINX_WORKSPACE = env.server.workspace; ({ handle } = await import('../../server/mcp.js')); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const mcp = async (name, args) => { const r = (await handle({ jsonrpc: '2.0', id: ++id, method: 'tools/call', params: { name, arguments: args } })).result; assert.equal(r.isError, false, r.content[0].text); return r; };
const EMU = '.doc:not([hidden]) .sys-emu';

/** The board and its frame: { zoom, stat, inside (the whole board in the frame), fills (as large as fits, the fit's own
 *  rule: its room the frame's outer size, which a scrollbar does not change, less a scrollbar's room; the board with its
 *  padding one hundredth larger would not fit it), aspect (its picture's width over height), why (what was measured) }. */
const board = (page) => page.eval((e) => {
  const emu = document.querySelector(e), wrap = emu.querySelector('.sys-emu-boards'), main = emu.querySelector('.sys-emu-main');
  const b = wrap.querySelector('.sys-emu-board').getBoundingClientRect(), m = main.getBoundingClientRect(), z = Number(wrap.style.zoom);
  const room = { w: main.offsetWidth - 16, h: main.offsetHeight }, next = (z + 0.01) / z;
  return { zoom: z, stat: emu.querySelector('.emu-zoom-stat')?.textContent ?? '', inside: b.bottom <= m.bottom + 1 && b.right <= m.right + 1,
    fills: (b.width + 24 * z) * next > 0.99 * room.w || (b.height + 24 * z) * next > 0.99 * room.h, aspect: +(b.width / b.height).toFixed(2),
    // (what was measured, for a failure's message: the frame, its scrollbars, the boards' children, the zoom that fills)
    why: { frame: [main.clientWidth, main.clientHeight, Math.round(m.width), Math.round(m.height)], bars: [main.offsetWidth - main.clientWidth, main.offsetHeight - main.clientHeight],
      kids: [...wrap.children].map((k) => [k.className, k.offsetWidth, k.offsetHeight]), board: [Math.round(b.width), Math.round(b.height)],
      wrap: [wrap.offsetWidth, wrap.offsetHeight, wrap.scrollWidth], viewport: [innerWidth, innerHeight],
      fill: +Math.min(room.w / ((b.width / z) + 24), room.h / ((b.height / z) + 24)).toFixed(3) } };
}, EMU);
const settled = async (page, what, fn = (b) => b.inside && b.fills) => {
  let last;
  await page.waitFor(async () => { await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return true; }, []);
  for (let k = 0; k < 40; k++) { last = await board(page); if (fn(last)) return last; await new Promise((r) => setTimeout(r, 100)); }
  assert.fail(`${what}: ${JSON.stringify(last)}`);
};
const click = (page, sel) => page.eval((s) => document.querySelector(s).click(), sel);

uiTest('#8135 Try it\'s board fitted to its frame (wide, short, narrow), refitted (the console, the side panel); its zoom; Portuguese', E, async (page) => {
  await mcp('new_project_from_example', { name: 'tryfit', example: 'blinky-fpga' });
  await mcp('set_design_properties', { project: 'tryfit', board: 'nexys2' });
  await page.setViewport(1400, 800);
  await page.openProject('tryfit');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  // (scrollbars that take room, as on Linux and Windows: macOS's overlay ones hid a fit that a scrollbar of its own made shrink)
  await page.eval(() => { const c = new CSSStyleSheet(); c.replaceSync('::-webkit-scrollbar { width: 15px; height: 15px; background: #ddd; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, c]; });
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .sys-emu-board`) && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it\'s board', timeout: 120000 });
  // a short frame (the console open): the whole board in it
  const short = await settled(page, 'short', (b) => b.inside && b.fills && /^Zoom \d+ % \(fit\)$/.test(b.stat));
  assert.ok(short.zoom < 1, JSON.stringify(short));
  const aspect = short.aspect;
  // wide: larger; narrow: smaller; the aspect kept
  await page.setViewport(1920, 1200);
  const wide = await settled(page, 'wide', (b) => b.inside && b.fills && b.zoom > short.zoom);
  await page.setViewport(1100, 900);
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
  // its side panel folded in a tall window (its width deciding): more room, larger
  await page.setViewport(1300, 1200);
  const open = await settled(page, 'tall', (b) => b.inside && b.fills && b.zoom > back.zoom);
  await click(page, `${EMU} .asm-side .asm-fold`);
  await settled(page, 'the side panel folded', (b) => b.inside && b.zoom > open.zoom);
  await click(page, `${EMU} .asm-side .asm-fold`);
  const fit = await settled(page, 'the side panel unfolded', (b) => b.inside && b.fills && b.zoom === open.zoom);
  // Zoom In twice, Zoom Out once: its own zoom, kept when the window changes; Zoom to Fit: the fit again
  const titles = await page.eval((e) => [...document.querySelectorAll(`${e} .asm-toolbar .emu-zoom`)].map((b) => b.title), EMU);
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
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((e) => document.querySelector(`${e} .emu-fit`)?.title === 'Ajustar: a placa inteira na janela', [EMU], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((e) => [...document.querySelectorAll(`${e} .asm-toolbar .emu-zoom`)].map((b) => b.title), EMU), ['Ampliar', 'Reduzir', 'Ajustar: a placa inteira na janela']);
  await page.setViewport(1350, 780);
  await page.waitFor((e) => /^Zoom \d+ % \(ajustado\)$/.test(document.querySelector(`${e} .emu-zoom-stat`)?.textContent), [EMU], { what: 'the zoom in Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
}, { timeout: 300000 });
