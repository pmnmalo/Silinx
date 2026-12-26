// UI (#6550, #6541's phase 2a): Simulate Device of an Arduino's single device project, alone (no bench): the run, then Waves: its
// pins in the waveform viewer each once, its unlinked LED pin among them (D13, driven by its starter), its serial
// terminal's line D0; a stimulus holding D2 (its Simulation Properties' file): D2's wave. Portuguese (the Waves button).
// No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const create = (page, name, board) => page.eval(async (n, b) => (await import('/js/processor-new.js')).createProcessorProject(n, b), name, board);
const run = (page, label) => page.eval((l) => [...document.querySelectorAll('.task-sim-system .row')].find((r) => r.querySelector('.lbl').textContent === l).dispatchEvent(new MouseEvent('dblclick', { bubbles: true })), label);
const lines = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent));
// the waves' rows of the project's System
const waveRows = async (page, name) => {
  await page.waitFor(() => !!document.querySelector('.doc:not([hidden]) .sys-waves'), [], { what: 'the simulation\'s Waves' });
  await page.waitConsole(/: paused at 10 ms\.$/m, { timeout: 60000 });
  await page.click('.doc:not([hidden]) .sys-waves');
  await page.waitFor((n) => window.Silinx.active?.id === `syswaves:${n}` && document.querySelector('.doc:not([hidden]) .isim'), [name], { what: 'the waves' });
  return page.eval((n) => window.SilinxApp.findDoc(`syswaves:${n}`).view.getState().rows.map((r) => r.path), name);
};

uiTest('#6550 Simulate Device of an Arduino alone: its pins in the waves each once, its LED\'s among them; a stimulus holding D2; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'UnoWaves', 'arduino-uno');
  // (a stimulus holding D2 at 1 from 1 ms, at 0 from 2 ms; the run 10 ms)
  await page.eval(async () => {
    const { api } = await import('/js/api.js');
    const { S, app } = await import('/js/app.js');
    const { saveProjectJson } = await import('/js/design.js');
    const { shownSystem } = await import('/js/design-bench.js');
    const { withSimulateSettings } = await import('/core/bench-alone.js');
    const { filesState } = await import('/js/state-files.js');
    await api.writeFile('UnoWaves', 'press.stim.json', JSON.stringify({ format: 'silinx-stimulus', version: 1, controls: [{ node: 'uno', control: 'D2', value: 1, at_ns: 1e6 }, { node: 'uno', control: 'D2', value: 0, at_ns: 2e6 }] }));
    await app.reloadProject();
    // (as the Simulation Properties dialog sets them: web/js/bench-simulate-ui.js)
    const pj = withSimulateSettings(S.project, shownSystem().system, { nodes: ['uno'], ms: 10, stimulus: 'press.stim.json' }, filesState.fileTree || []);
    if (pj.error) throw new Error(pj.error);
    S.project = pj;
    await saveProjectJson();
  });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'the Uno\'s Simulate Device' });
  await run(page, 'Simulate Device');
  // its pins each once: D0 (its serial terminal's line, idle high), D2 (held by the stimulus), D13 (its LED, the starter's)
  const rows = await waveRows(page, 'UnoWaves');
  const uno = rows.filter((r) => r.split('.').at(-2) === 'uno').map((r) => r.split('.').pop());
  assert.deepEqual(uno, ['D0', 'D2', 'D13']);
  // D2's wave: held at 1 from 1 ms, at 0 from 2 ms
  const d2 = await page.eval(() => { const w = window.SilinxApp.findDoc('syswaves:UnoWaves').view.state.rows.find((r) => r.sig?.path.endsWith('uno.D2')).sig.wave; return w.t.map((t, i) => [t, w.v[i].toString?.() ?? null]); });
  assert.deepEqual(d2.map(([t]) => t), [0, 1e9, 2e9], 'D2 floating, held at 1 from 1 ms, at 0 from 2 ms');
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  // Portuguese: the simulation's Waves button
  await page.eval(async () => { const d = window.SilinxApp.findDoc([...window.SilinxApp.docs?.() ?? []].find?.((x) => x.id?.startsWith('syssim:'))?.id); if (d) window.SilinxApp.activateDoc(d); });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('.sys-waves')].some((b) => b.textContent === 'Ondas'), [], { what: 'Ondas' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
