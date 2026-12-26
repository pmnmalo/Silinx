// UI (#6609, #6541's phase 4a): the debugger's steps on an Arduino's assembly program of routines, one calling another:
// Simulate Device stopped at a breakpoint set in the editor's gutter shows its steps (Step Into, Step Over, Step Out, Run to
// Cursor) and its call stack and memory panels; Step Into enters a call, Step Out leaves it, Step Over runs one through,
// Run to Cursor runs to the editor's cursor's line, each stop and its call stack said in the console; Pause stops the
// processor where it runs. Portuguese (its buttons, its panels). No warnings. An Arduino sketch (#6618, phase 4b): its
// Build (Silinx's avr-gcc, its ELF kept), a breakpoint in its .ino's gutter, Simulate Device stopped at its line, Step Into
// its function, the call stack by the sketch's functions. A PIC24's C (#7069): XC16's output, a breakpoint in its main.c,
// Simulate Device stopped there, its call stack by its functions, Step Out.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setupUi, uiTest } from './harness.js';
import { tryDeviceOnBench } from './try-device.js';
import { avrAssemble } from '../../core/avr-asm.js';
import { AVR_GCC } from '../../core/avr-gcc-pin.js';
import { elfText } from '../../core/c-debug.js';

// (Silinx's avr-gcc, the tests' shared copy)
process.env.SILINX_AVR_GCC_DIR ??= path.join(os.tmpdir(), 'silinx-avr-gcc-tests', AVR_GCC.version);

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const AVR = ['.dseg', 'cnt: .byte 1', 'buf: .byte 3', '.cseg', 'ldi r16, 0x08', 'out 0x3e, r16', 'ldi r16, 0xff', 'out 0x3d, r16', 'ldi r17, 0x20', 'out 0x04, r17',
  'main: rcall blink', 'lds r18, cnt', 'rjmp main', 'blink: out 0x03, r17', 'call wait', 'ret', 'wait: lds r18, cnt', 'inc r18', 'sts cnt, r18', 'ret'];
const D = '.doc:not([hidden])';
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const frames = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .sys-frame`)].map((f) => f.textContent), D);
// (a click on the breakpoints' gutter once its module has loaded, its dot's spacer there, #7021: its place, held from the
// start since #6882, is there in an editor's first milliseconds, when the gutters' elements are at their height's
// estimate until CodeMirror's first measure, and a line number measured then put the click on line 11 on line 8's)
const gutter = async (page, n) => {
  // (its line's number drawn first: an editor marked while hidden, its stopped line's, #9165, is drawn again once shown)
  await page.waitFor((k) => [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].some((e) => e.offsetHeight > 0 && e.textContent === String(k)), [n], { what: `line ${n}'s number` });
  const at = await page.eval((k) => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === String(k)).getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }, n);
  await page.click(at);
};
// the console's lines saying a stop's call stack so far
const STACK = /^Simulate Device \S+: Call stack: /;
const stacks = (page) => lines(page).then((ls) => ls.filter((l) => STACK.test(l)));
// a step's button clicked in the simulation's document, then its stop said: its call stack the console's next one
const stepTo = async (page, cls, line, stack) => {
  const n = (await stacks(page)).length;
  await page.click(`${D} .${cls}`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: `the stop at ${line}`, timeout: 30000 });
  assert.equal((await stacks(page))[n].replace(STACK, ''), `${stack}.`);
  await page.waitFor((d, l) => document.querySelector(`${d} .sys-frame`)?.textContent.endsWith(`:${l}`), [D, line], { what: `stopped at ${line}` });
};

uiTest('#6609 the debugger: Step Into, Step Out, Step Over, Run to Cursor, Pause; the call stack and memory; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'UnoDbg', 'arduino-uno');
  await page.eval(async (src, hex) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('UnoDbg', 'uno/blink.asm', src);
    await api.writeFile('UnoDbg', 'uno/blink.hex', hex);
    await app.reloadProject();
    await app.openFile('uno/blink.asm');
  }, AVR.join('\n'), avrAssemble(AVR).hex);
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /rcall blink/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'the program, its gutter' });
  await gutter(page, 11);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  // (the editor's cursor on line 19, wait's sts, for Run to Cursor)
  await page.eval(() => window.SilinxApp.findDoc('file:uno/blink.asm').editor.setCursor({ line: 18, ch: 0 }));
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device uno: Call stack: main \(uno\/blink\.asm:11\)\.$/m, { timeout: 60000 });
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-step-over:not([hidden])`), [D], { what: 'its steps' });
  assert.deepEqual(await page.eval((d) => ['sys-step', 'sys-step-over', 'sys-step-out', 'sys-run-cursor'].map((c) => document.querySelector(`${d} .${c}`).textContent), D), ['Step Into', 'Step Over', 'Step Out', 'Run to Cursor']);
  assert.deepEqual(await frames(page), ['main uno/blink.asm:11']);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`).textContent, D), 'Call stack of uno');
  // its memory: its labels' row
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-mem-row[data-addr="256"]`).textContent, D), '0x0100 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 00 cnt+0 buf+1');
  await stepTo(page, 'sys-step', 14, 'blink (uno/blink.asm:14) ← main (uno/blink.asm:11)');
  assert.deepEqual(await frames(page), ['blink uno/blink.asm:14', 'main uno/blink.asm:11']);
  await stepTo(page, 'sys-step-out', 12, 'main (uno/blink.asm:12)');
  await stepTo(page, 'sys-step-over', 13, 'main (uno/blink.asm:13)');
  await stepTo(page, 'sys-step-over', 11, 'main (uno/blink.asm:11)');
  await stepTo(page, 'sys-step-over', 12, 'main (uno/blink.asm:12)');
  // (Run to Cursor: its breakpoint at 11 on the way first, then on to the cursor's line)
  await stepTo(page, 'sys-run-cursor', 11, 'main (uno/blink.asm:11)');
  await stepTo(page, 'sys-run-cursor', 19, 'wait (uno/blink.asm:19) ← blink (uno/blink.asm:15) ← main (uno/blink.asm:11)');
  assert.deepEqual(await frames(page), ['wait uno/blink.asm:19', 'blink uno/blink.asm:15', 'main uno/blink.asm:11']);
  // Pause: its breakpoint cleared, Restart, Run, then Pause: stopped where it runs, its steps offered again
  await page.eval(async () => { const { app } = await import('/js/app.js'); await app.openFile('uno/blink.asm'); });
  await gutter(page, 11);
  await page.waitFor(async () => !(window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length, [], { what: 'its breakpoint cleared' });
  await page.eval(() => [...document.querySelectorAll('#task-switch .task-btn')].find((b) => b.dataset.task === 'sim').click());
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-run`), [D], { what: 'the simulation in front' });
  // (Restart: its run made again, with no breakpoint now)
  await page.click(`${D} .sys-restart`);
  await page.waitFor((d) => document.querySelector(`${d} .sys-step`)?.hidden, [D], { what: 'restarted' });
  await page.click(`${D} .sys-run`);
  await page.waitFor((d) => document.querySelector(`${d} .sys-run`)?.textContent === '⏸ Pause', [D], { what: 'running' });
  const n = (await stacks(page)).length;
  await page.click(`${D} .sys-run`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: 'stopped by Pause', timeout: 30000 });
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-step:not([hidden])`), [D], { what: 'its steps after Pause' });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: its buttons and panels
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-step-over`)?.textContent === 'Passar', [D], { what: 'Passar' });
  assert.deepEqual(await page.eval((d) => ['sys-step', 'sys-step-out', 'sys-run-cursor'].map((c) => document.querySelector(`${d} .${c}`).textContent).concat(document.querySelector(`${d} .sys-stack .sys-reg-cap`).textContent, document.querySelector(`${d} .sys-mem .sys-reg-cap`).textContent), D),
    ['Entrar', 'Sair', 'Correr até ao Cursor', 'Pilha de chamadas de uno', 'Memória de uno']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

const INO = ['int count = 0;', '__attribute__((noinline)) int add(int a, int b) {', '  count++;', '  return a + b;', '}', 'void setup() {', '  pinMode(13, OUTPUT);', '}',
  'void loop() {', '  int s = add(count, 2);', '  digitalWrite(13, s & 1);', '}', ''].join('\n');

uiTest('#6618 an Arduino sketch: Build keeps its ELF; a breakpoint on its .ino\'s line; Simulate Device stops there, Step Into its function', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'UnoC', 'arduino-uno');
  await page.eval(async (src) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.deleteFile('UnoC', 'uno/blink.asm');
    await api.writeFile('UnoC', 'uno/blink.ino', src);
    await app.reloadProject();
  }, INO);
  // Build: by Silinx's avr-gcc, its ELF kept
  await page.implementation();
  await page.waitFor(() => [...document.querySelectorAll('#procs .lbl')].some((l) => l.textContent === 'Build'), [], { what: 'Build' });
  await page.eval(() => [...document.querySelectorAll('#procs .row')].find((r) => r.querySelector('.lbl').textContent === 'Build').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitConsole(/^Process "Build \(uno\)" completed successfully$/m, { timeout: 240000 });
  assert.ok(fs.existsSync(path.join(env.server.workspace, 'UnoC', 'build/nodes/uno/firmware.elf.b64')));
  // (the editor in front: the Edit task's)
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('uno/blink.ino'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /int add\(int a/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'the sketch, its gutter' });
  await gutter(page, 10);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device uno: Call stack: loop \(uno\/blink\.ino:10\) ← main\.$/m, { timeout: 60000 });
  assert.deepEqual(await frames(page), ['loop uno/blink.ino:10', 'main']);
  // (#9165: its stop under the Simulate task's filter, Simulation, shown; its line marked in its editor; its registers)
  const seen = () => page.eval(() => [...document.querySelectorAll('#console-log .ln')].filter((l) => l.getClientRects().length).map((l) => l.textContent));
  assert.ok((await seen()).some((l) => /^Simulate Device uno: uno stopped at uno\/blink\.ino:10, at /.test(l)), (await seen()).join(' | '));
  const marked = () => page.eval(() => [...window.SilinxApp.findDoc('file:uno/blink.ino').editor.view.dom.querySelectorAll('.xl-stop-line')].map((l) => l.textContent));
  const regs = () => page.eval((d) => [...document.querySelectorAll(`${d} .sys-regs:not(.sys-dbg) .sys-reg .sys-reg-cap`)].map((c) => c.textContent.replace(/ at .*/, '')), D);
  assert.deepEqual([await marked(), await regs()], [['  int s = add(count, 2);'], ['Registers of uno']]);
  await stepTo(page, 'sys-step', 3, 'add (uno/blink.ino:3) ← loop (uno/blink.ino:10) ← main');
  // (after a step: its new line marked, its registers still shown, at its new time)
  await page.waitFor(() => [...window.SilinxApp.findDoc('file:uno/blink.ino').editor.view.dom.querySelectorAll('.xl-stop-line')].map((l) => l.textContent).join() === '  count++;', [], { what: 'line 3 marked' });
  assert.deepEqual(await regs(), ['Registers of uno']);
  await stepTo(page, 'sys-step-over', 5, 'add (uno/blink.ino:5) ← loop (uno/blink.ino:10) ← main');   // (its return's line compiled into its closing brace's)
  assert.deepEqual(await regs(), ['Registers of uno']);
  // (its global in the memory: count)
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /count\+0/);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 400000 });

const PY = ['from machine import Pin', 'import time', 'led = Pin(2, Pin.OUT)', 'count = 0', 'def bump(n):', '    global count', '    count += n', '    return count',
  'def tick():', '    led.value(1)', '    bump(2)', '    led.value(0)', 'while True:', '    tick()', '    time.sleep_ms(1)', ''].join('\n');

uiTest('#6619 an ESP32\'s MicroPython: a breakpoint on its line; Simulate Device stops there, Step Into, Step Out; its call stack and variables; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'EspDbg', 'esp32-devkitc');
  const file = await page.eval(async (src) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const { filesState } = await import('/js/state-files.js');
    const f = (filesState.fileTree || []).find((x) => /\.py$/.test(x));
    const d = window.SilinxApp.findDoc(`file:${f}`);
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('EspDbg', f, src);
    await app.reloadProject();
    await app.openFile(f);
    return f;
  }, PY);
  const top = file.split('/').pop().replace(/\.py$/, '');
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /def bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'the program, its gutter' });
  await gutter(page, 14);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-frame`), [D], { what: 'stopped', timeout: 60000 });
  assert.deepEqual(await frames(page), [`${top} ${file}:14`]);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-var[data-var="count"]`).textContent, D), 'count = 0');
  await stepTo(page, 'sys-step', 10, `tick (${file}:10) ← ${top} (${file}:14)`);
  await stepTo(page, 'sys-step-over', 11, `tick (${file}:11) ← ${top} (${file}:14)`);
  await stepTo(page, 'sys-step-over', 12, `tick (${file}:12) ← ${top} (${file}:14)`);
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sys-var[data-var="count"]`).textContent, D), 'count = 2');
  await stepTo(page, 'sys-step-out', 15, `${top} (${file}:15)`);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-vars .sys-reg-cap`)?.textContent === 'Variáveis de esp32', [D], { what: 'Variáveis' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

uiTest('#6627 #8051 #8503 Try it\'s Pause (on the bench): the processor stopped where it runs, its panels in the side panel, Step Into, Run on; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'UnoEmu', 'arduino-uno');
  await page.eval(async (src, hex) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('UnoEmu', 'uno/blink.asm', src);
    await api.writeFile('UnoEmu', 'uno/blink.hex', hex);
    await app.reloadProject();
  }, AVR.join('\n'), avrAssemble(AVR).hex);
  await page.click('#task-switch .task-btn[data-task="edit"]');
  // (its Try it, the device's, on the bench's drawing, #8372, #8503: its debugger's panels in its Try it panel)
  await tryDeviceOnBench(page, 'uno');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sysemu-run')?.textContent.includes('⏸'), [], { what: 'running', timeout: 60000 });
  // Pause: stopped where it runs, said; its panels and its steps
  const n = (await stacks(page)).length;
  await page.click(`${D} .sysemu-run`);
  await page.waitFor((k) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: uno: Call stack: /.test(l.textContent)).length > 0, [n], { what: 'stopped by Pause', timeout: 30000 });
  assert.match((await lines(page)).find((l) => /^Try it: uno: uno stopped at /.test(l)), /^Try it: uno: uno stopped at uno\/blink\.asm:(11|12|13|14|15|16|17|18|19|20), at .+\.$/);
  await page.waitFor((d) => !document.querySelector(`${d} .sysemu-dbg-cap`).hidden && !!document.querySelector(`${d} .sysemu-dbg .sys-frame`) && !document.querySelector(`${d} .sys-step`).hidden, [D], { what: 'its panels and steps' });
  assert.equal(await page.eval((d) => document.querySelector(`${d} .sysemu-dbg .sys-mem-row[data-addr="256"] .sys-mem-labels`)?.textContent.trim(), D), 'cnt+0 buf+1');
  assert.ok(await page.eval((d) => !!document.querySelector(`${d} .sysemu-dbg .sys-reg-v[data-reg="PC"]`), D));
  // Step Into: one line on, stopped again
  const k = (await lines(page)).filter((l) => /^Try it: uno: Call stack: /.test(l)).length;
  await page.click(`${D} .sys-step`);
  await page.waitFor((j) => [...document.querySelectorAll('#console-log .ln')].filter((l) => /^Try it: uno: Call stack: /.test(l.textContent)).length > j, [k], { what: 'a step', timeout: 30000 });
  // Run: on in real time, its panels gone
  await page.click(`${D} .sysemu-run`);
  await page.waitFor((d) => document.querySelector(`${d} .sysemu-run`)?.textContent.includes('⏸') && document.querySelector(`${d} .sysemu-dbg-cap`).hidden, [D], { what: 'running again' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sysemu-dbg-cap`)?.textContent === 'Depurador', [D], { what: 'Depurador' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

// #7069: a PIC24's C program, XC16's output (test/fixtures/xc16-vars, cut to our code: its .hex the node's firmware, its
// ELF kept as its Build keeps it), a breakpoint in main.c's gutter, Simulate Device stopped at the C line, Step Out to main; Portuguese
const XC16 = path.join(import.meta.dirname, '../fixtures/xc16-vars');

uiTest('#7069 a PIC24\'s C: a breakpoint on its line; Simulate Device stops there, its call stack by its functions, Step Out; its globals in the memory; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  // (the blinky example's project, its firmware pic/build/blinky.hex; its assembly replaced by the C, its .hex by XC16's of it,
  // its ELF where its Build keeps it)
  await page.eval(async (n, b, ex) => (await import('/js/processor-new.js')).createProcessorProject(n, b, null, ex), 'PicC', 'explorer-1632', 'blinky-pic24');
  await page.eval(async (src, hex, elf) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const { filesState } = await import('/js/state-files.js');
    for (const f of (filesState.fileTree || []).filter((x) => /^pic\/.*\.(asm|s)$/.test(x))) {
      const d = window.SilinxApp.findDoc(`file:${f}`);
      if (d) await window.SilinxApp.closeDoc(d);
      await api.deleteFile('PicC', f);
    }
    await api.writeFile('PicC', 'pic/main.c', src);
    await api.writeFile('PicC', 'pic/build/blinky.hex', hex);
    await api.writeFile('PicC', 'build/nodes/pic/firmware.elf.b64', elf);
    await app.reloadProject();
  }, fs.readFileSync(path.join(XC16, 'main.c'), 'utf8'), fs.readFileSync(path.join(XC16, 'vars.hex'), 'utf8'), elfText(new Uint8Array(fs.readFileSync(path.join(XC16, 'vars.elf')))));
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.eval(async () => (await import('/js/app.js')).app.openFile('pic/main.c'));
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /static void bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'main.c, its gutter' });
  await gutter(page, 13);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device pic: Call stack: bump \(pic\/main\.c:13\) ← main \(pic\/main\.c:21\)\.$/m, { timeout: 60000 });
  assert.deepEqual(await frames(page), ['bump pic/main.c:13', 'main pic/main.c:21']);
  // (its globals in the memory: count8 at 0x800)
  assert.match(await page.eval((d) => document.querySelector(`${d} .sys-mem`).textContent, D), /count8\+0/);
  await stepTo(page, 'sys-step-out', 22, 'main (pic/main.c:22)');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sys-stack .sys-reg-cap`)?.textContent === 'Pilha de chamadas de pic', [D], { what: 'Pilha de chamadas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
