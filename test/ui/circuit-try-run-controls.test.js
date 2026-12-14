// UI (#8372 phase 2): the bench's Try it bar holds the run's controls, the System Emulator's view's toolbar's moved there
// (what the bench draws is what runs): Run / Pause, Step (one clock cycle of its one FPGA: 20 ns on the Basys2), Power cycle
// (back to time 0, in Reset's place) and its rate against real time (Real time, Max speed, 1/2 … 1/1000, its lone FPGA's
// clock's 100 kHz … 1 Hz) (a circuit's own
// Try it keeps its Reset and has none of them: test/ui/circuit.test.js). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { BENCH_DOC, onBench, stopBench } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const BAR = '.doc:not([hidden]) .circ-simbar';

uiTest('#8372 the bench\'s Try it bar: Run / Pause, Step (one FPGA clock), Power cycle and the rate; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'BenchRun', template: 'gates-fpga' });
  await page.setViewport(1680, 1050);
  await page.openProject('BenchRun');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'BenchRun' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await page.eval(async () => (await import('/js/circuit-try-bench.js')).tryOnBench());
  await onBench(page, { what: 'running on the bench' });
  // its bar: Run (running: Pause), Step, Power cycle, Rate: …, its ⋮ (When hidden, #8476: the toolbars' ⋮ icon, named by
  // its tip and its label), ⇆ and ✕; Reset and ngspice not shown
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready' });
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .try-bar button`)].filter((x) => x.getClientRects().length).map((x) => x.textContent.trim() || `[${x.getAttribute('aria-label')}]`), BAR),
    ['⏸ Pause', '⏭ Step', '⟲ Power cycle', '[When hidden]', '⇆', '✕']);
  const more = (b) => { const x = document.querySelector(`${b} .try-bar .tb-more-btn`); return [x.querySelectorAll('svg circle').length, x.title, x.getAttribute('aria-label')]; };
  assert.deepEqual(await page.eval(more, BAR), [3, 'When hidden', 'When hidden']);
  assert.deepEqual(await page.eval((b) => [...document.querySelector(`${b} .sysemu-speed`).options].map((o) => o.textContent), BAR),
    ['Real time', 'Max speed', '1/2 of real time', '1/10 of real time', '1/100 of real time', '1/1000 of real time', '100 kHz', '10 kHz', '1 kHz', '100 Hz', '10 Hz', '1 Hz']);   // (a lone FPGA's clock's rates too, filled as its run is made, before its time passes 0)
  // Pause: its time stands still; Power cycle: back to 0, paused; Step: one clock cycle of the Basys2 (50 MHz: 20 ns), twice
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`).textContent === '▶ Run', [BAR], { what: 'paused' });
  await page.click(`${BAR} .sysemu-restart`);
  await page.waitFor((d) => window.SilinxApp.findDoc(d).circuitEditor.sim()?.time === 0, [BENCH_DOC], { what: 'power-cycled, at 0', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-run`).textContent, BAR), '▶ Run', 'paused it stays paused');
  await page.click(`${BAR} .sysemu-step`);
  await page.waitFor((d) => window.SilinxApp.findDoc(d).circuitEditor.sim()?.time === 20, [BENCH_DOC], { what: 'one step' });
  await page.click(`${BAR} .sysemu-step`);
  await page.waitFor((d) => window.SilinxApp.findDoc(d).circuitEditor.sim()?.time === 40, [BENCH_DOC], { what: 'two steps' });
  // its rate: Max speed, then Run: on past a millisecond of the board's
  await page.eval((b) => { const s = document.querySelector(`${b} .sysemu-speed`); s.value = 'max'; s.dispatchEvent(new Event('change')); }, BAR);
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor((d) => window.SilinxApp.findDoc(d).circuitEditor.sim()?.time > 1e6, [BENCH_DOC], { what: 'a millisecond at Max speed', timeout: 60000 });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor((b) => document.querySelector(`${b} .sysemu-step`)?.textContent === '⏭ Passo', [BAR], { what: 'Portuguese' });
    assert.deepEqual(await page.eval((b) => [document.querySelector(`${b} .sysemu-run`).textContent, document.querySelector(`${b} .sysemu-restart`).textContent, document.querySelector(`${b} .sysemu-rate-group`).firstChild.textContent], BAR),
      ['⏸ Pausa', '⟲ Desligar/ligar', 'Ritmo:']);
    assert.deepEqual(await page.eval(more, BAR), [3, 'Quando oculto', 'Quando oculto']);
    assert.deepEqual(await page.eval((b) => [...document.querySelector(`${b} .sysemu-speed`).options].slice(0, 3).map((o) => o.textContent), BAR), ['Tempo real', 'Velocidade máxima', '1/2 do tempo real']);
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  await stopBench(page);
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { timeout: 240000 });
