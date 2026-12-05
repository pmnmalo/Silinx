// UI: the circuit editor's Parts panel (#4062): on the left of the canvas, the Properties on the right without the parts;
// each part's drawing (an IC's the schematic's symbol of its gate or block; the others' fitted to their boxes, #4124); the search; a category folded and opened; a
// part placed from it; the panel folded to a strip, remembered; Portuguese. No warnings. Both interfaces.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { halfAdder } from '../circuit-helpers.mjs';

// (the boards' parts, core/circuit-boards.js: each new one a row of Boards, #5215; the Pico's two, #5898, broke the count
// written here, #5675's run: read from the library)
// (a System's instruments, #6433: the Terminal, the MQTT broker)

let env;
// (its files in the device's folder, as the product's: #7013, #7200)
process.env.SILINX_DEVICE_FOLDERS = '1';
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const ED = '.doc:not([hidden]) .circuit-editor';
// (the library's parts: not the KiCad catalogue's, #4305)
// (the library's rows: not the project's modules' parts, its first group, #6839: test/ui/module-parts.test.js)
const rows = (page) => page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-part]`)].map((b) => b.dataset.part).filter((t) => !t.startsWith('module:')), ED);

uiTest('Circuit editor: the Parts panel on the left, its drawings, search, categories; a part placed; folded, remembered; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'CircParts', top: '', files: { 'xc3s250e/src/half_adder.circ.json': JSON.stringify(halfAdder(), null, 2) } });
  await page.setViewport(1440, 900);
  await page.openProject('CircParts');
  await page.eval(() => { try { localStorage.removeItem('silinx.circuit.parts.folded'); } catch { /* none */ } });
  await page.eval(() => window.SilinxApp.openFile('xc3s250e/src/half_adder.circ.json'));
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-lib-part`), [ED], { what: 'the parts' });
  // (#6526) no part in your library: the panel reads none and is not drawn again later on its own (a redraw under a click
  // loses it: its rows the same elements a while after)
  await page.eval((ed) => { window.__firstRow = document.querySelector(`${ed} .circ-lib-title`); }, ED);
  await page.eval(() => new Promise((r) => setTimeout(r, 2000)));
  assert.equal(await page.eval(() => window.__firstRow.isConnected), true, 'not drawn again');
  // on the left of the canvas; the Properties on its right, no parts in them
  const sides = await page.eval((ed) => {
    const x = (s) => document.querySelector(`${ed} ${s}`).getBoundingClientRect();
    return { parts: x('.circ-parts-side').right <= x('.circ-canvas').left + 1, props: x('.asm-side').left >= x('.circ-canvas').right - 1, inProps: document.querySelectorAll(`${ed} .asm-side .circ-lib-part`).length };
  }, ED);
  assert.deepEqual(sides, { parts: true, props: true, inProps: 0 });
  assert.equal((await rows(page)).length, 220 - 1);   // (a circuit not its project's bench: no board, shield (the Multi-function Shield) nor instrument, #6809; a single device project's bench its boards, #6590)   // (the Multi-function Shield, #6321; the boards, BOARDS: the ESP32 DevKitC, #5495, the Picos, #5898; a generator, an LM393, the DA2 and AD1, #5384; the oscilloscope, #5383; the 7 analog parts, #5382; the SD card, #5477; the stepper, #5476; the DHT11 and DHT22, #5470; the PIR, #5463; the HC-SR04, #5456; the buzzer, #5454; the encoder, #5451; the keypad, #5364; the servo, #5347; the LM75, #5342; the OLED, #5336; the LCD, #5330; the 4 boards, #5215; 30 more gates, 11 three-state buffers, 3 transceivers, 23 flip-flops, latches and registers, 20 counters, 8 shift registers, 18 decoders, drivers and encoders, 12 multiplexers, ALUs…, 5 memories…, #4397)
  // the drawings: a gate IC's its gate's schematic symbol, an MSI's its block's, a breadboard's and an LED's their own
  assert.deepEqual(await page.eval((ed) => ['7400', '74138', 'breadboard-half', 'led'].map((t) => document.querySelector(`${ed} .circ-lib-part[data-part="${t}"] svg`).classList.contains('circ-pv-sym')), ED), [true, true, false, false]);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="7400"] svg .gate`) !== null, ED), true);
  // (#4124) every other part's drawing fitted to its box: centred, filling its width or its height (a small one magnified
  // 1.2 times at most); its marks kept (the supply's +5V and GND, a pull's arrow), its name not
  const fit = await page.eval((ed) => [...document.querySelectorAll(`${ed} .circ-lib-part svg.circ-pv:not(.circ-pv-sym)`)].map((s) => {
    const r = s.getBoundingClientRect(), g = s.querySelector('g').getBoundingClientRect(), k = Number(/scale\(([\d.]+)\)/.exec(s.querySelector('g').getAttribute('transform'))[1]);
    const centred = Math.abs((g.left + g.right) / 2 - (r.left + r.right) / 2) < 1.5 && Math.abs((g.top + g.bottom) / 2 - (r.top + r.bottom) / 2) < 1.5;
    const fills = g.width >= r.width - 10 || g.height >= r.height - 10 || k === 1.2;   // (its border, its margin)
    return centred && fills && g.left >= r.left - 0.5 && g.right <= r.right + 0.5 && g.top >= r.top - 0.5 && g.bottom <= r.bottom + 0.5 ? null : `${s.closest('[data-part]').dataset.part}: ${JSON.stringify([r.width, r.height, g.width, g.height, k])}`;
  }).filter(Boolean), ED);
  assert.deepEqual(fit, []);
  assert.deepEqual(await page.eval((ed) => ['supply', 'pull-up', 'logic-switch'].map((t) => [...document.querySelectorAll(`${ed} .circ-lib-part[data-part="${t}"] svg text`)].map((x) => x.textContent)), ED), [['+5V', 'GND'], ['↑'], []]);
  // the search; a category folded, opened
  await page.click(`${ED} .circ-search`);
  await page.type('xor');
  await page.waitFor((ed) => document.querySelectorAll(`${ed} .circ-lib-part[data-part]:not([data-part^="module:"])`).length === 5, [ED], { what: 'the search' });
  assert.deepEqual(await rows(page), ['7486', '74136', '74386', '4030', '4070']);   // (the 74136 and 74386, #4397)
  await page.eval((ed) => { const s = document.querySelector(`${ed} .circ-search`); s.value = ''; s.dispatchEvent(new Event('input')); }, ED);
  await page.click(`${ED} .circ-lib-title`, { text: 'Breadboards (2)' });
  assert.deepEqual((await rows(page)).slice(0, 2), ['supply', 'pull-up']);
  await page.click(`${ED} .circ-lib-title`, { text: 'Breadboards (2)' });
  assert.deepEqual((await rows(page)).slice(0, 2), ['breadboard-half', 'breadboard-full']);
  // a part placed from it: a 7404 by a click on it, then on the canvas
  await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="7404"]`).scrollIntoView({ block: 'center' }), ED);
  await page.click(`${ED} .circ-lib-part[data-part="7404"]`);
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-lib-part[data-part="7404"]`).classList.contains('active'), ED), true);
  const free = await page.eval((ed) => { const r = document.querySelector(`${ed} .circ-canvas`).getBoundingClientRect(); return { x: r.left + 40, y: r.top + r.height - 30 }; }, ED);
  await page.click(free);
  await page.waitFor((ed) => /^3 IC/.test(document.querySelector(`${ed} .doc-status .ds-f`).textContent), [ED], { what: 'a 7404 placed' });
  // folded to a strip, remembered
  await page.click(`${ED} .circ-parts-side .asm-fold`);
  assert.equal(await page.eval((ed) => document.querySelector(ed).classList.contains('parts-folded'), ED), true);
  assert.equal(await page.eval(() => localStorage.getItem('silinx.circuit.parts.folded')), '1');
  assert.ok(await page.eval((ed) => document.querySelector(`${ed} .circ-parts-side`).getBoundingClientRect().width < 30, ED));
  await page.click(`${ED} .circ-parts-side`);
  assert.equal(await page.eval((ed) => document.querySelector(ed).classList.contains('parts-folded'), ED), false);
  // in Portuguese
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('pt'); });
  await page.waitFor((ed) => document.querySelector(`${ed} .circ-parts-side .asm-fold`).title === 'Recolher o painel das peças', [ED], { what: 'Portuguese' });
  assert.equal(await page.eval((ed) => document.querySelector(`${ed} .circ-parts-btn`).textContent, ED), '☰ Peças');
  await page.eval(async () => { (await import('/js/i18n.js')).setLanguage('en'); });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 120000 });
