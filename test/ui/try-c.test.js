// UI (#6592, #6541's phase 3b): Try it a C function of an Arduino's sketch in the code editor: its toolbar's Try it, the
// green Try it panel under the code, its functions (this file's, of scalar parameters), the arguments' names as its
// placeholder; Call: the sketch built in the page's avr-gcc worker with a caller, the function run, its result, globals,
// pins and cycles in the panel and its line in the console; the wrong count of arguments said. Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const INO = ['int count = 0;', 'int add(int a, int b) { count++; digitalWrite(13, HIGH); return a + b; }', 'float half(float x) { return x / 2; }', 'void setup() { pinMode(13, OUTPUT); }', 'void loop() {}', ''].join('\n');
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#6592 Try it a sketch\'s C function: its functions, a call built and run, its results; the arguments\' count; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (src) => {
    await (await import('/js/processor-new.js')).createProcessorProject('UnoC', 'arduino-uno');
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    await api.writeFile('UnoC', 'uno/m.ino', src);
    await app.reloadProject();
    await app.openFile('uno/m.ino');
  }, INO);
  await page.waitFor(() => /int add\(int a/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the sketch, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'half']);
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'a, b');
  // a call: built in the page's worker (Silinx's avr-gcc, downloaded once), run
  await page.fill(`${P} .try-routine-regs`, '200, 100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 3, [P], { what: 'its results', timeout: 180000 });
  assert.deepEqual(await shown(page), ['add(200, 100) returned 300 after 108 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: D13 z → 1.']);
  await page.waitConsole(/^Try it uno\/m\.ino: add\(200, 100\) returned 300 after 108 cycle\(s\)\.$/m);
  // the wrong count of arguments: said, nothing built
  await page.fill(`${P} .try-routine-regs`, '1');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: add takes 2 argument\(s\) \(int a, int b\), not 1$/m);
  // the other function: its placeholder its argument's name
  await page.fill(`${P} .try-routine-pick`, 'half');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'x');
  // Portuguese: its results
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^half\(5\) retornou 2\.5 ao fim de \d+ ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Variáveis globais alteradas: nenhuma.', 'Pinos alterados: nenhum.']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), ['ERROR: Try it: add takes 2 argument(s) (int a, int b), not 1']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 420000 });
