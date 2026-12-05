// UI (#7081, #6576 for the STM32 boards): Try it a C function of an STM32 in the code editor: a Nucleo-F401RE's main.c's
// Try it, the green Try it panel under the code, its functions (this file's, of scalar parameters), the arguments' names
// as its placeholder; Call: the program built with a caller by clang in the page's worker (@silinx/clang-arm, served
// here as the published editions download it; the editor's text, not saved), the function run on the emulated STM32,
// its result, globals, pins and cycles in the panel, its line and clang's warning in the console; the wrong count of
// arguments said. Portuguese.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MAIN = `#include "stm32.h"
volatile uint32_t total;
int add(int a, int b) { total += a; return a + b; }
int16_t neg(int16_t x) { return -x; }
void led(int on) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  GPIOA->MODER = (GPIOA->MODER & ~GPIO_MODER_MODER5) | GPIO_MODER_MODER5_0;
  GPIOA->ODR = on ? GPIO_ODR_OD5 : 0;
}
int main(void) {
  for (;;) add(1, 2);
}
`;
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

uiTest('#7081 Try it an STM32\'s C function: its functions, a call built by clang in the page and run, its results, its warning; the arguments\' count; Portuguese', E, async (page) => {
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'StmTry', 'nucleo-f401re');
  await page.eval(async (src) => {
    const d = window.SilinxApp.findDoc('file:nucleo/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    const { api } = await import('/js/api.js');
    await api.writeFile('StmTry', 'nucleo/main.c', src);
    await (await import('/js/app.js')).app.reloadProject();
  }, `#warning check me\n${MAIN}`);
  // (clang-arm's bundle served by this server's /vendor/clang-arm, as the editions' LAYOUT says)
  await page.eval(() => { globalThis.SILINX_ASSETS = new URL('/', location.href).href; });
  await page.eval(async () => (await import('/js/app.js')).app.openFile('nucleo/main.c'));
  await page.waitFor(() => /int add\(int a/.test(document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '') && !!document.querySelector('.doc:not([hidden]) .try-routine-btn'), [], { what: 'the C, its Try it' });
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'neg', 'led']);
  assert.deepEqual(await page.eval((p) => [document.querySelector(`${p} .try-routine-regs`).placeholder, document.querySelector(`${p} .try-routine-call`).title], P),
    ['a, b', 'Build the program with a caller by clang and call the function']);
  // a call: built in the page, run
  await page.fill(`${P} .try-routine-regs`, '200, 100');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => document.querySelectorAll(`${p} .try-routine-line`).length === 3, [P], { what: 'its results', timeout: 240000 })
    .catch(async (e) => { throw new Error(`${e.message}\n${(await lines(page)).slice(-6).join('\n')}`); });
  const [first, ...rest] = await shown(page);
  assert.match(first, /^add\(200, 100\) returned 300 after \d+ cycle\(s\)\.$/);
  assert.deepEqual(rest, ['Globals changed: total 0 → 200.', 'Pins changed: none.']);
  await page.waitConsole(/^Try it nucleo\/main\.c: add\(200, 100\) returned 300 after \d+ cycle\(s\)\.$/m);
  assert.ok((await lines(page)).includes('Try it nucleo/main.c: add built by clang…'));
  // a pin: LD2's PA5 driven high
  await page.fill(`${P} .try-routine-pick`, 'led');
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-regs`).placeholder, P), 'on');
  await page.fill(`${P} .try-routine-regs`, '1');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^led\(1\)/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'led\'s results', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Globals changed: none.', 'Pins changed: PA5 z → 1.']);
  // the wrong count of arguments: said, nothing built
  await page.fill(`${P} .try-routine-regs`, '1, 2');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: led takes 1 argument\(s\) \(int on\), not 2$/m);
  // Portuguese: the button's title, its results, its line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).title, P), 'Construir o programa com uma chamada pelo clang e chamar a função');
  await page.fill(`${P} .try-routine-pick`, 'neg');
  await page.fill(`${P} .try-routine-regs`, '5');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^neg\(5\) retornou -5 ao fim de \d+ ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'its result in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Variáveis globais alteradas: nenhuma.', 'Pinos alterados: nenhum.']);
  await page.waitConsole(/^Experimentar nucleo\/main\.c: neg construída pelo clang…$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (clang's warning at each build, by the project's file and line; the one error the count's)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual([...new Set(said)], ['WARNING: nucleo/main.c:1:2: check me [-W#warnings]', 'ERROR: Try it: led takes 1 argument(s) (int on), not 2']);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 400000 });
