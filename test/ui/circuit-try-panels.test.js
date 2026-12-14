// UI (#8372 phase 4): the System Emulator's side panels on the bench's Try it (what the bench draws is what runs), in the
// Try it panel's body: an FPGA's box (its name, its model, its engine, its Watch), the event-driven engine chosen running
// the bench again on it; a processor board's USB serial terminal (not a part of the drawing): its caption, the program's
// hello, a line typed echoed. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { onBench } from './try-device.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = '.doc:not([hidden]) .circ-simbar .circ-run-panels';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#8372 an FPGA\'s box on the bench\'s Try it: its model, its engine, its Watch; the event-driven engine runs it again; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchBox', template: 'gates-fpga' });
  await page.setViewport(1680, 1050);
  await page.openProject('BenchBox');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'BenchBox' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(async () => (await import('/js/circuit-try-bench.js')).tryOnBench());
  await onBench(page, { what: 'running on the bench' });
  const box = `${P} .sysemu-fpga`;
  await page.waitFor((b) => !!document.querySelector(b), [box], { what: 'its FPGA\'s box' });
  const id = await page.eval((b) => document.querySelector(b).dataset.node, box);
  assert.deepEqual(await page.eval((b) => { const x = document.querySelector(b); return [x.querySelector('h4').textContent, x.querySelector('.sysemu-model').textContent, x.querySelector('.sysemu-engine').value, !!x.querySelector('.emu-watch-add')]; }, box),
    [id, 'Model: Behavioral (RTL)', 'compiled', true]);
  // (no terminals: its FPGA has none, its drawing's are its parts)
  assert.equal(await page.eval((p) => document.querySelectorAll(`${p} .sys-term`).length, P), 0);
  // the event-driven engine: the bench run again on it
  const ready = () => lines(page).then((ls) => ls.filter((l) => /^Try it: bench: .+ ready, /.test(l)).length);
  const n = await ready();
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-engine`); s.value = 'event'; s.dispatchEvent(new Event('change', { bubbles: true })); }, box);
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: bench: .+ ready, /.test(l.textContent)).length > k, [n], { what: 'run again on the event-driven engine', timeout: 90000 });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-engine`)?.value === 'event', [box], { what: 'its engine kept' });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sysemu-model`)?.textContent === 'Modelo: Comportamental (RTL)', [box], { what: 'Portuguese' });
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-engine-row span`).textContent, box), 'Motor');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });

uiTest('#8372 a processor board\'s USB serial terminal on the bench\'s Try it: its hello, a line typed echoed', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), 'UnoTerm', 'arduino-uno');
  await page.leftTab('design');
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), ['UnoTerm'], { what: 'UnoTerm open' });
  await env.server.api('PUT', `/api/projects/UnoTerm/file?path=${encodeURIComponent('uno/build/blink.hex')}`, intelHex(echoProgram()));
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'uno' } }));
  await onBench(page, { what: 'the Uno on the bench' });
  const term = `${P} .sys-term-out[data-term="uno.usb"]`;
  await page.waitFor((t) => !!document.querySelector(t), [term], { what: 'its USB terminal' });
  assert.equal(await page.eval((t) => document.querySelector(t).closest('.sys-term').querySelector('.sys-term-cap span').textContent, term), 'uno · Serial (USB) · 9600 8N1');
  await page.waitFor((t) => document.querySelector(t)?.textContent === 'Hi', [term], { what: 'the hello', timeout: 30000 });
  await page.eval((t) => { const i = document.querySelector(t).closest('.sys-term').querySelector('.sys-term-in'); i.value = 'ab'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, term);
  await page.waitFor((t) => document.querySelector(t)?.textContent === 'Hibc\\x0b', [term], { what: 'the echo', timeout: 30000 });
  assert.equal(await page.eval((p) => document.querySelector(`${p} > .asm-cap`)?.textContent, P), 'Terminals');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
