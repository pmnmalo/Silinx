// UI (#8135: the Board Emulator's #1512 in Try it; the bench's Try it since #8372, the maintainer's "Imprime o bench"):
// Print while Try it runs prints the bench as it runs: its time, the drawing as shown (its board's switches and LEDs in
// their current state) and Try it's panel (its outputs, its FPGA's box), without its commands; fitted to one page, the
// project and its file named. Stopped, Print is the drawing's again (its dialog of paper and tiles). A switch no port is wired to
// clicked (on the drawing): no error (#8144: it threw). No warnings.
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
  const node = await tryOwnOnBench(page), sel = await boardArtOf(page, node);
  // a switch up (blinky's first, not wired to the design: no error, #8144), then paused (its state still)
  await clickOnBoard(page, sel, 'sw0');
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => /Run/.test(document.querySelector(`${b} .sysemu-run`).textContent), [BAR], { what: 'paused' });
  await new Promise((r) => setTimeout(r, 500));
  const live = await page.eval((s) => document.querySelector(s).outerHTML, sel);
  // (Try it's panel: its time, its outputs, its FPGA's box)
  const [time, outs, box] = await page.eval((b) => [document.querySelector('.doc:not([hidden]) .circ-time')?.textContent,
    document.querySelector(`${b} .circ-try-outs`)?.textContent, document.querySelector(`${b} .emu-box h4`)?.textContent], BAR);
  assert.match(time, /^t = [\d.,]+ \S*s$/);
  assert.ok(box, 'the FPGA\'s box in Try it\'s panel');
  const k = knobs(live), lit = leds(live);
  assert.ok(Object.values(lit).some((o) => o === 1) && Object.values(lit).some((o) => o < 1), `some LEDs lit, some not ${JSON.stringify(lit)}`);
  assert.ok(k.sw0 < k.sw1, `SW0 up, SW1 down ${JSON.stringify(k)}`);
  assert.ok(await printOn(page));
  await page.click('#toolbar .tb-btn[data-cmd=print]');
  await confirmPrint(page);
  const html = await printed(page, 1);
  assert.match(html, /<header class="pv-head"><b>Circuit bench<\/b><span>Project: PrTry {2}· {2}File: bench\.circ\.json<\/span><\/header>/);
  // its time; the board as shown: its switch up, its LEDs as they are; Try it's panel's outputs and FPGA's box; not its
  // commands (the bar, its buttons, its fields)
  assert.ok(html.includes(`<p class="pv-run-time">${time}</p>`), time);
  const svg = html.slice(html.indexOf('<div class="pv-run-drawing">'));
  assert.deepEqual([leds(svg), knobs(svg)], [lit, k]);
  assert.ok(html.includes(box) && (!outs || html.includes(outs)), `${box} ${outs}`);
  assert.doesNotMatch(html.slice(html.indexOf('<body')), /<select|<button|<input|try-bar/);   // (its page; its style sheets the application's; the FPGA's box, sysemu-fpga, its content)
  // stopped: Print is the drawing's, its dialog of paper, orientation and pages across
  await page.click(`${BAR} .circ-stop`);
  await page.click('#toolbar .tb-btn[data-cmd=print]');
  await page.waitDialog('Print — Circuit bench');
  assert.ok(await page.eval(() => /Pages across/.test([...document.querySelectorAll('.dlg-overlay')].pop().textContent)));
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((t) => /^(WARNING|ERROR)/.test(t))), []);
});
