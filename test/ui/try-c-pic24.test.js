// UI (#6652, #6541's phase 3): Try it a C function of a PIC24 in the code editor: the pic node's main.c's Try it, the green
// Try it panel under the code, its functions (this file's, of scalar parameters), the arguments' names as its
// placeholder; Call: the program built with a caller by XC16 on the local server (its stand-in: test/fixtures/xc16-stub,
// config.json's paths.xc16; the editor's text, not saved), the function run, its result, globals, pins and cycles in the
// panel, its line and XC16's warning in the console; the wrong count of arguments said. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject } from './harness.js';
import { ROOT } from '../server-helpers.js';
import { TRY_C } from '../fixtures/xc16-stub/try-stub.mjs';

const STUB = path.join(ROOT, 'test/fixtures/xc16-stub/v2.10/bin');
let env;
before(async () => {
  env = await setupUi();
  if (env?.server) fs.writeFileSync(path.join(env.server.configDir, 'config.json'), JSON.stringify({ mode: 'silinx', editor: 'off', paths: { xc16: STUB }, xc16: { mode: 'local' } }));
});
after(async () => { await env?.teardown?.(); });
const E = () => env;

const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#6652 Try it a PIC24\'s C function: its functions, a call built by XC16 on the local server and run, its results, its warning; the arguments\' count; Portuguese', E, async (page) => {
  if (process.platform === 'win32') return;   // (the stand-in for XC16 is a script run by its #! line)
  await makeProject(env, { name: 'PicTry', template: 'uart-fpga-pic24' });
  fs.writeFileSync(path.join(env.server.workspace, 'PicTry', 'pic/main.c'), `#warning check me\n${TRY_C}`);
  await page.openProject('PicTry');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('pic/main.c'));
  await page.waitFor(() => /int add\(int a/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the C, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'sum', 'neg', 'half', 'led', 'forever']);
  assert.deepEqual(await page.eval((p) => [document.querySelector(`${p} .try-routine-regs`).placeholder, document.querySelector(`${p} .try-routine-call`).title], P),
    ['a, b', 'Build the program with a caller by XC16 on the local server and call the function']);
  // a call: built on the local server, run
  await page.fill(`${P} .try-routine-regs`, '200, 100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 3, [P], { what: 'its results', timeout: 60000 });
  assert.deepEqual(await shown(page), ['add(200, 100) returned 300 after 5 cycle(s).', 'Globals changed: count 0 → 1.', 'Pins changed: none.']);
  await page.waitConsole(/^Try it pic\/main\.c: add\(200, 100\) returned 300 after 5 cycle\(s\)\.$/m);
  const all = await lines(page);
  assert.ok(all.includes('Try it pic/main.c: add built by XC16 on the local server…'), all.join('\n'));
  // a pin: RA2 driven high
  await page.fill(`${P} .try-routine-pick`, 'led');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'on');
  await page.fill(`${P} .try-routine-regs`, '1');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^led\(1\)/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'led\'s results', timeout: 60000 });
  assert.deepEqual(await shown(page), ['led(1) returned after 7 cycle(s).', 'Globals changed: none.', 'Pins changed: RA2 z → 1.']);
  // the wrong count of arguments: said, nothing built
  await page.fill(`${P} .try-routine-regs`, '1, 2');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: led takes 1 argument\(s\) \(bool on\), not 2$/m);
  // Portuguese: the button's title, its results, its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).title, P), 'Construir o programa com uma chamada pelo XC16 no servidor local e chamar a função');
  await page.fill(`${P} .try-routine-pick`, 'neg');
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^neg\(5\) retornou -5 ao fim de 4 ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 60000 });
  assert.deepEqual((await shown(page)).slice(1), ['Variáveis globais alteradas: nenhuma.', 'Pinos alterados: nenhum.']);
  await page.waitConsole(/^Experimentar pic\/main\.c: neg construída pelo XC16 no servidor local…$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (XC16's warning at each build, by the project's file and line; the one error the count's)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual([...new Set(said)], ['WARNING: pic/main.c:1:2: #warning check me', 'ERROR: Try it: led takes 1 argument(s) (bool on), not 2']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });
