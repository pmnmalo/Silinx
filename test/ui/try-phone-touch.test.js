// UI (#8135: the Board Emulator's #5121 in Try it; on the bench's drawing since #8372): Try it's board on a phone (375 ×
// 812 and 430 × 932, with touch): the bench's drawing fitted to the width (no sideways scroll); a finger's tap on the
// board's drawn switch toggles it (the design's LEDs follow: SW2 then SW0, a prime), a finger held on a drawn button holds
// it down until it is lifted. (The old view's strip of switches and buttons under the board, 44 px each, went with it.)
// No warnings.
// (The Board Emulator's own test, test/ui/phone-emu.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard, benchLeds, untilBenchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const D = '.doc:not([hidden])';
const box = (page, sel) => page.eval((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right) }; }, sel);
// the drawn switch `part` up (its knob in the top half of its body) and the drawn button down
const up = (page, sel, part) => page.eval((s, p) => { const g = document.querySelector(`${s} [data-part="${p}"]`), [body, knob] = g.querySelectorAll('rect'); return +knob.getAttribute('y') < +body.getAttribute('y') + +body.getAttribute('height') / 4; }, sel, part);
const down = (page, sel, part) => page.eval((s, p) => !!document.querySelector(`${s} [data-part="${p}"] .circ-bd-pressed`), sel, part);
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}

for (const [w, h] of [[375, 812], [430, 932]]) {
  uiTest(`#8135 phone ${w}×${h}: Try it's board fitted to the width, its switches and buttons by touch on the drawing`, E, async (page) => {
    await page.setViewport(w, h);
    await makeProject(env, { name: `PhoneTry_${w}`, template: 'gates-fpga' });
    await page.openProject(`PhoneTry_${w}`);
    const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
    await new Promise((r) => setTimeout(r, 1000));   // (its refit once Try it's panel opened, #8459)
    assert.equal(await page.eval(() => document.documentElement.dataset.pane), 'doc');
    // the board: within the canvas's width, most of it, nothing scrolling sideways
    const canvas = await box(page, `${D} svg.circuit-editor, ${D} .circ-canvas svg`), board = await box(page, sel);
    assert.ok(board.x >= canvas.x - 1 && board.right <= canvas.right + 1 && board.w >= 0.7 * canvas.w, JSON.stringify({ canvas, board }));
    assert.equal(await page.eval(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
    // SW2 tapped first (the design's primes need it), then SW0: drawn up, the design's LEDs change (a prime, 0b0101);
    // again: down, as they were
    await clickOnBoard(page, sel, 'sw2', { touch: true });
    await page.waitFor((s) => { const g = document.querySelector(`${s} [data-part="sw2"]`), [b, k] = g.querySelectorAll('rect'); return +k.getAttribute('y') < +b.getAttribute('y') + +b.getAttribute('height') / 4; }, [sel], { what: 'SW2 up' });
    await new Promise((r) => setTimeout(r, 300));
    const before = (await benchLeds(page, node)).join();
    await clickOnBoard(page, sel, 'sw0', { touch: true });
    await untilBenchLeds(page, node, (l) => l.join() !== before, { what: 'the LEDs follow SW0' });
    assert.equal(await up(page, sel, 'sw0'), true, 'SW0 drawn up');
    await clickOnBoard(page, sel, 'sw0', { touch: true });
    await untilBenchLeds(page, node, (l) => l.join() === before, { what: 'the LEDs as they were' });
    assert.equal(await up(page, sel, 'sw0'), false, 'SW0 drawn down');
    // BTN0 held by a finger: drawn down while it is held, up once it is lifted (and the design saw it, #8457)
    if (!chromeOnly) {
      const lift = await clickOnBoard(page, sel, 'btn0', { touch: true, hold: true });
      await page.waitFor((s) => !!document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 held' });
      await new Promise((r) => setTimeout(r, 300));
      assert.equal(await down(page, sel, 'btn0'), true, 'still held');
      await lift();
      await page.waitFor((s) => !document.querySelector(`${s} [data-part="btn0"] .circ-bd-pressed`), [sel], { what: 'BTN0 let go', timeout: 30000 });
    }
    await noWarnings(page);
  }, { tablet: 'portrait', timeout: 180000 });
}
