// UI (#6649, #6541's phase 4): a Pico's MicroPython debugged, and its CircuitPython (#6722). A breakpoint set in its .py's gutter; Simulate Device stops
// there, Step Into a function, Step Over, Step Out, each stop and its call stack said in the console, its call stack and
// its globals (Variables) in the simulation's document. Emulate Node's Pause (no breakpoint: its program hooked for it)
// stops it where it runs, its panels in the side panel, Step Into, Run on. Portuguese (its panels). No warnings. The
// firmware's files from the tests' shared folder (SILINX_RP2040_CACHE).
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { escRegExp } from '../../core/escape.js';
import { setupUi, uiTest } from './harness.js';
import { tryDeviceOnBench, BENCH_DOC } from './try-device.js';

process.env.SILINX_RP2040_CACHE ??= path.join(os.tmpdir(), 'silinx-rp2040');
let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const D = '.doc:not([hidden])';
const PY = ['from machine import Pin', 'import time', 'led = Pin(25, Pin.OUT)', 'count = 0', 'def bump(n):', '    global count', '    count += n', '    return count',
  'def tick():', '    led.value(1)', '    bump(2)', '    led.value(0)', 'while True:', '    tick()', '    time.sleep_ms(1)', ''].join('\n');

const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const frames = (page) => page.eval((d) => [...document.querySelectorAll(`${d} .sys-frame`)].map((f) => f.textContent), D);
const count = (page, scope) => page.eval((s) => document.querySelector(`${s} .sys-var[data-var="count"]`)?.textContent, scope);
const STACK = /^Simulate Device \S+: Call stack: /;
const stacks = (page, re = STACK) => lines(page).then((ls) => ls.filter((l) => re.test(l)));
// a step's button clicked, then its stop said: its call stack the console's next one
const stepTo = async (page, cls, line, stack) => {
  const n = (await stacks(page)).length;
  await page.click(`${D} .${cls}`);
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what: `the stop at ${line}`, timeout: 60000 });
  assert.equal((await stacks(page))[n].replace(STACK, ''), `${stack}.`);
  await page.waitFor((d, l) => document.querySelector(`${d} .sys-frame`)?.textContent.endsWith(`:${l}`), [D, line], { what: `stopped at ${line}` });
};
// a Pico's project with its .py, open in the editor: its path
async function picoProject(page, name, { runtime = null, py = PY } = {}) {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await page.eval(async (n, b, rt) => (await import('/js/processor-new.js')).createProcessorProject(n, b, rt ?? undefined), name, 'pico', runtime);
  return page.eval(async (n, src) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const { filesState } = await import('/js/state-files.js');
    const f = (filesState.fileTree || []).find((x) => /\.py$/.test(x));
    const d = window.SilinxApp.findDoc(`file:${f}`);
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile(n, f, src);
    // (Simulate's run long enough for CircuitPython's start, some 300 ms of the Pico's)
    const pj = await api.project(n);
    delete pj.fileTree;
    await api.saveProject(n, { ...pj, system: { ...(pj.system ?? {}), simulate: { ...(pj.system?.simulate ?? {}), ms: 1000 } } });
    await app.reloadProject();
    await app.openFile(f);
    return f;
  }, name, py);
}
// a breakpoint set in the open editor's gutter on line `n`, kept in the project
async function breakAt(page, n) {
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /def bump/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'the program, its gutter' });
  const at = await page.eval((k) => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === String(k)).getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }, n);
  await page.click(at);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'its breakpoint kept' });
}
// Simulate Device run, stopped at its first breakpoint
async function simulateNode(page) {
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'Simulate Device' });
  await page.eval(() => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === 'Simulate Device').dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
  await page.waitFor((d) => !!document.querySelector(`${d} .sys-frame`), [D], { what: 'stopped', timeout: 120000 });
}

uiTest('#6649 a Pico\'s MicroPython: a breakpoint on its line; Simulate Device stops there, Step Into, Step Over, Step Out; its call stack and variables; Portuguese', E, async (page) => {
  const file = await picoProject(page, 'PicoDbg');
  const top = file.split('/').pop().replace(/\.py$/, ''), node = file.split('/')[0];
  await breakAt(page, 14);
  await simulateNode(page);
  assert.deepEqual(await frames(page), [`${top} ${file}:14`]);
  assert.equal(await count(page, D), 'count = 0');
  await stepTo(page, 'sys-step', 10, `tick (${file}:10) ← ${top} (${file}:14)`);
  await stepTo(page, 'sys-step-over', 11, `tick (${file}:11) ← ${top} (${file}:14)`);
  await stepTo(page, 'sys-step', 7, `bump (${file}:7) ← tick (${file}:11) ← ${top} (${file}:14)`);
  await stepTo(page, 'sys-step-out', 12, `tick (${file}:12) ← ${top} (${file}:14)`);
  assert.equal(await count(page, D), 'count = 2');
  await stepTo(page, 'sys-step-out', 15, `${top} (${file}:15)`);
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d, n) => document.querySelector(`${d} .sys-vars .sys-reg-cap`)?.textContent === `Variáveis de ${n}`, [D, node], { what: 'Variáveis' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

uiTest('#6649 #8051 #8503 Try it\'s Pause on a Pico (on the bench): its program stopped on its line, its call stack and variables in the side panel, Step Into, Run on; Portuguese', E, async (page) => {
  const file = await picoProject(page, 'PicoEmu');
  const top = file.split('/').pop().replace(/\.py$/, ''), node = file.split('/')[0];
  await page.click('#task-switch .task-btn[data-task="edit"]');
  // (its Try it, the device's, on the bench's drawing, #8372, #8503: its debugger's panels in its Try it panel)
  await tryDeviceOnBench(page, node);
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sysemu-run')?.textContent.includes('⏸'), [], { what: 'running', timeout: 120000 });
  // (its program under way, its MicroPython started (it boots in some 14 ms of the Pico's), so that Pause finds it running:
  // the run's own time, not a fixed 3 s of real time, which a slow runner's run had not reached, #8627)
  await page.waitFor((d) => (window.SilinxApp.findDoc(d)?.circuitEditor?.sim()?.time ?? 0) > 200e6, [BENCH_DOC], { what: 'its run past 200 ms', timeout: 120000 });
  const EMU = /^Try it: \S+: Call stack: /;   // (the device's run's lines, #10766)
  await page.click(`${D} .sysemu-run`);
  await page.waitFor((re) => [...document.querySelectorAll('#console-log .ln')].some((l) => new RegExp(re).test(l.textContent)), [EMU.source], { what: 'stopped by Pause', timeout: 60000 });
  const said = (await lines(page)).find((l) => new RegExp(`^Try it: ${node}: ${node} stopped at `).test(l));
  assert.match(said, new RegExp(`^Try it: ${node}: ${node} stopped at ${escRegExp(file)}:(7|8|10|11|12|14|15), at .+\\.$`));
  assert.match((await stacks(page, EMU))[0], new RegExp(`${top} \\(${escRegExp(file)}:(14|15)\\)\\.$`));
  await page.waitFor((d) => !document.querySelector(`${d} .sysemu-dbg-cap`).hidden && !!document.querySelector(`${d} .sysemu-dbg .sys-frame`) && !document.querySelector(`${d} .sys-step`).hidden, [D], { what: 'its panels and steps' });
  assert.match(await count(page, `${D} .sysemu-dbg`), /^count = \d+$/);
  // Step Into: a line on, stopped again
  const k = (await stacks(page, EMU)).length;
  await page.click(`${D} .sys-step`);
  await page.waitFor((j, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > j, [k, EMU.source], { what: 'a step', timeout: 60000 });
  // Run: on in real time, its panels gone
  await page.click(`${D} .sysemu-run`);
  await page.waitFor((d) => document.querySelector(`${d} .sysemu-run`)?.textContent.includes('⏸') && document.querySelector(`${d} .sysemu-dbg-cap`).hidden, [D], { what: 'running again' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d) => document.querySelector(`${d} .sysemu-dbg-cap`)?.textContent === 'Depurador', [D], { what: 'Depurador' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });

const CP = ['import board', 'import digitalio', 'import time', 'led = digitalio.DigitalInOut(board.LED)', 'led.direction = digitalio.Direction.OUTPUT', 'count = 0',
  'def bump(n):', '    global count', '    count += n', '    return count', 'def tick():', '    led.value = True', '    bump(2)', '    led.value = False',
  'while True:', '    tick()', '    time.sleep(0.001)', ''].join('\n');

uiTest('#6722 a Pico\'s CircuitPython: a breakpoint on its code.py\'s line; Simulate Device stops there, Step Into, Step Out; its call stack and variables; Portuguese', E, async (page) => {
  const file = await picoProject(page, 'PicoCp', { runtime: 'circuitpython', py: CP });
  assert.match(file, /code\.py$/);
  const node = file.split('/')[0];
  await breakAt(page, 16);
  await simulateNode(page);
  assert.deepEqual(await frames(page), [`code ${file}:16`]);
  assert.equal(await count(page, D), 'count = 0');
  await stepTo(page, 'sys-step', 12, `tick (${file}:12) ← code (${file}:16)`);
  await stepTo(page, 'sys-step-over', 13, `tick (${file}:13) ← code (${file}:16)`);
  await stepTo(page, 'sys-step', 9, `bump (${file}:9) ← tick (${file}:13) ← code (${file}:16)`);
  await stepTo(page, 'sys-step-out', 14, `tick (${file}:14) ← code (${file}:16)`);
  assert.equal(await count(page, D), 'count = 2');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((d, n) => document.querySelector(`${d} .sys-vars .sys-reg-cap`)?.textContent === `Variáveis de ${n}`, [D, node], { what: 'Variáveis' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 300000 });
