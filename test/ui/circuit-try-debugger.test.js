// UI (#8372 phase 3): the processor's debugger on the bench's Try it (the System Emulator's, moved there: what the bench
// draws is what runs): an Uno's assembly program tried on the bench; Pause stops its processor where it runs, said in the
// console (its line, its call stack); its steps (Step Into, Step Over, Step Out, Run to Cursor) on the Try it bar after the
// run's controls, its panels (its registers, its call stack, its memory) in the Try it panel's body; Step Into stops one
// line on; Run to Cursor runs to the line of its editor's cursor; Run goes on, the steps and panels gone. Portuguese.
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';
import { onBench } from './try-device.js';
import { avrAssemble } from '../../core/avr-asm.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const AVR = ['.dseg', 'cnt: .byte 1', 'buf: .byte 3', '.cseg', 'ldi r16, 0x08', 'out 0x3e, r16', 'ldi r16, 0xff', 'out 0x3d, r16', 'ldi r17, 0x20', 'out 0x04, r17',
  'main: rcall blink', 'lds r18, cnt', 'rjmp main', 'blink: out 0x03, r17', 'call wait', 'ret', 'wait: lds r18, cnt', 'inc r18', 'sts cnt, r18', 'ret'];
const BAR = '.doc:not([hidden]) .circ-simbar';
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
const STACK = /^Try it: uno: Call stack: /;
const stacks = (page) => lines(page).then((ls) => ls.filter((l) => STACK.test(l)));
// a stop after `n` stacks said: the next one's
const stopAfter = async (page, n, what) => {
  await page.waitFor((k, re) => [...document.querySelectorAll('#console-log .ln')].filter((l) => new RegExp(re).test(l.textContent)).length > k, [n, STACK.source], { what, timeout: 30000 });
  return (await stacks(page))[n].replace(STACK, '');
};

uiTest('#8372 the debugger on the bench\'s Try it: Pause stops the processor, its steps on the bar, its panels in the body, Step Into, Run to Cursor, Run; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), 'UnoBench', 'arduino-uno');
  await page.eval(async (src, hex) => {
    const { api } = await import('/js/api.js');
    const { app } = await import('/js/app.js');
    const d = window.SilinxApp.findDoc('file:uno/blink.asm');
    if (d) await window.SilinxApp.closeDoc(d);
    await api.writeFile('UnoBench', 'uno/blink.asm', src);
    await api.writeFile('UnoBench', 'uno/blink.hex', hex);
    await app.reloadProject();
  }, AVR.join('\n'), avrAssemble(AVR).hex);
  // (its editor open, its cursor on line 19, Run to Cursor's line)
  await page.eval(async () => { const { app } = await import('/js/app.js'); await app.openFile('uno/blink.asm'); });
  await page.waitFor(() => !!window.SilinxApp.findDoc('file:uno/blink.asm')?.editor, [], { what: 'its editor' });
  await page.eval(() => window.SilinxApp.findDoc('file:uno/blink.asm').editor.setCursor({ line: 18, ch: 0 }));
  // the Uno's Try it: on the bench's drawing
  await page.waitFor(async () => !!(await import('/js/design-bench.js')).shownSystem()?.system?.nodes.some((n) => n.id === 'uno'), [], { what: 'the bench\'s Uno', timeout: 60000 });
  await page.eval(async () => {
    const node = (await import('/js/design-bench.js')).shownSystem().system.nodes.find((n) => n.id === 'uno');
    await (await import('/js/try-it.js')).tryIt({ node });
  });
  await onBench(page, { what: 'the Uno on the bench' });
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running' });
  // no steps nor panels while it runs
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .sys-step, ${b} .sys-step-over, ${b} .sys-step-out, ${b} .sys-run-cursor`)].map((x) => x.hidden), BAR), [true, true, true, true]);
  // (nor its heading: what is drawn, not its attribute, #11648)
  assert.equal(await page.eval((b) => document.querySelector(`${b} .circ-run-panels .sysemu-dbg-cap`).getClientRects().length, BAR), 0);
  // Pause: stopped where it runs, said; its steps on the bar, after the run's controls; its panels in the body
  const n = (await stacks(page)).length;
  await page.click(`${BAR} .sysemu-run`);
  await stopAfter(page, n, 'stopped by Pause');
  assert.match((await lines(page)).find((l) => /^Try it: uno: uno stopped at /.test(l)), /^Try it: uno: uno stopped at uno\/blink\.asm:(11|12|13|14|15|16|17|18|19|20), at .+\.$/);
  await page.waitFor((b) => document.querySelector(`${b} .circ-run-panels .sysemu-dbg-cap`).getClientRects().length > 0 && !!document.querySelector(`${b} .circ-run-panels .sys-frame`) && !document.querySelector(`${b} .sys-step`).hidden, [BAR], { what: 'its panels and steps' });
  // (its ⋮ by its name, When hidden's, #8476, #8521)
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .try-bar button`)].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim() || `[${x.getAttribute('aria-label')}]`), BAR),
    ['▶ Run', '⏭ Step', '⟲ Power cycle', 'Step Into', 'Step Over', 'Step Out', 'Run to Cursor', '[When hidden]', '⇆', '✕']);
  assert.equal(await page.eval((b) => document.querySelector(`${b} .circ-run-panels .sys-mem-row[data-addr="256"] .sys-mem-labels`)?.textContent.trim(), BAR), 'cnt+0 buf+1');
  assert.ok(await page.eval((b) => !!document.querySelector(`${b} .circ-run-panels .sys-reg-v[data-reg="PC"]`), BAR));
  // Step Into: one line on, stopped again
  const k = (await stacks(page)).length;
  await page.click(`${BAR} .sys-step`);
  const stepped = await stopAfter(page, k, 'a step');
  // Run to Cursor: to line 19, in wait, called by blink, called by main
  const j = (await stacks(page)).length;
  await page.click(`${BAR} .sys-run-cursor`);
  // (its call stack the calls since its Pause, a Try it run keeping none while it runs: main's call there when Pause
  // stopped it in main, not when in blink or wait; the step stopped in wait before line 19, the same call reaches it, its
  // stack the step's, #8567)
  const reached = await stopAfter(page, j, 'Run to Cursor');
  const inWait = /^wait \(uno\/blink\.asm:1[78]\)/;
  if (inWait.test(stepped)) assert.equal(reached, stepped.replace(inWait, 'wait (uno/blink.asm:19)'));
  else assert.match(reached, /^wait \(uno\/blink\.asm:19\) ← blink \(uno\/blink\.asm:15\)( ← main \(uno\/blink\.asm:11\))?\.$/);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .circ-run-panels .sysemu-dbg-cap`)?.textContent === 'Depurador', [BAR], { what: 'Depurador' });
    assert.equal(await page.eval((b) => document.querySelector(`${b} .sys-step-over`).textContent, BAR), 'Passar');
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // Run: on in real time, its steps and panels gone
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause' && document.querySelector(`${b} .circ-run-panels .sysemu-dbg-cap`).hidden && document.querySelector(`${b} .sys-step`).hidden, [BAR], { what: 'running again' });
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 300000 });
