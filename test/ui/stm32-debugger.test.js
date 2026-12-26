// UI (#7068, after #7069's PIC24 C): an STM32's C program in Simulate Device. A Nucleo-F401RE's project, its main.c built by
// clang (as the browser edition's Build: its .hex the node's firmware, its ELF kept in build/nodes/nucleo/), a breakpoint
// set in main.c's gutter: Simulate Device stops at that line, its call stack by the C functions, its registers (R0..R12, SP,
// LR, PC, xPSR) and its SRAM's rows with its globals' labels; Step Out to main; its globals in the waves (its registers'
// waves, in their tree, unshown at first: test/c-debug-stm32.test.js checks them in the MCP's VCD).
// Portuguese (the panels' captions). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs } from './harness.js';
import { clangRun } from '../stm32-lib.mjs';
import { nodeStm32 } from '../../core/bench-plan.js';
import { buildStm32Node } from '../../core/stm32-device-build.js';
import { debugElfPath, elfText } from '../../core/c-debug.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const MAIN = `#include "stm32.h"
volatile uint32_t count;
volatile uint8_t flag;
__attribute__((noinline)) void bump(uint32_t n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  RCC->AHB1ENR |= RCC_AHB1ENR_GPIOAEN;
  for (;;) {
    bump(3);
    GPIOA->ODR ^= 1;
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
const STACK = /^Simulate Device nucleo: Call stack: /;

uiTest('#7068 an STM32\'s C: a breakpoint on its line; Simulate Device stops there, its call stack, registers and SRAM; Step Out; its globals in the waves; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'StmDbg', 'nucleo-f401re');
  // (its main.c built by clang here: its .hex, its ELF where its Build keeps it)
  const node = { id: 'nucleo', kind: 'mcu', board: 'nucleo-f401re', firmware: 'nucleo/build/nucleo.hex' };
  const r = await buildStm32Node(node, nodeStm32(node, ['nucleo/main.c']), async () => MAIN, clangRun);
  assert.equal(r.ok, true, r.error);
  await writeWs(env, 'StmDbg', 'nucleo/main.c', MAIN);
  await writeWs(env, 'StmDbg', 'nucleo/build/nucleo.hex', r.hex);
  await writeWs(env, 'StmDbg', debugElfPath('nucleo'), elfText(r.elf));
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('file:nucleo/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    await (await import('/js/app.js')).app.reloadProject();
  });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('nucleo/main.c'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  await gutter(page, 5);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device nucleo: Call stack: bump \(nucleo\/main\.c:5\) ← main \(nucleo\/main\.c:11\) ← Reset_Handler\.$/m, { timeout: 90000 });
  assert.deepEqual((await frames(page)).slice(0, 2), ['bump nucleo/main.c:5', 'main nucleo/main.c:11']);
  // (its registers: the Cortex-M's; its SRAM's rows, count at 0x20000000)
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-reg[data-node="nucleo"] .sys-reg-v`), [D], { what: 'the registers' });
  const regs = await page.eval((d) => [...document.querySelectorAll(`${d} .sys-reg[data-node="nucleo"] .sys-reg-v`)].map((v) => v.dataset.reg), D);
  assert.deepEqual(regs, [...Array.from({ length: 13 }, (_, i) => `R${i}`), 'SP', 'LR', 'PC', 'xPSR']);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /0x20000000 .*count\+0/);
  // Step Out: back in main, after the call
  const n = (await lines(page)).filter((l) => STACK.test(l)).length;
  await page.click(`${D} .sys-step-out`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: 'the stop in main' });
  assert.equal((await lines(page)).filter((l) => STACK.test(l))[n], 'Simulate Device nucleo: Call stack: main (nucleo/main.c:12) ← Reset_Handler.');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the panels' captions
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de nucleo', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // its globals in the waves, each its width
  await page.click(`${D} .sys-waves`);
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:StmDbg' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const sigs = await page.eval(() => window.SilinxApp.findDoc('syswaves:StmDbg').view.state.rows.filter((r) => /\.vars\./.test(r.sig?.path ?? '')).map((r) => [r.sig.path, r.sig.t.w]));
  assert.deepEqual(sigs, [['StmDbg.nucleo.vars.count', 32], ['StmDbg.nucleo.vars.flag', 8]]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
