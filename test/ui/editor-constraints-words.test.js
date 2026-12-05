// UI (#6512): a constraints file completes its words (core/constraints-words.js, web/js/editor-words.js): a PCF of the
// iCEBreaker the top's ports (their direction and width), the board's pins with the resource each is wired to, its
// keywords; a pin's resource on hover. No error in the page's console.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const BLINK = 'module blink(input clk, input [1:0] btn_n, output [1:0] led_n);\n  assign led_n = btn_n ^ {2{clk}};\nendmodule\n';
const UP5K = { family: 'ice40', part: 'ice40up5k', package: 'sg48', speed: '' };

async function offered(page, text) {
  await page.eval(() => { const v = window.Silinx.active.editor.view; v.dispatch({ selection: { anchor: v.state.doc.length } }); v.focus(); });
  await page.type(text);
  await page.waitForSelector('.doc:not([hidden]) .cm-tooltip-autocomplete li', { timeout: 8000 });
  return page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .cm-tooltip-autocomplete li')].map((li) => [
    li.querySelector('.cm-completionLabel')?.textContent, li.querySelector('.xl-hint-kind')?.textContent ?? '', li.querySelector('.cm-completionDetail')?.textContent ?? '']));
}

uiTest('#6512 a PCF completes the top\'s ports, the board\'s pins and its keywords; a pin\'s resource on hover', E, async (page) => {
  await makeProject(env, { name: 'CWords', board: 'icebreaker', device: UP5K, top: 'blink', constraints: 'icebreaker/blink.pcf', files: { 'icebreaker/src/blink.v': BLINK, 'icebreaker/blink.pcf': 'set_io clk 35\n' } });
  await page.openProject('CWords');
  await page.eval((f) => window.SilinxApp.openFile(f), 'icebreaker/blink.pcf');
  await page.waitFor(() => window.Silinx.active?.id === 'file:icebreaker/blink.pcf' && window.Silinx.active.editor);
  // a keyword
  let o = await offered(page, 'set_');
  assert.deepEqual(o.map((x) => x[0]).sort(), ['set_frequency', 'set_io']);
  // the top's ports
  o = await offered(page, 'io led');
  assert.deepEqual(o[0], ['led_n', 'P', 'out [1:0]']);
  // the board's pins, each with its resource
  o = await offered(page, '[0] 27');
  assert.ok(o.some((x) => x[0] === '27' && x[1] === '#' && x[2] === 'led[0] · Pmod LEDs LED1..LED5 (the snap-off part)'), JSON.stringify(o.slice(0, 6)));
  // hover: the pin 35's resource
  const at = await page.eval(() => { const v = window.Silinx.active.editor.view, c = v.coordsAtPos(v.state.doc.toString().indexOf('35') + 1); return { x: c.left, y: (c.top + c.bottom) / 2 }; });
  await page.mouse('mouseMoved', 5, 5);
  await page.mouse('mouseMoved', at.x, at.y);
  await page.waitFor(() => document.querySelector('.xl-word-tip')?.textContent === '35: clk · 12 MHz oscillator (CLK)', [], { what: 'the hover', timeout: 5000 });
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
