// UI (#6555, #6541's phase 2b): Simulate Device of an Arduino's single device project with a stimulus that expects (its Simulation
// Properties' file): each assertion said in the console as the run reaches it, one that holds as a line, one that does
// not as an ERROR with what it was, in the order they were checked. In Portuguese, the same lines translated.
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
// (its starter: D13 high from its first toggle for a quarter second; D2 held at 1 from 1 ms)
const STIMULUS = { format: 'silinx-stimulus', version: 1, controls: [{ node: 'uno', control: 'D2', value: 1, at_ns: 1e6 }],
  expect: [{ node: 'uno', pin: 'D13', value: 1, at_ns: 2e6 }, { node: 'uno', pin: 'D2', value: 1, at_ns: 2e6 }, { node: 'uno', pin: 'D13', value: 0, at_ns: 3e6 }] };

uiTest('#6555 Simulate Device with a stimulus that expects: each assertion in the console, a failure an ERROR; Portuguese', E, async (page) => {
  await page.setViewport(1680, 1050);
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.waitFor(() => window.SilinxApp && window.Silinx?.startupChecked, [], { what: 'app boot' });
  await create(page, 'UnoExpect', 'arduino-uno');
  await page.eval(async (stim) => {
    const { api } = await import('/js/api.js');
    const { S, app } = await import('/js/app.js');
    const { saveProjectJson } = await import('/js/design.js');
    const { shownSystem } = await import('/js/design-bench.js');
    const { withSimulateSettings } = await import('/core/bench-alone.js');
    const { filesState } = await import('/js/state-files.js');
    await api.writeFile('UnoExpect', 'check.stim.json', JSON.stringify(stim));
    await app.reloadProject();
    // (as the Simulation Properties dialog sets them: web/js/bench-simulate-ui.js)
    const pj = withSimulateSettings(S.project, shownSystem().system, { nodes: ['uno'], ms: 5, stimulus: 'check.stim.json' }, filesState.fileTree || []);
    if (pj.error) throw new Error(pj.error);
    S.project = pj;
    await saveProjectJson();
  }, STIMULUS);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simulate Device'), [], { what: 'the Uno\'s Simulate Device' });
  await run(page, 'Simulate Device');
  await page.waitConsole(/: paused at 5 ms\.$/m, { timeout: 60000 });
  const said = (await lines(page)).filter((l) => /expect\[/.test(l));
  assert.deepEqual(said, [
    'Simulate Device uno: stimulus: expect[0]: uno.D13 is 1 at 2 ms, as expected',
    'Simulate Device uno: stimulus: expect[1]: uno.D2 is 1 at 2 ms, as expected',
    'ERROR: Simulate Device uno: stimulus: expect[2]: uno.D13 is 1 at 3 ms, not 0',
  ]);
  // (no other warning nor error)
  assert.deepEqual((await lines(page)).filter((l) => /^(WARNING|ERROR)/.test(l)), ['ERROR: Simulate Device uno: stimulus: expect[2]: uno.D13 is 1 at 3 ms, not 0']);
  // in Portuguese: the run again, its lines translated
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.eval(async () => (await import('/js/console.js')).clearConsole());
  await page.waitFor(() => [...document.querySelectorAll('.task-sim-system .lbl')].some((l) => l.textContent === 'Simular Dispositivo'), [], { what: 'Simular Dispositivo' });
  await run(page, 'Simular Dispositivo');
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln')].some((l) => /expect\[2\]: uno\.D13 está a 1 aos 3 ms, não a 0$/.test(l.textContent)), [], { what: 'the failure in Portuguese', timeout: 60000 });
  const pt = (await lines(page)).filter((l) => /expect\[/.test(l)).slice(-3);
  assert.deepEqual(pt, [
    'Simular Dispositivo uno: estímulo: expect[0]: uno.D13 está a 1 aos 2 ms, como esperado',
    'Simular Dispositivo uno: estímulo: expect[1]: uno.D2 está a 1 aos 2 ms, como esperado',
    'ERROR: Simular Dispositivo uno: estímulo: expect[2]: uno.D13 está a 1 aos 3 ms, não a 0',
  ]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'error' || c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV, timeout: 240000 });
