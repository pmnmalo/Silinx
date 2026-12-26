// UI (#6565, #6541's phase 2d): an Arduino's single device project running its own assembly program; a click in its editor's
// breakpoint gutter sets one (a red dot, kept in its Simulation Properties), a second click clears it; Simulate Device stops
// before the breakpoint's instruction (the console's line, a link to the source; the registers), Step runs one
// instruction (stopped at the next line), Run 1 ms on to the breakpoint again. Portuguese (Step, the console's line).
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { avrAssemble } from '../../core/avr-asm.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const AVR = ['.dseg', 'cnt: .byte 1', '.cseg', 'ldi r17, 0x20', 'out 0x04, r17', 'ldi r16, 0', '; the loop', 'loop: inc r16', 'sts cnt, r16', 'out 0x03, r17', 'rjmp loop'];
const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const kept = (page) => page.eval(() => window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []);
// a click on the breakpoint gutter at the line `n` of the editor in front (its column, at the height of the line's number)
const gutter = async (page, n) => {
  const at = await page.eval((k) => {
    const g = document.querySelector('.doc:not([hidden]) .cm-bp-gutter').getBoundingClientRect();
    const num = [...document.querySelectorAll('.doc:not([hidden]) .cm-lineNumbers .cm-gutterElement')].find((e) => e.offsetHeight > 0 && e.textContent === String(k)).getBoundingClientRect();
    return { x: Math.round(g.left + g.width / 2), y: Math.round(num.top + num.height / 2) };
  }, n);
  await page.click(at);
};

uiTest('#6565 a breakpoint set in the editor\'s gutter; Simulate Device stops there, Step, Run on; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'UnoBreak', 'arduino-uno');
  await page.eval(async (src, hex) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    // (the starter's editor closed first: the program's text in it when opened again)
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('UnoBreak', 'uno/blink.asm', src);
    await api.writeFile('UnoBreak', 'uno/blink.hex', hex);
    await app.reloadProject();
    await app.openFile('uno/blink.asm');
  }, AVR.join('\n'), avrAssemble(AVR).hex);
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .cm-bp-gutter .cm-bp-dot') && /sts cnt, r16/.test(document.querySelector('.doc:not([hidden]) .cm-content').textContent), [], { what: 'the program in its editor, its breakpoint gutter' });
  // (the dots shown: not the gutter's spacer, hidden, which sets its width)
  await page.eval(() => { window.shownDots = () => [...document.querySelectorAll('.doc:not([hidden]) .cm-bp-dot')].filter((d) => getComputedStyle(d.closest('.cm-gutterElement')).visibility !== 'hidden').length; });
  // a click sets it (line 9, sts cnt, r16), a second clears it, a third sets it again
  await gutter(page, 9);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'kept' });
  assert.deepEqual(await kept(page), [{ file: 'uno/blink.asm', line: 9 }]);
  await page.waitFor(() => shownDots() === 1, [], { what: 'its dot' });
  await gutter(page, 9);
  await page.waitFor(async () => !(window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length, [], { what: 'cleared' });
  await page.waitFor(() => shownDots() === 0, [], { what: 'its dot gone' });
  await gutter(page, 9);
  await page.waitFor(async () => (window.SilinxApp.S.project.system?.simulate?.breakpoints ?? []).length === 1, [], { what: 'kept again' });
  // Simulate Device: stopped before its instruction
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'the Uno\'s Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/^Simulate Device uno: uno stopped at uno\/blink\.asm:9, at 250 ns\.$/m, { timeout: 60000 });
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .sys-step:not([hidden])'), [], { what: 'Step' });
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .sys-reg-v[data-reg="r16"]').textContent), 'r16 0x01');
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .sys-reg-cap').textContent), 'Registers of uno at 1 µs');
  // Step: the next line's instruction
  await page.click('.doc:not([hidden]) .sys-step');
  await page.waitConsole(/^Simulate Device uno: uno stopped at uno\/blink\.asm:10, at 375 ns\.$/m, { timeout: 30000 });
  // Run 1 ms: on to the breakpoint again, the next turn
  await page.click('.doc:not([hidden]) .sys-run-for');
  await page.waitConsole(/^Simulate Device uno: uno stopped at uno\/blink\.asm:9, at 625 ns\.$/m, { timeout: 30000 });
  assert.equal(await page.eval(() => document.querySelector('.doc:not([hidden]) .sys-reg-v[data-reg="r16"]').textContent), 'r16 0x02');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: Step, and a stop's line
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .sys-step')?.textContent === 'Entrar', [], { what: 'Entrar' });
  await page.click('.doc:not([hidden]) .sys-step');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /^Simular Dispositivo uno: uno parado em uno\/blink\.asm:10, aos 750 ns\.$/.test(l.textContent)), [], { what: 'the stop in Portuguese', timeout: 30000 });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
