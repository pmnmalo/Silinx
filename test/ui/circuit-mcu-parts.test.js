// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8366): the processor boards' own parts on the bench (web/js/circuit-draw-mcu.js), live in its Try it: the micro:bit's
// display (25 LEDs) and its buttons A and B drawn where the board has them (blinky-microbit); on the run its display shows
// the speed, B pressed on the drawing makes it faster (the display's digit changes); stopped, dark and no input. The MSP430
// LaunchPad G2ET's LEDs D1, D2, D3 (red, green, blue) and S1 and the Nucleo's B1 drawn on their benches. In Portuguese too:
// the same drawing. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const ART = `${ED} .circ-board-art`;
const shown = (page) => page.eval((a) => [...document.querySelectorAll(`${a} [data-part=display]`)].map((e) => (/circ-bd-on/.test(e.getAttribute('class')) ? 1 : 0)).join(''), ART);
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name, template) {
  await makeProject(env, { name, template });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  await page.waitFor((a) => !!document.querySelector(`${a} .circ-bd-btn`), [ART], { what: 'its parts drawn' });
  return page.eval((a) => ({ leds: [...document.querySelectorAll(`${a} .circ-bd-led[data-part]`)].map((e) => e.dataset.part), btns: [...document.querySelectorAll(`${a} [data-part] > .circ-bd-btn`)].map((e) => e.parentElement.dataset.part),
    inputs: document.querySelectorAll(`${a} [data-input]`).length }), ART);
}
// a board's button held on the drawing for `ms`, then let go on the canvas
const hold = (page, res, ms) => page.eval(async (ed, a, r, t) => {
  const b = document.querySelector(`${a} [data-input=bd-btn][data-res=${r}]`), box = b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, clientX: box.x + box.width / 2, clientY: box.y + box.height / 2 }));
  await new Promise((done) => setTimeout(done, t));
  document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
}, ED, ART, res, ms);

uiTest('#8366 the micro:bit on the bench: its display and buttons drawn; Try it shows the speed, B pressed on the drawing makes it faster; stopped, dark', E, async (page) => {
  const at = await openBench(page, 'MbParts', 'blinky-microbit');
  assert.deepEqual([at.leds.length, new Set(at.leds).size, at.btns, at.inputs], [25, 1, ['A', 'B'], 0]);
  assert.equal(await shown(page), '0'.repeat(25));
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((a) => document.querySelectorAll(`${a} [data-part=display].circ-bd-on`).length >= 5, [ART], { what: 'the speed on its display', timeout: 120000 });
  // (its buttons A and B and its touch logo, held while pressed, #8536)
  await page.waitFor((a) => [...document.querySelectorAll(`${a} [data-input=bd-btn]`)].map((e) => e.dataset.part).join() === 'A,B,LOGO', [ART], { what: 'A and B inputs and the touch logo' });
  const speed = await shown(page);
  await hold(page, 'B', 2500);
  await page.waitFor((a, was) => [...document.querySelectorAll(`${a} [data-part=display]`)].map((e) => (/circ-bd-on/.test(e.getAttribute('class')) ? 1 : 0)).join('') !== was, [ART, speed], { what: 'a faster speed shown', timeout: 60000 });
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((a) => !document.querySelector(`${a} .circ-bd-on[data-part]`) && !document.querySelector(`${a} [data-input]`), [ART], { what: 'dark, no input once stopped', timeout: 30000 });
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#8366 the G2ET\'s and the Nucleo\'s parts on their benches, in Portuguese: their LEDs and buttons', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    assert.deepEqual(await openBench(page, 'G2Parts', 'blinky-g2et'), { leds: ['D1', 'D3 red', 'D3 green', 'D3 blue', 'D2'], btns: ['S1'], inputs: 0 });
    assert.deepEqual((await openBench(page, 'NuParts', 'blinky-nucleo')).btns, ['B1']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });
