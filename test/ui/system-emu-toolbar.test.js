// UI (#5613): Try it's bar (the System Emulator's toolbar of before; on the bench's drawing since #8372), the Board
// Emulator's controls that a System has: Run / Pause, Step (one clock cycle of its one FPGA: 20 ns on the Basys2), Power
// cycle (back to time 0), its rate against real time (the list of #8051's D2: Real time, Max speed, 1/2 … 1/1000; at 1/100
// about 10 ms in 1 s), then at its right its ⋮ (When hidden: Pause or Keep running, kept; before #8476 none), its dock
// and ✕; the bench's status line its last line: the time and the run's load; its FPGA's
// model in its box. On a tablet and at 768 px: its controls all shown (its dock not, a narrow screen's), none over another
// (#7546). Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { tryBenchItself } from './try-device.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };
const BAR = '.doc:not([hidden]) .try-panel';
const now = (page) => page.eval(() => window.Silinx.active.circuitEditor.sim().time);   // (ns)
const status = (page) => page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .doc-status :is(.circ-time, .circ-load)')].map((x) => x.textContent));
// the bar's controls shown, in order: a button's text, a list's class
const controls = (page) => page.eval((b) => [...document.querySelector(`${b} .try-bar`).querySelectorAll('button, select')].filter((x) => x.getClientRects().length)
  .map((x) => x.tagName === 'SELECT' ? `<${x.className}>` : x.textContent.trim() || x.title), BAR);

uiTest('#5613 Try it\'s bar: Run, Step (one FPGA clock), Power cycle, its rate; the status line the time and the load; its FPGA\'s model; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'SysEmuBar', template: 'uart-avr' });
  await page.setViewport(1680, 1050);
  await page.openProject('SysEmuBar');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SysEmuBar' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await tryBenchItself(page);
  // (running once ready, #5619: paused and power-cycled, from time 0)
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running once ready', timeout: 60000 });
  await page.click(`${BAR} .sysemu-run`);
  await page.click(`${BAR} .sysemu-restart`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time === 0, [], { what: 'power-cycled to 0', timeout: 60000 });
  assert.equal(await page.eval((b) => document.querySelector(`${b} .sysemu-run`).textContent, BAR), '▶ Run');
  // its controls, then its dock and ✕ (no Undo, Redo, Print)
  assert.deepEqual(await controls(page), ['▶ Run', '⏭ Step', '⟲ Power cycle', '<sysemu-speed>', 'When hidden', '⇆', '✕']);
  // its ⋮: When hidden, Pause (the default) or Keep running, kept (#8476)
  await page.click(`${BAR} .try-bar .tb-more-btn`);
  assert.deepEqual(await page.eval((b) => [...document.querySelectorAll(`${b} .try-bar .tb-more-menu [role^=menuitem]`)].map((x) => [x.textContent.replace(/^✓\s*/, '').trim(), x.getAttribute('aria-checked')]), BAR),
    [['Pause', 'true'], ['Keep running', 'false']]);
  // (its items as the bench toolbar's own ⋮ items: their colour and cursor)
  const lookOf = (sel) => page.eval((x) => { const c = getComputedStyle(document.querySelector(x)); return [c.color, c.cursor, c.fontSize]; }, sel);
  const mine = await lookOf(`${BAR} .try-bar .tb-more-menu .tb-menu-item`);
  await page.click(`${BAR} .try-bar .tb-more-menu [role^=menuitem]`, { text: 'Keep running' });
  assert.equal(await page.eval(async () => (await import('/js/when-hidden.js')).hiddenPref()), 'run');
  await page.click(`${BAR} .try-bar .tb-more-btn`);
  await page.click(`${BAR} .try-bar .tb-more-menu [role^=menuitem]`, { text: 'Pause' });
  assert.equal(await page.eval(async () => (await import('/js/when-hidden.js')).hiddenPref()), 'pause');
  await page.click('.doc:not([hidden]) .circuit-editor .asm-toolbar .tb-more-btn');
  assert.deepEqual(mine, await lookOf('.doc:not([hidden]) .circuit-editor .asm-toolbar .tb-more-menu .tb-menu-item'), 'its menu\'s items as the toolbar\'s');
  await page.key('Escape');
  assert.deepEqual(await page.eval((b) => [...document.querySelector(`${b} .sysemu-speed`).options].map((o) => o.textContent), BAR), ['Real time', 'Max speed', '1/2 of real time', '1/10 of real time', '1/100 of real time', '1/1000 of real time']);
  // its FPGA's model in its box
  assert.match(await page.eval((b) => document.querySelector(`${b} .sysemu-fpga[data-node=fpga] .sysemu-model`).textContent, BAR), /^Model: Behavioral \(RTL\)$/);
  // Step: one clock cycle of its one FPGA (the Basys2's 50 MHz: 20 ns), twice
  await page.click(`${BAR} .sysemu-step`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time === 20, [], { what: 'one step' });
  await page.click(`${BAR} .sysemu-step`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time === 40, [], { what: 'two steps' });
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .doc-status .circ-time')?.textContent === 't = 40 ns', [], { what: 'its time shown' });
  assert.equal((await status(page))[0], 't = 40 ns');
  // its rate: 1/100 of real time: run until 10 ms of the boards' time, never faster than 1/100 of the time it took
  // (a loaded machine runs slower, never faster: no time limit on its progress, #6286)
  await page.fill(`${BAR} .sysemu-speed`, '0.01');
  const t0 = Date.now();
  await page.click(`${BAR} .sysemu-run`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time >= 10e6, [], { what: '10 ms at 1/100', timeout: 30000 });
  assert.match((await status(page))[1], /^2 devices: emulation at /);
  await page.click(`${BAR} .sysemu-run`);
  const t = await now(page), took = Date.now() - t0;
  // (ns: at 1/100, took ms of the user's are took / 100 ms of the boards', 1e6 ns a ms; a run in flight's 50 ms more)
  assert.ok(t >= 10e6 && t <= (took / 100 + 50) * 1e6, `at 1/100: ${t / 1e6} ms of the boards' in ${took} ms`);
  // Power cycle: from time 0 again
  await page.click(`${BAR} .sysemu-restart`);
  await page.waitFor(() => window.Silinx.active.circuitEditor.sim().time === 0, [], { what: 'power-cycled', timeout: 60000 });
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-step`)?.textContent === '⏭ Passo', [BAR], { what: 'Portuguese' });
  assert.deepEqual(await page.eval((b) => [document.querySelector(`${b} .sysemu-restart`).textContent, [...document.querySelector(`${b} .sysemu-speed`).options].map((o) => o.textContent)], BAR),
    ['⟲ Desligar/ligar', ['Tempo real', 'Velocidade máxima', '1/2 do tempo real', '1/10 do tempo real', '1/100 do tempo real', '1/1000 do tempo real']]);
  assert.match(await page.eval((b) => document.querySelector(`${b} .sysemu-fpga[data-node=fpga] .sysemu-model`).textContent, BAR), /^Modelo: Comportamental \(RTL\)$/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l))), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });

// (a narrow window, #7546: a tablet's touch-sized buttons and a 768 px window; its controls all shown, none over another)
uiTest('#7546 Try it\'s bar on a tablet and at 768 px: its controls all shown, none over another', E, async (page) => {
  await makeProject(env, { name: 'SysEmuNarrow', template: 'uart-avr' });
  await page.openProject('SysEmuNarrow');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'SysEmuNarrow' && window.SilinxApp.S.modules?.length, [], { what: 'the project' });
  await tryBenchItself(page);
  await page.waitFor((b) => document.querySelector(`${b} .sysemu-run`)?.textContent === '⏸ Pause', [BAR], { what: 'running', timeout: 60000 });
  const overlaps = () => page.eval((b) => {
    const xs = [...document.querySelector(`${b} .try-bar`).querySelectorAll('button, select')].filter((x) => x.getClientRects().length);
    const r = xs.map((x) => [x.tagName === 'SELECT' ? x.className : x.textContent.trim() || x.title, x.getBoundingClientRect()]);
    const shown = r.map(([n]) => n);
    const cut = r.flatMap(([n, a], i) => r.slice(i + 1).filter(([, q]) => a.width && q.width && a.left < q.right - 0.5 && q.left < a.right - 0.5 && a.top < q.bottom - 0.5 && q.top < a.bottom - 0.5).map(([m]) => `${n}/${m}`));
    return { shown, cut };
  }, BAR);
  for (const [w, h] of [[820, 1180], [768, 1024]]) {
    await page.setViewport(w, h);
    await new Promise((r) => setTimeout(r, 300));
    // (no ⇆ on a narrow screen: its panel over the canvas, not docked, web/js/dock-panel.js)
    assert.deepEqual(await overlaps(), { shown: ['⏸ Pause', '⏭ Step', '⟲ Power cycle', 'sysemu-speed', 'When hidden', '✕'], cut: [] }, `${w} px`);
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { tablet: 'portrait', timeout: 180000 });
