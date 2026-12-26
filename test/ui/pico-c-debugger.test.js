// UI (#9231, after #7068's STM32): a Raspberry Pi Pico's C program in Simulate Device. A new Pico project in C, a breakpoint set
// in main.c's gutter on a gpio_put (pico.h's inline function): Simulate Device builds its firmware first and stops at that
// line, its call stack by the C functions, its registers (R0..R12, SP, LR, PC, xPSR) and its SRAM's rows with its globals'
// labels; Step Over to the next line, Step Out to main; its globals in the waves. Portuguese (the panels' captions). No
// warnings. The bootrom from the tests' shared folder (SILINX_RP2040_CACHE).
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
const DEV = { commit: 'abc1234', date: '2026-12-22 12:00' };

const MAIN = `#include "pico.h"
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  gpio_put(2, count & 1);
  flag ^= 1;
}
int main(void) {
  gpio_init(2); gpio_set_dir(2, GPIO_OUT);
  for (;;) {
    bump(3);
    sleep_us(20);
  }
}
`;
const D = '.doc:not([hidden])';
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const frames = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .sys-frame`)].map((f) => f.textContent), D);
// (a click on the breakpoints' gutter at line `n`, as test/ui/processor-debugger.test.js's)
const gutter = async (page, n) => {
  const at = await page.eval((k) => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === String(k)).getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }, n);
  await page.click(at);
};
const STACK = /^Simulate Device pico: Call stack: /;

uiTest('#9231 a Pico\'s C: a breakpoint on a gpio_put; Simulate Device builds it, stops there, its call stack, registers and SRAM; Step Over, Step Out; its globals in the waves; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  const made = processorProject({ name: 'PicoDbg', files: [] }, 'pico', { languages: { python: 'c' } });
  await makeProject(env, { name: 'PicoDbg', template: 'empty', files: Object.fromEntries(made.writes.map((w) => [w.path, w.path === 'pico/main.c' ? MAIN : w.text])) });
  const pj = await env.server.api('GET', '/api/projects/PicoDbg');
  await env.server.api('PUT', '/api/projects/PicoDbg', { ...pj, fileTree: undefined, board: 'pico', constraints: null, top: '', devices: made.project.devices });
  await page.openProject('PicoDbg');
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('pico/main.c'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  await gutter(page, 6);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device pico: Call stack: bump \(pico\/main\.c:6\) ← main \(pico\/main\.c:12\) ← Reset_Handler\.$/m, { timeout: 90000 });
  assert.ok((await lines(page)).some((l) => /^Building pico's firmware first/.test(l)), (await lines(page)).join('\n'));
  assert.deepEqual((await frames(page)).slice(0, 2), ['bump pico/main.c:6', 'main pico/main.c:12']);
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-reg[data-node="pico"] .sys-reg-v`), [D], { what: 'the registers' });
  const regs = await page.eval((d) => [...document.querySelectorAll(`${d} .sys-reg[data-node="pico"] .sys-reg-v`)].map((v) => v.dataset.reg), D);
  assert.deepEqual(regs, [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR', 'PC', 'xPSR']);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /count\+0/);
  // Step Over: the next line of bump; Step Out: back in main, after the call
  for (const [b, want] of [['over', 'bump (pico/main.c:7) ← main (pico/main.c:12) ← Reset_Handler.'], ['out', 'main (pico/main.c:13) ← Reset_Handler.']]) {
    const n = (await lines(page)).filter((l) => STACK.test(l)).length;
    await page.click(`${D} .sys-step-${b}`);
    await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: `Step ${b}` });
    assert.equal((await lines(page)).filter((l) => STACK.test(l))[n], `Simulate Device pico: Call stack: ${want}`);
  }
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de pico', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await page.click(`${D} .sys-waves`);
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:PicoDbg' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const sigs = await page.eval(() => window.SilinxApp.findDoc('syswaves:PicoDbg').view.state.rows.filter((r) => /\.vars\./.test(r.sig?.path ?? '')).map((r) => [r.sig.path, r.sig.t.w]));
  for (const [n, w] of [['count', 32], ['flag', 8]]) assert.ok(sigs.some(([p, x]) => p === `PicoDbg.pico.vars.${n}` && x === w), JSON.stringify(sigs));
  assert.deepEqual(page.console.filter((c) => /^(error|warn)/.test(c.type)).map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
