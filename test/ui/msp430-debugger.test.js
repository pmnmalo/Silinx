// UI (#7071, after #7068's STM32): an MSP430 LaunchPad's C program in Simulate Device. An MSP-EXP430G2ET's project, its
// main.c built by TI's msp430-elf-gcc in WebAssembly (as its Build: its .hex the node's firmware, its ELF kept in
// build/nodes/g2et/), a breakpoint set in main.c's gutter: Simulate Device stops at that line, its call stack by the C
// functions, its registers (R4..R15, PC, SP, SR) and its RAM's rows with its globals' labels; Step Out to main; its globals
// in the waves (its registers' waves: test/c-debug-msp430.test.js checks them in the MCP's VCD). Portuguese (the panels'
// captions). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest, writeWs } from './harness.js';
import { nodeMsp430 } from '../../core/bench-plan.js';
import { buildMsp430Node } from '../../core/msp430-device-build.js';
import { debugElfPath, elfText } from '../../core/c-debug.js';
import { MSP430_GCC } from '../../core/msp430-gcc-pin.js';

process.env.SILINX_MSP430_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-msp430-gcc-tests', MSP430_GCC.version);
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const MAIN = `#include <msp430.h>
volatile unsigned count;
volatile unsigned char flag;
__attribute__((noinline)) void bump(unsigned n) {
  count += n;
  flag ^= 1;
}
int main(void) {
  WDTCTL = WDTPW | WDTHOLD;
  for (;;) {
    bump(3);
    P1OUT ^= 1;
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
const STACK = /^Simulate Device g2et: Call stack: /;

uiTest('#7071 an MSP430\'s C: a breakpoint on its line; Simulate Device stops there, its call stack, registers and RAM; Step Out; its globals in the waves; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'MspDbg', 'msp-exp430g2et');
  // (its main.c built by msp430-elf-gcc here: its .hex, its ELF where its Build keeps it)
  const node = { id: 'g2et', kind: 'mcu', board: 'msp-exp430g2et', firmware: 'g2et/g2et.hex' };
  const { serverMsp430Gcc } = await import('../../server/msp430-gcc.js');
  const r = await buildMsp430Node(await serverMsp430Gcc({ log: () => {} }), node, nodeMsp430(node, ['g2et/main.c']), async () => MAIN);
  assert.equal(r.ok, true, r.error);
  await writeWs(env, 'MspDbg', 'g2et/main.c', MAIN);
  await writeWs(env, 'MspDbg', 'g2et/g2et.hex', r.hex);
  await writeWs(env, 'MspDbg', debugElfPath('g2et'), elfText(r.elf));
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('file:g2et/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    await (await import('/js/app.js')).app.reloadProject();
  });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('g2et/main.c'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  await gutter(page, 5);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device g2et: Call stack: bump \(g2et\/main\.c:5\) ← main \(g2et\/main\.c:11\) ← __crt0_call_main\.$/m, { timeout: 90000 });
  assert.deepEqual((await frames(page)).slice(0, 2), ['bump g2et/main.c:5', 'main g2et/main.c:11']);
  // (its registers: the MSP430's R4..R15, PC, SP, SR; its RAM's rows, flag at 0x0200)
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-reg[data-node="g2et"] .sys-reg-v`), [D], { what: 'the registers' });
  const regs = await page.eval((d) => [...document.querySelectorAll(`${d} .sys-reg[data-node="g2et"] .sys-reg-v`)].map((v) => v.dataset.reg), D);
  assert.deepEqual(regs, [...Array.from({ length: 12 }, (_, i) => `R${i + 4}`), 'PC', 'SP', 'SR']);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /0x0200 .*flag\+0 count\+2/);
  // Step Out: back in main, after the call
  const n = (await lines(page)).filter((l) => STACK.test(l)).length;
  await page.click(`${D} .sys-step-out`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: 'the stop in main' });
  assert.equal((await lines(page)).filter((l) => STACK.test(l))[n], 'Simulate Device g2et: Call stack: main (g2et/main.c:12) ← __crt0_call_main.');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the panels' captions
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de g2et', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // its globals in the waves, each its width
  await page.click(`${D} .sys-waves`);
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:MspDbg' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const sigs = await page.eval(() => window.SilinxApp.findDoc('syswaves:MspDbg').view.state.rows.filter((r) => /\.vars\./.test(r.sig?.path ?? '')).map((r) => [r.sig.path, r.sig.t.w]));
  assert.deepEqual(sigs, [['MspDbg.g2et.vars.flag', 8], ['MspDbg.g2et.vars.count', 16]]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
