// UI (#5385, #8166; the Board Emulator's until #8051 phase 6, on the bench's Try it since #8372): Try it's analog inputs on a Basys 3: a design reading its XADC's VAUX6 (test/xadc-design.mjs)
// runs on the compiled engine, Try it's default (its model of the XADC, #9252: no fallback, no warning); the side panel's
// "Analog inputs (XADC)": VAUX6's knob at 0.5 V, then 1 V, the LEDs the code's top bits; the die temperature set; in
// Portuguese. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';
import { XADC_TOP } from '../xadc-design.mjs';
import { tryOwnOnBench, benchLeds } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
let node = null;
// (the bench's board `n`'s LD0..LD7, LD0 first, are `want`)
const LIT = (n, want) => { const ed = window.Silinx.active.circuitEditor, p = ed.getModel().parts.find((q) => (q.label || q.id) === n); return ed.sim().boards()[p.id]?.leds?.slice(0, 8).map((v) => Math.round(v)).join('') === want; };
const leds = async (page) => (await benchLeds(page, node))?.slice(0, 8).join('');
const knob = (page, v) => page.eval((x) => { const k = document.querySelector('.doc:not([hidden]) .emu-xadc-volts'); k.value = String(x); k.dispatchEvent(new Event('input')); }, v);

uiTest('#5385 #8166 #9252 Try it: an XADC\'s VAUX6 set by its knob, the LEDs its code; its temperature; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'EmuXadc', board: 'basys3', device: resolveBoard('basys3').device, files: { 'src/adcled.vhd': XADC_TOP }, top: 'adcled', constraints: 'constraints/adcled.xdc' });
  await page.openProject('EmuXadc');
  assert.equal(await page.eval(() => window.SilinxApp.regenerateUcf()), true);
  await page.setView('impl');
  await page.treeRow('#hier', 'adcled');
  node = await tryOwnOnBench(page);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .emu-xadc'), [], { what: 'its XADC box in the Try it panel', timeout: 60000 });
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-xadc h4').textContent), 'Analog inputs (XADC)');
  // VAUX6 at 0.5 V: 2048, its top 8 bits 1000 0000 (LD7 lit; the LEDs listed from LD0)
  await page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .emu-xadc-in'); s.value = 'vaux6'; s.dispatchEvent(new Event('change')); });
  await knob(page, 0.5);
  await page.waitFor(LIT, [node, '00000001'], { what: 'LD7 lit', timeout: 20000 });
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-xadc-v').textContent), '0.500 V');
  await knob(page, 1);
  await page.waitFor(LIT, [node, '11111111'], { what: 'all lit', timeout: 20000 });
  // the die temperature: its model's signal
  await page.fill('.doc:not([hidden]) .emu-xadc-temp', '60');
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .emu-xadc-temp').value), '60');
  // the compiled engine (#9252: no fallback to the event-driven one, nothing said)
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .sysemu-engine')?.value), 'compiled');
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /WARNING|ERROR/.test(l)), []);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .emu-xadc h4')?.textContent === 'Entradas analógicas (XADC)', [], { what: 'Portuguese' });
  assert.ok((await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .emu-xadc label span')].map((s) => s.textContent))).includes('Temperatura do chip (°C)'));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.equal(await leds(page), '11111111');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });
