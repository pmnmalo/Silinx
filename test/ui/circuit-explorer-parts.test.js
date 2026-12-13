// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// UI (#8362): the Explorer 16/32 on the bench drawn with its own parts (web/js/circuit-draw-explorer.js): its LEDs D3 to
// D10 and its buttons S3, S6, S5, S4 where the board has them, R6's knob; Try it on the bench (blinky-pic24) shows them as
// the board does: its LCD's rows ("Knight rider"), its LEDs lit by RA0 to RA7; S3 pressed on the drawing (held for the PIC24
// to see it, #5618) switches to the binary counter, S4 makes it faster ("sp 4"); R6's + and the TC1047A's + a step up;
// stopped, its LEDs dark, its rows and its inputs gone. In Portuguese too: the same drawing. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden])';
const ART = `${ED} .circ-board-art`;
const rows = (page) => page.eval((a) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].map((t) => t.textContent), ART);
const lit = (page) => page.eval((a) => [...document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`)].map((e) => e.dataset.part), ART);
const warnings = (page) => page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text);

async function openBench(page, name) {
  await makeProject(env, { name, template: 'blinky-pic24' });
  await page.openProject(name);
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor((n) => window.Silinx.project?.name === n && !!window.Silinx.active?.circuitEditor, [name], { what: 'the bench open' });
  await page.waitFor((a) => document.querySelectorAll(`${a} .circ-bd-led`).length === 8, [ART], { what: 'its LEDs drawn' });
}
// a part's input clicked (pointerdown, then up on the canvas: a press let go)
const click = (page, sel) => page.eval((ed, s) => {
  const b = document.querySelector(`${ed} ${s}`), r = b.getBoundingClientRect();
  b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, button: 0 }));
  document.querySelector(`${ed} svg.circ-canvas`).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
}, ED, sel);

uiTest('#8362 the Explorer 16/32 on the bench: its LEDs and buttons drawn; Try it shows its LCD and LEDs, S3 and S4 pressed on the drawing, R6 and the temperature set; stopped, dark', E, async (page) => {
  await openBench(page, 'ExpParts');
  // (at rest: its eight LEDs dark, its four buttons, R6's knob; no input, no row)
  assert.deepEqual(await page.eval((a) => ({ leds: [...document.querySelectorAll(`${a} .circ-bd-led`)].map((e) => e.dataset.part), btns: [...document.querySelectorAll(`${a} .circ-bd-btn`)].length,
    knob: !!document.querySelector(`${a} .circ-exp-knob`), inputs: document.querySelectorAll(`${a} [data-input]`).length }), ART),
  { leds: ['D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9', 'D10'], btns: 4, knob: true, inputs: 0 });
  assert.deepEqual([await lit(page), await rows(page)], [[], []]);
  await page.click(`${ED} .circ-sim-btn`);
  // (its program running: its title on the LCD, one LED of the knight rider lit)
  await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-exp-lcd`)].some((t) => t.textContent.trim() === 'Knight rider'), [ART], { what: 'its LCD\'s title', timeout: 120000 });
  await page.waitFor((a) => document.querySelectorAll(`${a} .circ-bd-led.circ-bd-on`).length >= 1, [ART], { what: 'an LED lit', timeout: 30000 });
  // (S3: the binary counter; S4: faster, speed 4)
  await click(page, '[data-input="bd-btn"][data-res="S3"]');
  await page.waitFor((a) => document.querySelector(`${a} .circ-exp-lcd[data-row="0"]`)?.textContent.trim() === 'Binary counter', [ART], { what: 'S3 seen', timeout: 60000 });
  await click(page, '[data-input="bd-btn"][data-res="S4"]');
  await page.waitFor((a) => /sp 4$/.test(document.querySelector(`${a} .circ-exp-lcd[data-row="1"]`)?.textContent ?? ''), [ART], { what: 'S4 seen', timeout: 60000 });
  // (R6's + and the temperature's +: a twentieth of R6's travel, a degree)
  await click(page, '[data-input="bd-nudge"][data-res="R6"][data-lever="1"]');
  await click(page, '[data-input="bd-nudge"][data-res="TC1047A"][data-lever="1"]');
  await page.waitFor((a) => [...document.querySelectorAll(`${a} .circ-exp-val`)].map((t) => t.textContent).join(' ') === '55 % 26 °C', [ART], { what: 'R6 and the temperature set', timeout: 30000 });
  // stopped: dark, no row, no input
  await page.click(`${ED} .circ-sim-btn`);
  await page.waitFor((ed) => !!document.querySelector(`${ed} .circ-simbar[hidden]`), [ED], { what: 'Try it off' });
  assert.deepEqual([await lit(page), await rows(page), await page.eval((a) => document.querySelectorAll(`${a} [data-input]`).length, ART)], [[], [], 0]);
  assert.deepEqual(warnings(page), []);
}, { timeout: 300000 });

uiTest('#8362 the Explorer 16/32\'s parts in Portuguese: the same drawing', E, async (page) => {
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await openBench(page, 'ExpPartsPt');
  assert.deepEqual(await page.eval((a) => [document.querySelectorAll(`${a} .circ-bd-led`).length, document.querySelectorAll(`${a} .circ-bd-btn`).length], ART), [8, 4]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(warnings(page), []);
}, { timeout: 240000 });
