// UI (#12187, after #7071's MSP430): a PIC32's C program in Simulate Device. The Explorer 16/32's project with the
// PIC32MX360F512L, its main.c built by GNU GCC in WebAssembly (as its Build: its .hex the node's firmware, its ELF kept in
// build/nodes/pic32/), a breakpoint set in main.c's gutter, in a function an interrupt calls: Simulate Device stops at that
// line, its call stack by the C functions, its registers (at..ra, HI, LO, PC) and its RAM's rows with its globals' labels;
// Step Out to the interrupt's function; its globals in the waves. Portuguese (the panels' captions). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, writeWs } from './harness.js';
import { buildFiles } from '../mips-gcc-lib.mjs';
import { debugElfPath, elfText } from '../../core/c-debug.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const MAIN = `#include <xc.h>
#include <sys/attribs.h>
#pragma config FWDTEN = OFF
volatile unsigned ticks;
volatile unsigned char flag;
__attribute__((noinline)) void bump(unsigned n) {
    ticks += n;
    flag ^= 1;
}
void __ISR(_TIMER_1_VECTOR, IPL4SOFT) tick(void) {
    bump(3);
    IFS0CLR = _IFS0_T1IF_MASK;
}
int main(void) {
    PR1 = 400;
    IPC1bits.T1IP = 4;
    IEC0SET = _IEC0_T1IE_MASK;
    INTCONbits.MVEC = 1;
    __builtin_enable_interrupts();
    T1CON = 0x8000;
    for (;;) { }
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
const STACK = /^Simulate Device pic32: Call stack: /;

uiTest('#12187 a PIC32\'s C: a breakpoint in a function its interrupt calls; Simulate Device stops there, its call stack, registers and RAM; Step Out; its globals in the waves; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'PicDbg', 'explorer-1632-pic32');
  // (its main.c built by GNU GCC here: its .hex, its ELF where its Build keeps it)
  const r = await buildFiles({ 'main.c': MAIN });
  assert.deepEqual([r.ok, r.errors, r.warnings], [true, 0, 0], r.lines.join('\n'));
  await writeWs(env, 'PicDbg', 'pic32/main.c', MAIN);
  await writeWs(env, 'PicDbg', 'pic32/build/pic32.hex', r.hex);
  await writeWs(env, 'PicDbg', debugElfPath('pic32'), elfText(r.elf));
  await page.eval(async () => {
    const d = window.SilinxApp.findDoc('file:pic32/main.c');
    if (d) await window.SilinxApp.closeDoc(d);
    await (await import('/js/app.js')).app.reloadProject();
  });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('pic32/main.c'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  await gutter(page, 7);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device pic32: Call stack: bump \(pic32\/main\.c:7\) ← tick \(pic32\/main\.c:11\) ← __silinx_interrupt ← main \(pic32\/main\.c:21\) ← __silinx_start\.$/m, { timeout: 90000 });
  assert.deepEqual((await frames(page)).slice(0, 2), ['bump pic32/main.c:7', 'tick pic32/main.c:11']);
  // (its registers: the PIC32's at to ra, HI, LO and PC; its RAM's rows, its globals at the RAM's start)
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-reg[data-node="pic32"] .sys-reg-v`), [D], { what: 'the registers' });
  const regs = await page.eval((d) => [...document.querySelectorAll(`${d} .sys-reg[data-node="pic32"] .sys-reg-v`)].map((v) => v.dataset.reg), D);
  assert.deepEqual(regs, [...'at v0 v1 a0 a1 a2 a3 t0 t1 t2 t3 t4 t5 t6 t7 s0 s1 s2 s3 s4 s5 s6 s7 t8 t9 k0 k1 gp sp fp ra'.split(' '), 'HI', 'LO', 'PC']);
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /0x80000000 .*flag\+\d+.*ticks\+\d+|0x80000000 .*ticks\+\d+.*flag\+\d+/);
  // Step Out: back in the interrupt's function, after the call
  const n = (await lines(page)).filter((l) => STACK.test(l)).length;
  await page.click(`${D} .sys-step-out`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: 'the stop in tick' });
  assert.equal((await lines(page)).filter((l) => STACK.test(l))[n], 'Simulate Device pic32: Call stack: tick (pic32/main.c:12) ← __silinx_interrupt ← main (pic32/main.c:21) ← __silinx_start.');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the panels' captions
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de pic32', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // its globals in the waves, each its width
  await page.click(`${D} .sys-waves`);
  await page.waitFor(() => window.Silinx.active?.id === 'syswaves:PicDbg' && document.querySelector('.doc:not([hidden]) .isim'), [], { what: 'the waves' });
  const sigs = await page.eval(() => window.SilinxApp.findDoc('syswaves:PicDbg').view.state.rows.filter((r) => /\.vars\./.test(r.sig?.path ?? '')).map((r) => [r.sig.path, r.sig.t.w]));
  assert.deepEqual(sigs.sort(), [['PicDbg.pic32.vars.flag', 8], ['PicDbg.pic32.vars.ticks', 32]]);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
