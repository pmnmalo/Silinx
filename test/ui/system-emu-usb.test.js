// UI (#5885): a processor board's own USB serial port on the bench's Try it (#8372: its Try it runs on the bench's drawing,
// its terminal, not a part of the drawing, in Try it's panel): an Arduino Uno on its bench, Add Bench completing it (#6172,
// #6322, #6539): its Serial still a USB terminal, `uno.usb` (its caption the UART's, 9600 8N1), the program's hello shown,
// a line typed reaching the program (each byte echoed plus one by the tests' echo firmware); a Raspberry Pi Pico alone:
// its REPL its USB console, no USB serial terminal. (A free header pin's menu of the old Try it view, Not driven / Held at
// 0 / Held at 1 / Push button, is gone, the maintainer's decision of 2026-12-14: on the bench a switch or a button is wired
// to the pin; the Uno alone's terminal: test/ui/circuit-try-panels.test.js.) No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { onBench } from './try-device.js';
import { intelHex, echoProgram } from '../avr-asm.mjs';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const P = '.doc:not([hidden]) .circ-simbar .circ-run-panels';
const warnings = async (page) => (await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR|AVISO|ERRO)/.test(l.trim()));
const terms = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .sys-term-out`)].map((t) => t.dataset.term), P);

uiTest('#6172 an Arduino Uno on its bench, Add Bench completing it (#6322, #6539): its Serial a USB terminal still on the bench\'s Try it, a line typed echoed', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), 'UnoShield', 'arduino-uno');
  await page.leftTab('design');
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), ['UnoShield'], { what: 'UnoShield open' });
  await env.server.api('PUT', `/api/projects/UnoShield/file?path=${encodeURIComponent('uno/build/blink.hex')}`, intelHex(echoProgram()));
  // (its board alone on its bench: the project's row its bench all the same, #8555; Add Bench completes it, #6539)
  assert.equal(await page.eval(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json'), true);
  await page.treeRow('#hier', 'uno', { exact: true });
  await page.waitFor(() => [...document.querySelectorAll('#procs .row .lbl')].some((l) => ['Add Bench', 'Criar Bancada'].includes(l.textContent.trim())), [], { what: 'Add Bench' });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find((r) => ['Add Bench', 'Criar Bancada'].includes(r.querySelector('.lbl')?.textContent.trim())).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitConsole(/UnoShield: a bench for its Arduino Uno, bench\.circ\.json/);
  await page.waitFor(() => document.querySelector('#hier .row[data-key="project"]')?.title === 'bench.circ.json', [], { what: 'the project\'s row its bench (#6314, #6834)' });
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'uno' } }));
  await onBench(page, { what: 'the Uno and its bench on the bench\'s drawing' });
  const term = `${P} .sys-term-out[data-term="uno.usb"]`;
  await page.waitFor((t) => !!document.querySelector(t), [term], { what: 'its USB terminal' });
  assert.deepEqual(await terms(page), ['uno.usb']);
  assert.equal(await page.eval((t) => document.querySelector(t).closest('.sys-term').querySelector('.sys-term-cap span').textContent, term), 'uno · Serial (USB) · 9600 8N1');
  await page.waitFor((t) => document.querySelector(t)?.textContent === 'Hi', [term], { what: 'the hello', timeout: 30000 });
  await page.eval((t) => { const i = document.querySelector(t).closest('.sys-term').querySelector('.sys-term-in'); i.value = 'ab'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }, term);
  await page.waitFor((t) => document.querySelector(t)?.textContent === 'Hibc\\x0b', [term], { what: 'the echo', timeout: 30000 });
  assert.deepEqual(await warnings(page), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
}, { timeout: 240000 });

uiTest('#5885 a Raspberry Pi Pico alone on the bench\'s Try it: its REPL its USB console, no USB serial terminal', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b, 'micropython'), 'PicoUsb', 'pico');
  await page.leftTab('design');
  await page.waitFor((n) => window.Silinx.project?.name === n && document.querySelector('#hier .row'), ['PicoUsb'], { what: 'PicoUsb open' });
  await page.eval(async () => (await import('/js/try-it.js')).tryIt({ node: { id: 'pico' } }));
  await onBench(page, { what: 'the Pico on the bench' });
  await page.waitFor((p) => !!document.querySelector(`${p} .sys-term-out`), [P], { what: 'its console' });
  assert.deepEqual(await terms(page), ['pico.repl']);
  assert.deepEqual(await warnings(page), []);
}, { timeout: 240000 });
