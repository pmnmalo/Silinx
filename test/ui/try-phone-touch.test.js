// UI (#8135: the Board Emulator's #5121 in Try it): Try it's board on a phone (375 × 812 and 430 × 932, with touch): the
// board fitted to the width (no sideways scroll), its switches and buttons repeated under it, 44 px at least (at their
// own size under the zoomed board), in the board's order, each with its name and the design's bit it drives: a tap
// toggles the board's switch (the design's LEDs follow: SW2 then SW0, a prime), a finger held on a button holds the board's button down until
// it is lifted. At 768 px (a tablet) no strip. In Portuguese. No warnings.
// (The Board Emulator's own test, test/ui/phone-emu.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const EMU = '.doc:not([hidden]) .sys-emu';

const box = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; }, sel);
// the strip's buttons: [name, bit] and their least width and height
const strip = (page) => page.eval((e) => {
  const bs = [...document.querySelectorAll(`${e} .emu-touch button`)].filter((b) => b.getClientRects().length);
  return { parts: bs.map((b) => [b.querySelector('.res').textContent, b.querySelector('.bit').textContent]),
    least: bs.length ? Math.min(...bs.flatMap((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; })) : 0 };
}, EMU);
// the board's switch or button `i` and the strip's: on or not, aria-pressed; the board's LEDs lit (their glow, ledLook)
const onOff = (page, i) => page.eval((e, k) => {
  const parts = [...document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) :is(.emu-sw, .emu-btn)`)], touch = [...document.querySelectorAll(`${e} .emu-touch button`)];
  return [parts[k].classList.contains('on'), touch[k].classList.contains('on'), touch[k].getAttribute('aria-pressed')];
}, EMU, i);
const leds = (page) => page.eval((e) => [...document.querySelectorAll(`${e} .emu-led`)].map((l) => (l.style.boxShadow && l.style.boxShadow !== 'none' ? 1 : 0)).join(''), EMU);
async function tryIt(page) {
  await page.eval(async () => (await import('/js/try-it.js')).tryProject({ emu: true }));
  await page.waitFor((e) => document.querySelector(`${e} .sys-emu-boards`)?.style.zoom && window.Silinx.active?.emulator?.state()?.running, [EMU], { what: 'Try it\'s board, fitted', timeout: 120000 });
}
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// the gates example on the Basys2: SW3 … SW0 drive sw<3> … sw<0>, the rest not connected
const GATES = [...[7, 6, 5, 4].map((k) => [`SW${k}`, '—']), ...[3, 2, 1, 0].map((k) => [`SW${k}`, `sw<${k}>`]), ...[3, 2, 1, 0].map((k) => [`BTN${k}`, '—'])];

for (const [w, h] of [[375, 812], [430, 932]]) {
  uiTest(`#8135 phone ${w}×${h}: Try it's board fitted to the width, its switches and buttons under it by touch`, E, async (page) => {
    await page.setViewport(w, h);
    await makeProject(env, { name: `PhoneTry_${w}`, template: 'gates-fpga' });
    await page.openProject(`PhoneTry_${w}`);
    await tryIt(page);
    assert.equal(await page.eval(() => document.documentElement.dataset.pane), 'doc');
    // the board: the width of the board's area, nothing scrolling sideways
    const main = await box(page, `${EMU} .sys-emu-main`), board = await box(page, `${EMU} :is(.emu-board-wrap, .emu-board)`);
    assert.ok(board.x >= main.x && board.right <= main.right && board.w >= 0.7 * main.w, JSON.stringify({ main, board }));
    assert.deepEqual(await page.eval((e) => { const m = document.querySelector(`${e} .sys-emu-main`); return [m.scrollWidth <= m.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth]; }, EMU), [true, true]);
    // the strip: every switch and button, in the board's order, its name and bit, a finger's size
    const s = await strip(page);
    assert.deepEqual(s.parts, GATES);
    assert.ok(s.least >= 44, `the strip's buttons ${s.least} px`);
    // SW2 (the sixth) tapped first (the design's primes need it), then SW0 (the eighth): the board's switch on, the
    // design's LEDs change (a prime, 0b0101); again: off, as they were
    await page.tap(`${EMU} .emu-touch button:nth-child(6)`);
    await page.waitFor((e) => document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) .emu-sw`)[5].classList.contains('on'), [EMU], { what: 'SW2 on' });
    await new Promise((r) => setTimeout(r, 300));
    const sw0 = `${EMU} .emu-touch button:nth-child(8)`, before = await leds(page);
    await page.tap(sw0);
    await page.waitFor((e) => document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) .emu-sw`)[7].classList.contains('on'), [EMU], { what: 'SW0 on' });
    assert.deepEqual(await onOff(page, 7), [true, true, 'true']);
    await page.waitFor((b) => [...document.querySelectorAll('.doc:not([hidden]) .sys-emu .emu-led')].map((l) => (l.style.boxShadow && l.style.boxShadow !== 'none' ? 1 : 0)).join('') !== b, [before], { what: 'the LEDs follow SW0' });
    await page.tap(sw0);
    await page.waitFor((e) => !document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) .emu-sw`)[7].classList.contains('on'), [EMU], { what: 'SW0 off' });
    assert.deepEqual(await onOff(page, 7), [false, false, 'false']);
    await page.waitFor((b) => [...document.querySelectorAll('.doc:not([hidden]) .sys-emu .emu-led')].map((l) => (l.style.boxShadow && l.style.boxShadow !== 'none' ? 1 : 0)).join('') === b, [before], { what: 'the LEDs as they were' });
    // BTN0 (the last) held by a finger: the board's button down while it is held, up once it is lifted
    if (!chromeOnly) {
      const b = await box(page, `${EMU} .emu-touch button:last-child`);
      const at = [{ x: b.x + b.w / 2, y: b.y + b.h / 2, id: 1, radiusX: 1, radiusY: 1, force: 1 }];
      await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at });
      await page.waitFor((e) => [...document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) .emu-btn`)].pop().classList.contains('on'), [EMU], { what: 'BTN0 held' });
      assert.deepEqual(await onOff(page, 11), [true, true, 'true']);
      await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitFor((e) => ![...document.querySelectorAll(`${e} :is(.emu-board-wrap, .emu-board) .emu-btn`)].pop().classList.contains('on'), [EMU], { what: 'BTN0 let go', timeout: 30000 });
      assert.deepEqual(await onOff(page, 11), [false, false, 'false']);
    }
    await noWarnings(page);
  }, { tablet: 'portrait', timeout: 180000 });
}

uiTest('#8135 a tablet (768 px): no strip under Try it\'s board; the strip in Portuguese on a phone', E, async (page) => {
  await page.setViewport(768, 1024);
  await makeProject(env, { name: 'PhoneTryTab', template: 'gates-fpga' });
  await page.openProject('PhoneTryTab');
  await tryIt(page);
  assert.deepEqual((await strip(page)).parts, []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.setViewport(375, 812);
  await page.waitFor((e) => document.querySelector(`${e} .emu-touch`)?.getClientRects().length, [EMU], { what: 'the phone\'s strip' });
  assert.equal(await page.eval((e) => document.querySelector(`${e} .emu-touch`).getAttribute('aria-label'), EMU), 'Interruptores e botões');
  assert.deepEqual((await strip(page)).parts, GATES);
  await noWarnings(page);
}, { tablet: 'portrait', timeout: 180000 });
