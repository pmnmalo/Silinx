// UI (#9231, after #7081's STM32): Try it a C function of a Raspberry Pi Pico in the code editor: its main.c's Try it, its
// functions, the arguments' names as its placeholder; Call: the program built with a caller by clang in the page's worker
// (the editor's text), the function run on rp2040js in the page, its result, globals, pins and cycles in the panel, its
// line and clang's warning in the console; the wrong count of arguments said; a Pico's .s: no Try it button. Portuguese.
// The bootrom from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { processorProject } from '../../core/processor-board.js';
import { setupUi, uiTest, makeProject } from './harness.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const MAIN = `#warning check me
#include "pico.h"
volatile uint32_t total;
int add(int a, int b) { total += a; return a + b; }
void led(int on) { gpio_init(25); gpio_set_dir(25, GPIO_OUT); gpio_put(25, on); }
int main(void) {
  for (;;) add(1, 2);
}
`;
const TWICE = '.syntax unified\n.thumb\n.global twice\n.thumb_func\ntwice: lsls r0, r0, #1\n  bx lr\n';
const P = '.doc:not([hidden]) .try-routine';
const shown = (page) => page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-line`)].map((l) => l.textContent), P);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));

const open = async (page, file, text) => {
  await page.eval(async (f) => (await import('/js/app.js')).app.openFile(f), file);
  await page.waitFor((t) => (document.querySelector('.doc:not([hidden]) .cm-content')?.textContent ?? '').includes(t), [text], { what: file });
};

uiTest('#9231 Try it a Pico\'s C function: its functions, a call built by clang in the page and run, its results, its warning; the arguments\' count; none for its .s; Portuguese', E, async (page) => {
  const made = processorProject({ name: 'PicoTry', files: [] }, 'pico', { languages: { python: 'c' } });
  await makeProject(env, { name: 'PicoTry', template: 'empty', files: { ...Object.fromEntries(made.writes.map((w) => [w.path, w.path === 'pico/main.c' ? MAIN : w.text])), 'pico/twice.s': TWICE } });
  const pj = await env.server.api('GET', '/api/projects/PicoTry');
  await env.server.api('PUT', '/api/projects/PicoTry', { ...pj, fileTree: undefined, board: 'pico', constraints: null, top: '', devices: made.project.devices });
  await page.openProject('PicoTry');
  await open(page, 'pico/twice.s', 'lsls');
  assert.equal(await page.eval(() => !!document.querySelector('.doc:not([hidden]) .try-routine-btn')), false);
  await open(page, 'pico/main.c', 'int add(int a');
  await page.click('.doc:not([hidden]) .try-routine-btn');
  await page.waitFor((p) => !!document.querySelector(`${p} .try-routine-pick option`), [P], { what: 'the panel' });
  assert.deepEqual(await page.eval((p) => [...document.querySelectorAll(`${p} .try-routine-pick option`)].map((o) => o.value), P), ['add', 'led']);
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
  await page.waitConsole(/^Try it pico\/main\.c: add\(200, 100\) returned 300 after \d+ cycle\(s\)\.$/m);
  // the wrong count of arguments: said, nothing built
  await page.fill(`${P} .try-routine-pick`, 'led');
  await page.click(`${P} .try-routine-call`);
  await page.waitConsole(/^ERROR: Try it: led takes 1 argument\(s\) \(int on\), not 2$/m);
  // Portuguese: a pin, the LED's GP25 driven high
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  assert.equal(await page.eval((p) => document.querySelector(`${p} .try-routine-call`).title, P), 'Construir o programa com uma chamada pelo clang e chamar a função');
  await page.fill(`${P} .try-routine-regs`, '1');
  await page.click(`${P} .try-routine-call`);
  await page.waitFor((p) => /^led\(1\) retornou ao fim de \d+ ciclo\(s\)\.$/.test(document.querySelector(`${p} .try-routine-line`)?.textContent ?? ''), [P], { what: 'led\'s results in Portuguese', timeout: 120000 });
  assert.deepEqual((await shown(page)).slice(1), ['Variáveis globais alteradas: nenhuma.', 'Pinos alterados: GP25 0 → 1.']);
  await page.waitConsole(/^Experimentar pico\/main\.c: led construída pelo clang…$/m);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // (clang's warning at each build; the one error the count's)
  const said = (await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l));
  assert.deepEqual([...new Set(said)], ['WARNING: pico/main.c:1:2: check me [-W#warnings]', 'ERROR: Try it: led takes 1 argument(s) (int on), not 2']);
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { timeout: 400000 });
