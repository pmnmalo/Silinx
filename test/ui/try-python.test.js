// UI (#6603, #6541's phase 3c): Try it a MicroPython function in the code editor of an ESP32's .py (and of a micro:bit's,
// #6576): its toolbar's Try it, the green Try it panel under the code, its functions (the file's top-level defs), their
// parameters as its placeholder (a default's too); Call: the program run on its node alone in the page's System worker,
// its loops and main left out: its result, what it printed, the globals and the pins it changed (a micro:bit's display's
// LEDs too) and its time in the panel, its line in the console; an exception; the wrong count of arguments said.
// Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { escRegExp } from '../../core/escape.js';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const PY = ['from machine import Pin', 'import time', 'led = Pin(2, Pin.OUT)', 'count = 0',
  'def add(a, b=1):', '    global count', '    count += 1', '    led.value(1)', '    print("adding", a, b)', '    return a + b',
  'def boom(x):', '    return 1 / x', 'while True:', '    led.toggle()', '    time.sleep_ms(100)', ''].join('\n');
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#6603 Try it a MicroPython function: its functions, a call run on its node, its results; an exception; the arguments\' count; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  const file = await page.eval(async (src) => {
    await (await import('/js/processor-new.js')).createProcessorProject('PyEsp', 'esp32-devkitc');
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const f = 'esp32/calc.py';
    await api.writeFile('PyEsp', f, src);
    await app.reloadProject();
    await app.openFile(f);
    return f;
  }, PY);
  await page.waitFor(() => /def add\(a, b=1\)/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the file, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'boom']);
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'a, b=1');
  // a call: run on its node in the page's System worker, its loop left out
  await page.fill(`${P} .try-routine-regs`, '200, 100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 4, [P], { what: 'its results', timeout: 120000 });
  assert.deepEqual(await shown(page), ['add(200, 100) returned 300 after 7 µs.', 'Printed: adding 200 100', 'Globals changed: count 0 → 1.', 'Pins changed: GPIO2 z → 1.']);
  await page.waitConsole(new RegExp(`^Try it ${escRegExp(file)}: add\\(200, 100\\) returned 300 after 7 µs\\.$`, 'm'));
  // the wrong count of arguments: said, nothing run
  await page.fill(`${P} .try-routine-regs`, '1, 2, 3');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: add takes 1 to 2 argument\(s\) \(a, b\), not 3$/m);
  // an exception
  await page.fill(`${P} .try-routine-pick`, 'boom');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'x');
  await page.fill(`${P} .try-routine-regs`, '0');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^boom\(0\) raised/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its exception', timeout: 120000 });
  assert.deepEqual(await shown(page), ['boom(0) raised after 5 µs: ZeroDivisionError: divide by zero', 'Globals changed: none.', 'Pins changed: none.']);
  // Portuguese: its results
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.fill(`${P} .try-routine-pick`, 'add');
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^add\(5\) retornou 6 ao fim de \d+ µs\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Escreveu: adding 5 1', 'Variáveis globais alteradas: count 0 → 1.', 'Pinos alterados: GPIO2 z → 1.']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), ['ERROR: Try it: add takes 1 to 2 argument(s) (a, b), not 3']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

// a micro:bit's (#6576): its microbit module, its pins and its display's LEDs changed
const MB = ['from microbit import *', 'count = 0', 'def add(a, b=1):', '    global count', '    count += 1', '    pin0.write_digital(1)',
  '    display.set_pixel(1, 2, 9)', '    print("adding", a, b)', '    return a + b', 'while True:', '    sleep(100)', ''].join('\n');

uiTest('#6576 Try it a micro:bit\'s MicroPython function: its functions, a call run on its node, its pins and its display\'s LEDs; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  const file = await page.eval(async (src) => {
    await (await import('/js/processor-new.js')).createProcessorProject('PyMb', 'microbit-v2');
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const f = 'microbit/calc.py';
    await api.writeFile('PyMb', f, src);
    await app.reloadProject();
    await app.openFile(f);
    return f;
  }, MB);
  await page.waitFor(() => /def add\(a, b=1\)/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the file, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add']);
  await page.fill(`${P} .try-routine-regs`, '2, 3');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 4, [P], { what: 'its results', timeout: 120000 });
  assert.deepEqual(await shown(page), ['add(2, 3) returned 5 after 8 µs.', 'Printed: adding 2 3', 'Globals changed: count 0 → 1.', 'Pins changed: P0 z → 1, LED12 0 → 1.']);
  await page.waitConsole(new RegExp(`^Try it ${file.replace(/[./]/g, '\\$&')}: add\\(2, 3\\) returned 5 after 8 µs\\.$`, 'm'));
  // Portuguese: its results
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^add\(5\) retornou 6 ao fim de \d+ µs\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Escreveu: adding 5 1', 'Variáveis globais alteradas: count 0 → 1.', 'Pinos alterados: P0 z → 1, LED12 0 → 1.']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
