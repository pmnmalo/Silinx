// UI (#8135: the Board Emulator's #1512 in Try it; the bench's Try it since #8372): Try it's board prints: the bench's
// drawing as shown, its board's switches and LEDs in their current state, without its commands; one page, the project and
// its file named. A switch no port is wired to clicked (on the drawing): no error (#8144: it threw). No warnings.
// (The Board Emulator's own test, test/ui/print-emulator.test.js, goes with it: #8051 phase 6.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { capturePrints, confirmPrint, printOn, printed } from './print-helpers.js';
import { tryOwnOnBench, boardArtOf, clickOnBoard } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .try-panel';
// the board's LEDs' brightness (their fill-opacity: the print's snapshot keeps it, its classes made styles) in an SVG's
// text, or on the screen; its switches' knobs (their y: up or down)
const leds = (svg) => Object.fromEntries([...svg.matchAll(/<[^>]*data-part="(led\d+)"[^>]*>/g)].map((m) => [m[1], +(m[0].match(/fill-opacity="([^"]+)"/)?.[1] ?? 0)]));   // (an unlit one has none)
const knobs = (svg) => Object.fromEntries([...svg.matchAll(/data-part="(sw\d+)"[^>]*>\s*<rect[^>]*>(?:<\/rect>)?\s*<rect[^>]*\by="([^"]+)"/g)].map((m) => [m[1], +m[2]]));

uiTest('#8135 Try it\'s board prints the board in its current state', E, async (page) => {
  await makeProject(env, { name: 'PrTry', template: 'blinky-fpga' });
  await page.openProject('PrTry');
  await capturePrints(page);
  // (the print's snapshot, an SVG in a blob: its text kept)
  await page.eval(() => { const make = URL.createObjectURL; window.__svgs = []; URL.createObjectURL = (b) => { if (b?.type === 'image/svg+xml') b.text().then((t) => window.__svgs.push(t)); return make(b); }; });
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // a switch up (blinky's first, not wired to the design: no error, #8144), then paused (its state still)
  await clickOnBoard(page, sel, 'sw0');
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
  await new Promise((r) => setTimeout(r, 500));
  const live = await page.eval((s) => document.querySelector(s).outerHTML, sel);
  const k = knobs(live), lit = leds(live);
  assert.ok(Object.values(lit).some((o) => o === 1) && Object.values(lit).some((o) => o < 1), `some LEDs lit, some not ${JSON.stringify(lit)}`);
  assert.ok(k.sw0 < k.sw1, `SW0 up, SW1 down ${JSON.stringify(k)}`);
  assert.ok(await printOn(page));
  await page.click('#toolbar .tb-btn[data-cmd=print]');
  await confirmPrint(page);
  const html = await printed(page, 1);
  assert.match(html, /<header><b>Circuit bench<\/b><span>Project: PrTry {2}· {2}File: bench\.circ\.json<\/span><\/header>/);
  assert.equal((html.match(/<section class="page">/g) || []).length, 1, 'one page');
  // the board as shown: its switch up, its LEDs as they are; not its commands (the Try it panel, its bar)
  const svg = await page.eval(() => window.__svgs.at(-1));
  assert.deepEqual([leds(svg), knobs(svg)], [lit, k]);
  assert.doesNotMatch(html + svg, /<select|<button|try-panel|sysemu-/);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
});
