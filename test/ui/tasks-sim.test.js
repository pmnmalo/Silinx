// UI: the Tasks interface's Simulate (web/js/tasks-sim.js, web/css/tasks.css; #800, #782): the simulator as the task
// shows it, the waves with the most room (#1017: no status line; #1026: its icons in the wave window's line).
// The rest of the Tasks interface: test/ui/tasks.test.js.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';

let env;

before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
// the Tasks interface is a development build's only, for now (#838)
const DEV = { commit: 'abc1234', date: '2026-10-21 12:00' };

// the page in the Tasks interface (kept, as View ▸ Interface keeps it), booted again
async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
// what is shown: displayed, with a size
const shown = (page, sel) => page.eval((s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0; }, sel);
// the interface switched (View ▸ Interface)
// no warnings: the page's console, the Warnings tab
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// Simulate in the Tasks interface, its test bench simulated (the initial 1 us run done)
async function simulateBench(page, name) {
  await makeProject(env, { name, template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject(name);
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row.sel > .lbl');
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim .isim-wavewin') && /Sim Time: 1,000,000 ps/.test(document.querySelector('.doc:not([hidden]) .isim-st-time')?.textContent || '')
    && !window.Silinx.active.view.state.running, [], { what: 'ISim ran', timeout: 30000 });
}

uiTest('#1017 Tasks ▸ Simulate: no "Ready … Sim Time" status line', E, async (page) => {
  await simulateBench(page, 'TasksSimStatus');
  assert.ok(!(await shown(page, '.doc:not([hidden]) .isim-status')), 'no status line');
  // the waves go down to the bottom of the simulator (where the status line was)
  const gap = await page.eval(() => Math.round(document.querySelector('.doc:not([hidden]) .isim').getBoundingClientRect().bottom - document.querySelector('.doc:not([hidden]) .isim-wavewin').getBoundingClientRect().bottom));
  assert.ok(gap <= 2, `the waves to the bottom: ${gap}`);
  // the simulator's state still kept, and its console in the message centre
  assert.match(await page.eval(() => document.querySelector('.doc:not([hidden]) .isim-st-time').textContent), /^Sim Time: /);
  await page.waitFor(() => [...document.querySelectorAll('#console-log .ln[data-src="sim"]')].some((l) => /circuit initialization/.test(l.textContent)), [], { what: 'ISim\'s lines in the message centre' });
  await noWarnings(page);
}, { build: DEV });

// the simulator's toolbar: in the wave window's line (Tasks), or its own line under the title bar (as ISim made it)
const toolbarAt = (page) => page.eval(() => {
  const root = document.querySelector('.doc:not([hidden]) .isim'), tb = root.querySelector('.isim-toolbar');
  return tb.parentElement.matches('.isim-wavewin > .caption') ? 'caption' : tb.previousElementSibling?.matches('.isim-title') ? 'top' : 'elsewhere';
});
uiTest('#1026 Tasks ▸ Simulate: the simulator\'s icons in the wave window\'s line, no "Default.wcfg" nor cursor text; in Portuguese', E, async (page) => {
  await simulateBench(page, 'TasksSimToolbar');
  assert.equal(await toolbarAt(page), 'caption');
  assert.ok(!(await shown(page, '.doc:not([hidden]) .isim-wcfg')) && !(await shown(page, '.doc:not([hidden]) .isim-cursor-info')), 'no name, no cursor text');
  // one line: the wave window at the top of the simulator (under the tabs), its icons shown and working
  const L = await page.eval(() => {
    const root = document.querySelector('.doc:not([hidden]) .isim'), r = (s) => root.querySelector(s).getBoundingClientRect();
    // (the debugger's steps hidden while no run is stopped, #6650)
    const btns = [...root.querySelectorAll('.isim-wavewin > .caption .tb-btn')].filter((b) => !b.hidden);
    // (the wave window under the simulations' tabs, which are to the right of the side panel: #1259)
    const tabs = document.getElementById('doc-tabs').getBoundingClientRect();
    return { top: Math.round(r('.isim-wavewin').top - Math.max(r('.isim-main').top, tabs.height ? tabs.bottom : 0)), main: Math.round(r('.isim-main').top - root.getBoundingClientRect().top),
      shown: btns.filter((b) => b.getClientRects().length && b.getBoundingClientRect().width > 0).length, all: btns.length,
      caption: Math.round(r('.isim-wavewin > .caption').height), titles: btns.map((b) => b.title) };
  });
  assert.equal(L.main, 0, 'no toolbar line above the simulator\'s panes');
  assert.ok(L.top <= 1, `the wave window at the top: ${L.top}`);
  assert.equal(L.shown, L.all, `every icon shown: ${JSON.stringify(L)}`);
  assert.ok(L.caption <= 48, `one line: ${L.caption}`);
  assert.deepEqual(L.titles.slice(0, 4), ['Restart', 'Run All', 'Run for the specified time', 'Step (advance to the next scheduled event)']);
  // the icons work there: Zoom In, Run for
  const scale = await page.eval(() => window.Silinx.active.view.state.scale);
  await page.click('.doc:not([hidden]) .isim-wavewin > .caption .tb-btn[title="Zoom In"]');
  await page.waitFor((s) => window.Silinx.active.view.state.scale < s, [scale], { what: 'zoomed in' });
  await page.click('.doc:not([hidden]) .isim-wavewin > .caption .tb-btn[title="Run for the specified time"]');
  await page.waitFor(() => /Sim Time: 2,000,000 ps/.test(document.querySelector('.doc:not([hidden]) .isim-st-time').textContent) && !window.Silinx.active.view.state.running, [], { what: 'ran 1 us more' });
  // in Portuguese: the icons' tooltips
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim-wavewin > .caption .tb-btn').title === 'Reiniciar', [], { what: 'Portuguese' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.doc:not([hidden]) .isim-wavewin > .caption .tb-btn')].slice(0, 4).map((b) => b.title)),
    ['Reiniciar', 'Executar Tudo', 'Executar durante o tempo indicado', 'Passo (avançar para o próximo evento)']);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  await noWarnings(page);
}, { build: DEV });

// #1018: the task's bar's choices simulate at once, with no Simulate button beside them
// (the log's text: the messages may be folded, so not its innerText)
const logText = (page) => page.eval(() => document.getElementById('console-log').textContent);
const started = async (page, from) => [...(await logText(page)).slice(from).matchAll(/Started : "Simulate (?:Behavioral|Post-Synthesis|Post-Translate|Post-Map|Post-Place & Route) Model"\./g)].map((m) => m[0]);
const choose = (page, id, value) => page.eval((i, v) => { const s = document.getElementById(i); s.value = v; s.dispatchEvent(new Event('change')); }, id, value);
// the simulator shown: its module and model (its tab's title: several simulations may be open, #1161), ready
const simShown = (page, module, model) => page.waitFor((m, k) => /^isim:/.test(window.Silinx.active?.id || '') && window.Silinx.active.view && !window.Silinx.active.view.state.running
  && window.Silinx.active.title === (k === 'Behavioral' ? `SSim (${m})` : `SSim (${m}, ${k})`), [module, model], { what: `ISim of ${module}, ${model}`, timeout: 180000 });
uiTest('#1018 Tasks ▸ Simulate: choosing the test bench or the model simulates it once (the model generated first), no Simulate button', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await simulateBench(page, 'TasksSimChoice');
  // no action button in the task's bar (#1292); the choices on Simulate's page (#1291), its document open: not shown
  assert.ok(!(await shown(page, '#task-bar [data-act="main"]')), 'no Simulate button');
  assert.ok(!(await shown(page, '#task-bench')) && !(await shown(page, '#task-model')));
  // a module chosen: simulated once, at once
  let from = (await logText(page)).length;
  await choose(page, 'task-bench', 'top');
  await simShown(page, 'top', 'Behavioral');
  assert.deepEqual(await started(page, from), ['Started : "Simulate Behavioral Model".']);
  // the test bench again, then a design module while it is being prepared: the last choice is the one shown
  from = (await logText(page)).length;
  await choose(page, 'task-bench', 'tb_top');
  await choose(page, 'task-bench', 'top');
  await page.waitFor(() => window.Silinx.project.simTop === 'top', [], { what: 'top chosen' });
  await simShown(page, 'top', 'Behavioral');
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await page.eval(() => window.Silinx.active.title), 'SSim (top)', 'the last choice stays');
  // (each module its simulation, several open: the test bench's and top's, #1161)
  assert.deepEqual(await page.eval(() => window.SilinxApp.S.docs.filter((d) => /^isim:/.test(d.id)).map((d) => d.id).sort()), ['isim:tb_top', 'isim:top']);
  // back to the test bench
  from = (await logText(page)).length;
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  assert.deepEqual(await started(page, from), ['Started : "Simulate Behavioral Model".']);
  // a model not generated yet: offered first ("Generate and Simulate", #490), generated, then simulated once
  from = (await logText(page)).length;
  await choose(page, 'task-model', 'postsynth');
  await page.waitDialog('Simulate Post-Synthesis Model');
  await page.dialogButton('Generate and Simulate');
  await page.waitNoDialog();
  await simShown(page, 'tb_top', 'Post-Synthesis');
  const log = (await logText(page)).slice(from);
  assert.match(log, /Process "Generate Post-Synthesis Simulation Model" completed successfully(?! with)/);
  assert.deepEqual(await started(page, from), ['Started : "Simulate Post-Synthesis Model".']);
  // and Behavioral again: at once, no dialog
  from = (await logText(page)).length;
  await choose(page, 'task-model', '');
  await simShown(page, 'tb_top', 'Behavioral');
  assert.deepEqual(await started(page, from), ['Started : "Simulate Behavioral Model".']);
  // the other tasks: no action button in the bar either (#1292)
  await page.click('#task-switch .task-btn[data-task="edit"]');
  assert.ok(!(await shown(page, '#task-bar [data-act="main"]')), 'no Check in the bar');
  await noWarnings(page);
}, { build: DEV, timeout: 300000 });

// #1161: Simulate keeps a tab per simulation (each test bench and model its own); the side panel's Simulation tab (#8545:
// Simulate's own side panel before) lists every test bench of the project, the one simulated opened as its instances,
// another one simulated (in its own tab) when clicked; no Test page
uiTest('#1161 Tasks ▸ Simulate: a tab per simulation; Simulation lists the test benches, another one simulated by a click', E, async (page) => {
  const tb = fs.readFileSync(path.join(ROOT, 'examples/blinky-fpga/sim/tb_top.vhd'), 'utf8');
  await makeProject(env, { name: 'TasksSimTabs', template: 'blinky-fpga', files: { 'basys2/sim/tb_two.vhd': tb.replaceAll('tb_top', 'tb_two') }, roles: { 'basys2/sim/tb_two.vhd': 'sim' } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimTabs');
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab[data-page="test"]')), null, 'no Test page in Design');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  const panel = () => page.eval(() => {
    const d = document.getElementById('task-sim-host'), vis = (e) => !!e && e.getClientRects().length > 0;
    return { tab: document.querySelector('#left-tabs .tab.active .tab-lbl').textContent, caption: vis(d.querySelector('.isim-inst-panel > .caption')),
      rows: [...d.querySelectorAll('.isim-tree li.task-sim-bench > .row')].filter(vis).map((r) => r.querySelector('.lbl').textContent),
      open: [...d.querySelectorAll('.isim-tree li.task-sim-bench')].filter((li) => li.querySelector('[data-proc*="#"]')).map((li) => li.querySelector('.lbl').textContent) };
  });
  assert.deepEqual(await panel(), { tab: 'Simulation', caption: false, rows: ['tb_top : top', 'tb_two : top'], open: ['tb_top : top'] });
  // (the test benches under the project's row, its [Add] the Test Bench Wizard, #9129)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-host .isim-tree li.task-sim-top > .row')].map((r) => [r.querySelector('.lbl').textContent, r.querySelector('.row-tag')?.textContent])), [['TasksSimTabs', 'Add']]);
  await page.click('#task-sim-host .isim-tree li.task-sim-top > .row .row-tag');
  await page.waitDialog('Test Bench Wizard');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  // the other test bench clicked: simulated in its own tab, the first one kept
  await page.click('#task-sim-host .isim-tree li[data-bench=tb_two] > .row > .lbl');
  await simShown(page, 'tb_two', 'Behavioral');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#doc-tabs .tab')].filter((t) => t.getClientRects().length).map((t) => t.querySelector('.tlabel').textContent)), ['SSim (tb_top)', 'SSim (tb_two)']);
  await page.showSide();
  assert.deepEqual(await panel(), { tab: 'Simulation', caption: false, rows: ['tb_top : top', 'tb_two : top'], open: ['tb_two : top'] });
  // and back to the first by its row: its tab again, not a new simulation
  const from = (await logText(page)).length;
  await page.click('#task-sim-host .isim-tree li[data-bench=tb_top] > .row > .lbl');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top', [], { what: 'tb_top\'s tab' });
  assert.deepEqual(await started(page, from), []);
  // in Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#left-tabs .tab.active .tab-lbl')?.textContent === 'Simulação', [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
});

// #1343: a module's HDL opened from the Simulation tree: the simulation's tree stays in the Simulation tab, the source beside it
uiTest('#1343 Tasks ▸ Simulate: a test bench\'s HDL from the Simulation tree opens beside the tree, not over it; folded: alone', E, async (page) => {
  await makeProject(env, { name: 'TasksSimHdl', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimHdl');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .badge', { text: 'VHDL-2008' });
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/sim/tb_top.vhd' && window.Silinx.active.editor, [], { what: 'the test bench\'s HDL' });
  const g = () => page.eval(() => {
    const r = (e) => e && e.getClientRects().length ? e.getBoundingClientRect() : null;
    const side = r(document.querySelector('#task-sim-host .isim-left')), file = r(window.Silinx.active.el), tabs = r(document.getElementById('doc-tabs'));
    return { page: document.getElementById('left').dataset.page, side: !!side && side.width > 100, besides: !!side && file.left >= side.right - 1, tabs: !!side && tabs.left >= side.right - 1,
      waves: !!r(document.querySelector('#workspace > .doc .isim-wavewin')), tree: [...document.querySelectorAll('#task-sim-host .isim-tree li.task-sim-bench > .row .lbl')].filter((e) => e.getClientRects().length).map((e) => e.textContent) };
  });
  assert.deepEqual(await g(), { page: 'sim', side: true, besides: true, tabs: true, waves: false, tree: ['tb_top : top'] });
  // its editor bar shown under the tabs, the source editable (#1357)
  assert.deepEqual(await page.eval(() => {
    const bar = window.Silinx.active.el.querySelector('.editor-bar').getBoundingClientRect(), tabs = document.getElementById('doc-tabs').getBoundingClientRect();
    const at = document.elementFromPoint(bar.left + bar.width / 2, bar.top + bar.height / 2);
    return { under: bar.top >= tabs.bottom - 1, onTop: !!at?.closest('.editor-bar'), editable: !window.Silinx.active.editor.readOnly?.() };
  }), { under: true, onTop: true, editable: true });
  // folded: the source alone
  await page.click('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  assert.equal(await page.eval(() => Math.round(window.Silinx.active.el.getBoundingClientRect().left)), await page.eval(() => Math.round(document.getElementById('workspace').getBoundingClientRect().left)));
  await page.click('#task-view [data-act=side]');
  // the simulation's tab: the simulation again, its waves
  await page.click('#doc-tabs > .tab', { text: 'SSim (tb_top)' });
  await page.waitFor(() => /^isim:/.test(window.Silinx.active?.id || '') && !!document.querySelector('#task-sim-host .isim-left'), [], { what: 'the simulation, its tree' });
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1345: Maximize in Simulate hides the simulation's side panel too (the waves from the left edge); restored, it is back
uiTest('#1345 Tasks ▸ Simulate: Maximize hides the side panel too, the waves from the left edge; restored, as it was', E, async (page) => {
  await makeProject(env, { name: 'TasksSimMax', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimMax');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  const g = () => page.eval(() => {
    const vis = (s) => !!document.querySelector(s)?.getClientRects().length;
    const w = document.querySelector('.doc:not([hidden]) .isim-wavewin').getBoundingClientRect(), main = document.getElementById('main').getBoundingClientRect();
    return { side: vis('#task-sim-host .isim-left'), fromLeft: w.left - main.left < 12, console: !!document.getElementById('console-wrap').getClientRects().length };
  });
  assert.deepEqual(await g(), { side: true, fromLeft: false, console: true });
  await page.click('#task-view [data-act=max]');
  await page.waitFor(() => document.documentElement.dataset.max === 'on');
  assert.deepEqual(await g(), { side: false, fromLeft: true, console: false });
  await page.click('#task-view [data-act=max]');
  await page.waitFor(() => document.documentElement.dataset.max === 'off');
  assert.deepEqual(await g(), { side: true, fromLeft: false, console: true });
}, { build: DEV });

// #1484: maximized (a tab double-clicked, Ctrl+Shift+Enter), the side panel's button brought the side panel back: it only
// flipped open / folded, nothing shown; now it restores the document and shows the panel, the messages' button the messages
uiTest('#1484 Tasks ▸ Simulate: maximized, the side panel\'s button shows the side panel again, the messages\' the messages', E, async (page) => {
  await makeProject(env, { name: 'TasksSimMaxSide', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimMaxSide');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  const g = () => page.eval(() => {
    const p = (a) => document.querySelector(`#task-view [data-act=${a}]`).getAttribute('aria-pressed');
    return { max: document.documentElement.dataset.max, side: !!document.querySelector('#task-sim-host .isim-left')?.getClientRects().length,
      console: !!document.getElementById('console-wrap').getClientRects().length, pressed: [p('side'), p('console'), p('max')] };
  });
  // maximized by the keys: neither panel, their buttons not pressed
  await page.eval(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, shiftKey: true })));
  await page.waitFor(() => document.documentElement.dataset.max === 'on');
  assert.deepEqual(await g(), { max: 'on', side: false, console: false, pressed: ['false', 'false', 'true'] });
  // the side panel's button: the document restored, the side panel shown (the messages as they were)
  await page.click('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.max === 'off', [], { what: 'restored' });
  assert.deepEqual(await g(), { max: 'off', side: true, console: true, pressed: ['true', 'true', 'false'] });
  // folded, then maximized: the side panel's button shows it (not folded again)
  await page.click('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  await page.click('#task-view [data-act=max]');
  await page.click('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.max === 'off' && document.documentElement.dataset.side === 'open', [], { what: 'shown' });
  assert.equal((await g()).side, true);
  // the messages' button, maximized: the messages shown
  await page.click('#task-view [data-act=max]');
  await page.click('#task-view [data-act=console]');
  await page.waitFor(() => document.documentElement.dataset.max === 'off', [], { what: 'restored by the messages\' button' });
  assert.deepEqual(await g(), { max: 'off', side: true, console: true, pressed: ['true', 'true', 'false'] });
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1353: the simulation's model at the right end of its toolbar, after Edit Stimuli: its own model shown; another one
// chosen simulates the module with it, in a tab of its own
uiTest('#1353 #1391 Tasks ▸ Simulate: the model chosen in the wave window\'s toolbar, after Edit Stimuli, "Model:" before it; Portuguese', E, async (page) => {
  await env.server.api('PUT', '/api/toolchain', { mode: 'silinx' });
  await makeProject(env, { name: 'TasksSimModel', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimModel');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  const g = () => page.eval(() => {
    const tb = document.querySelector('.doc:not([hidden]) .isim-toolbar'), s = tb.querySelector('.isim-model');
    const stim = [...tb.querySelectorAll('.tb-btn')].find((b) => /Edit Stimuli/.test(b.textContent));
    const f = s?.closest('.isim-model-field'), l = f?.querySelector('span');
    return s && { label: l?.textContent, before: !!l && l.getBoundingClientRect().right <= s.getBoundingClientRect().left, value: s.value, options: [...s.options].map((o) => o.textContent),
      // (last but the toolbar's ⋮ menu, at its right end, #2839)
      last: f?.nextElementSibling === tb.lastElementChild && tb.lastElementChild.classList.contains('tb-more'),
      right: Math.abs(s.getBoundingClientRect().right - tb.querySelector('.tb-more-btn').getBoundingClientRect().left) < 12, afterStim: !!stim && s.getBoundingClientRect().left > stim.getBoundingClientRect().right };
  });
  assert.deepEqual(await g(), { label: 'Model:', before: true, value: '', options: ['Behavioral', 'Post-Synthesis', 'Post-Translate', 'Post-Map', 'Post-Place & Route'], last: true, right: true, afterStim: true });
  // Post-Synthesis chosen: generated, then simulated in its own tab; this one keeps Behavioral
  await page.eval(() => { const s = document.querySelector('.doc:not([hidden]) .isim-toolbar .isim-model'); s.value = 'postsynth'; s.dispatchEvent(new Event('change')); });
  await page.waitDialog();
  await page.dialogButton('Generate and Simulate');
  await simShown(page, 'tb_top', 'Post-Synthesis');
  assert.equal((await g()).value, 'postsynth');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('.doc:not([hidden]) .isim-toolbar .isim-model option')?.textContent === 'Comportamental', [], { what: 'Portuguese' });
  assert.equal((await g()).label, 'Modelo:');   // (its label, #1391)
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
}, { build: DEV, timeout: 300000 });

// #1316, #1332: the Simulation tree's test bench shows its types: [Waveform] marked, the simulation's view, then its HDL's
// (no drawing's: Design's); its instances none (#1365); [Waveform] brings the waveform to the front, the HDL's opens the
// file here, in Simulation
uiTest('#1316 #1332 #1365 Tasks ▸ Simulate: the Simulation tree\'s test bench [Waveform*] and its HDL, its instances no badges; the HDL badge opens the file in Simulation, [Waveform] the waveform; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksSimBadges', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimBadges');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  const rows = () => page.eval(() => [...document.querySelectorAll('#task-sim-host .isim-tree .row')].filter((r) => r.querySelector('.lbl') && r.getClientRects().length)
    .map((r) => [r.querySelector('.lbl').textContent, ...[...r.querySelectorAll('.badge')].map((b) => `${b.textContent}${b.classList.contains('base') ? '*' : ''}`)].join(' ')));
  const r = await rows();
  for (const want of ['tb_top : top Waveform* VHDL-2008*', 'uut : top', 'u_speed : speed_ctrl', 'u_pre : prescaler']) assert.ok(r.includes(want), `${want}: ${r.join(' | ')}`);
  assert.ok(!r.some((x) => /ASM/.test(x)), r.join(' | '));
  // tb_top's [VHDL]: its file opened beside, the Simulation tab still in front (#8545: one task, the document Design's)
  const sim = await page.eval(() => window.Silinx.active.id);
  const badgeOf = (name, text) => page.eval((n, t) => { const row = [...document.querySelectorAll('#task-sim-host .isim-tree .row')].find((x) => x.querySelector('.lbl')?.textContent === `${n} : top`);
    const b = [...row.querySelectorAll('.badge')].find((x) => x.textContent === t); b.click(); }, name, text);
  await badgeOf('tb_top', 'VHDL-2008');
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/sim/tb_top.vhd', [], { what: 'the test bench\'s file open' });
  assert.deepEqual(await page.eval(() => [document.querySelector('#task-switch .task-btn[aria-current="true"]')?.dataset.task, document.getElementById('left').dataset.page, window.Silinx.active.el.dataset.task]), ['sim', 'sim', 'edit']);
  // [Waveform] (the simulation in front again, an instance selected): the test bench selected, the waveform in front
  await page.eval(async (id) => (await import('/js/app.js')).openDoc({ id }), sim);
  await page.click('#task-sim-host .isim-tree .row .lbl', { text: 'u_speed' });
  await badgeOf('tb_top', 'Waveform');
  await page.waitFor((id) => window.Silinx.active?.id === id && document.querySelector('#task-sim-host .isim-tree .row.sel .lbl')?.textContent === 'tb_top : top', [sim], { what: 'tb_top selected, the waveform in front' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-host .isim-tree .badge')].some((b) => b.textContent === 'Forma de Onda'), [], { what: 'Portuguese' });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1267: a test bench clicked in Simulation: its instances shown expanded, the other benches collapsed (▸)
uiTest('#1267 Tasks ▸ Simulate: a test bench clicked in Simulation shows its instances expanded, the other benches collapsed', E, async (page) => {
  const tb = fs.readFileSync(path.join(ROOT, 'examples/blinky-fpga/sim/tb_top.vhd'), 'utf8');
  await makeProject(env, { name: 'TasksSimOpen', template: 'blinky-fpga', files: { 'basys2/sim/tb_two.vhd': tb.replaceAll('tb_top', 'tb_two') }, roles: { 'basys2/sim/tb_two.vhd': 'sim' } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimOpen');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await page.showSide();
  // the benches' rows: "twisty name", and whether its processes, the simulation's, are shown
  const tree = () => page.eval(() => [...document.querySelectorAll('#task-sim-host .isim-tree li.task-sim-bench')].filter((li) => li.getClientRects().length)
    .map((li) => `${li.querySelector('.twisty').textContent} ${li.querySelector('.lbl').textContent}${li.querySelector('[data-proc*="#"]')?.getClientRects().length ? ' +' : ''}`));
  const row = (name) => page.click('#task-sim-host .isim-tree li.task-sim-bench > .row > .lbl', { index: ['tb_top', 'tb_two'].indexOf(name) });
  assert.deepEqual(await tree(), ['▾ tb_top : top +', '▾ tb_two : top']);
  // collapsed by its twisty, then its row clicked: expanded again
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .twisty', { index: 0 });
  await page.waitFor(() => ![...document.querySelectorAll('#task-sim-host .isim-tree [data-proc*="#"]')].some((x) => x.getClientRects().length), [], { what: 'collapsed' });
  assert.deepEqual(await tree(), ['▸ tb_top : top', '▾ tb_two : top']);
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .lbl', { index: 0 });
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-host .isim-tree [data-proc*="#"]')].some((x) => x.getClientRects().length), [], { what: 'expanded by its row' });
  // the other bench clicked: its instances and processes shown, tb_top's row the list's again
  await row('tb_two');
  await simShown(page, 'tb_two', 'Behavioral');
  await page.showSide();
  assert.deepEqual(await tree(), ['▾ tb_top : top', '▾ tb_two : top +']);
  // collapsed in tb_two's tree, then tb_top and tb_two again by their rows: each one expanded when clicked
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .twisty', { index: 1 });
  await page.waitFor(() => ![...document.querySelectorAll('#task-sim-host .isim-tree [data-proc*="#"]')].some((x) => x.getClientRects().length), [], { what: 'tb_two collapsed' });
  await row('tb_top');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top', [], { what: 'tb_top\'s tab' });
  await page.waitFor(() => /tb_top : top \+/.test([...document.querySelectorAll('#task-sim-host .isim-tree li.task-sim-bench')].map((li) => `${li.querySelector('.lbl').textContent}${li.querySelector('[data-proc*="#"]') ? ' +' : ''}`).join('|')), [], { what: 'tb_top expanded' });
  assert.deepEqual(await tree(), ['▾ tb_top : top +', '▸ tb_two : top']);
  await row('tb_two');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_two', [], { what: 'tb_two\'s tab' });
  await page.waitFor(() => [...document.querySelectorAll('#task-sim-host .isim-tree [data-proc*="#"]')].some((x) => x.getClientRects().length), [], { what: 'tb_two expanded again' });
  assert.deepEqual(await tree(), ['▾ tb_top : top', '▾ tb_two : top +']);
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1259, #8545: one side panel, its tabs Start, Design, Simulation, Implementation, Files, Collaboration (the maintainer's
// decision): the Simulation tab holds the simulation's Instances and Objects, from the top of the work area; the simulations'
// tabs and the waves to its right; its width the side panel's (#4627); folded: the tabs and the waves from the left
uiTest('#1259 #8545 Tasks ▸ Simulate: the side panel\'s Simulation tab holds the simulation\'s tree, the tabs and the waves to its right; wider; folded: from the left', E, async (page) => {
  const tb = fs.readFileSync(path.join(ROOT, 'examples/blinky-fpga/sim/tb_top.vhd'), 'utf8');
  await makeProject(env, { name: 'TasksSimSide', template: 'blinky-fpga', files: { 'basys2/sim/tb_two.vhd': tb.replaceAll('tb_top', 'tb_two') }, roles: { 'basys2/sim/tb_two.vhd': 'sim' } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimSide');
  // the side panel's tabs, in their order (no Start tab with a project open, #8874); Simulate brings the Simulation tab forward
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#left-tabs .tab')].filter((t) => !t.hidden && t.getClientRects().length).map((t) => t.dataset.page)),
    ['design', 'sim', 'impl', 'files', 'collab', 'teaching']);   // (the Teaching tab, a development build's, #10119)
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => document.getElementById('left').dataset.page === 'sim' && document.querySelector('#task-switch .task-btn[data-task="sim"]').getAttribute('aria-current') === 'true', [], { what: 'the Simulation tab, Simulate pressed' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit', 'Design the only task');
  await choose(page, 'task-bench', 'tb_top');
  await simShown(page, 'tb_top', 'Behavioral');
  await choose(page, 'task-bench', 'tb_two');
  await simShown(page, 'tb_two', 'Behavioral');
  await page.showSide();
  const box = () => page.eval(() => {
    const r = (e) => { const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), r: Math.round(b.right), b: Math.round(b.bottom) }; };
    const left = document.querySelector('#task-sim-host .isim-left'), vis = (e) => !!e && e.getClientRects().length > 0;
    return { panel: r(document.getElementById('left')), tabs: r(document.getElementById('doc-tabs')), side: vis(left) ? r(left) : null,
      waves: r(document.querySelector('.doc:not([hidden]) .isim-wavewin')), inDoc: !!document.querySelector('.doc:not([hidden]) .isim .isim-left') };
  });
  // open: the tree in the side panel, the tabs and the waves to its right; none left in the document
  let b = await box();
  assert.ok(b.side && b.side.x >= b.panel.x && b.side.r <= b.panel.r, JSON.stringify(b));
  assert.ok(b.tabs.x >= b.panel.r && b.waves.x >= b.panel.r && b.waves.y >= b.tabs.b - 1 && !b.inDoc, JSON.stringify(b));
  // the side panel wider (its splitter): the tree with it
  const at = await page.eval(() => { const s = document.getElementById('v-split').getBoundingClientRect(); return { x: Math.round(s.x + s.width / 2), y: Math.round(s.y + 200) }; });
  await page.drag(at, { x: at.x + 80, y: at.y });
  await page.waitFor((w) => document.querySelector('#task-sim-host .isim-left').getBoundingClientRect().width > w + 40, [b.side.r - b.side.x], { what: 'the side panel wider' });
  // folded: the tabs and the waves from the left edge
  await page.click('#task-view [data-act=side]');
  await page.waitFor(() => document.documentElement.dataset.side === 'folded');
  await page.waitFor(() => Math.round(document.getElementById('doc-tabs').getBoundingClientRect().x) === Math.round(document.getElementById('center').getBoundingClientRect().x), [], { what: 'the tabs from the left' });
  b = await box();
  assert.equal(b.side, null);
  // the Design tab: the simulation stays in front, its tree in the Simulation tab's page
  await page.click('#task-view [data-act=side]');
  await page.click('#left-tabs .tab[data-page="design"]');
  await page.waitFor(() => document.getElementById('left').dataset.page === 'design' && /^isim:/.test(window.Silinx.active?.id || '') && !document.querySelector('#task-sim-host .isim-left')?.getClientRects().length, [], { what: 'Design\'s tab' });
  assert.equal(await page.eval(() => document.querySelector('#task-switch .task-btn[aria-current="true"]').dataset.task), 'edit');
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1385: the Simulation hierarchy's commands, as Design's: New Test Bench and Import Test Bench (#1501) above it (nothing
// under it), in Simulate's side panel and in SSim's tree; a test bench's right-click menu, the empty space's; SSim's Go To
// Source, the module's source in Design; Portuguese
uiTest('#1385 #5939 Tasks ▸ Simulate: the Simulation hierarchy\'s right-click menus, no bar; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'TasksSimCmds', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimCmds');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  const bars = (root) => page.eval((r) => [...document.querySelectorAll(`${r} .task-sim-src-bar .btn, ${r} .task-sim-close-bar`)].filter((b) => b.getClientRects().length).map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`), root);
  const appMenu = () => page.waitFor(() => { const m = [...document.querySelectorAll('body > .menu-popup .mi')].map((i) => `${i.textContent.trim()}${i.classList.contains('disabled') || i.getAttribute('aria-disabled') === 'true' ? ' (off)' : ''}`); return m.length ? m : null; }, [], { what: 'the menu' });
  const ssimMenu = () => page.waitFor(() => { const m = [...document.querySelectorAll('.isim-menu-root > .isim-menu-item')].map((i) => `${i.querySelector('.lbl').textContent}${i.classList.contains('dis') ? ' (off)' : ''}`); return m.length ? m : null; }, [], { what: 'SSim\'s menu' });
  const below = (sel) => page.eval((s) => { const b = document.querySelector(s).getBoundingClientRect(), rows = [...document.querySelectorAll(`${s} .row`)].filter((r) => r.getClientRects().length);
    return { x: Math.round(b.left + 30), y: Math.round(((rows.at(-1)?.getBoundingClientRect().bottom ?? b.top) + b.bottom) / 2) }; }, sel);
  const BENCH = ['Simulate', 'Open', 'Rename…', 'Check Syntax', 'New Test Bench…', 'Import Test Bench…', 'Remove', 'Source Properties…', 'Simulation Properties…',
    'Verification Plan…', 'Run Regression', 'Mutation Check…'];   // (Simulate, what a click on its row does, #9164; Remove…, #5992; its two removals, #7399; the run's seed, #8695; the verification plan and its regression, #8704; the mutation check, #8707)
  const EMPTY = ['New Test Bench…', 'Import Test Bench…', 'Simulation Properties…', 'Verification Plan…', 'Run Regression'];
  // the side panel, nothing simulated: no bar (#5939: New Test Bench… and Import Test Bench… the empty space's menu's first,
  // the project's and the device's rows' too), the bench's menu, the empty space's
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench .row')?.getClientRects().length > 0, [], { what: 'the panel' });
  assert.deepEqual(await bars('#task-sim-panel'), []);
  // (the project's row, #9129, its device's under it, #11282, the test benches under that, their commands the empty space's menu's
  // and the project's row's)
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#task-sim-panel .row .lbl')].map((l) => l.textContent).filter((t) => t === 'TasksSimCmds' || t === 'Basys2')), ['TasksSimCmds', 'Basys2']);
  await page.rightClick('#task-sim-panel .task-sim-bench .row > .lbl');
  assert.deepEqual((await appMenu()).map((x) => x.replace(' (off)', '')), BENCH);
  assert.equal(await page.eval(() => Math.round(document.querySelector('body > .menu-popup .mi').getBoundingClientRect().height)), 30);
  assert.ok(!(await page.eval(() => window.SilinxApp.S.docs.some((d) => /^isim:/.test(d.id)))), 'a right-click simulates nothing');
  await page.closeMenus();
  await page.rightClick(await below('#task-sim-panel .task-sim-trees'));
  assert.deepEqual(await appMenu(), EMPTY);
  await page.closeMenus();
  // simulated by its menu's Simulate (#9164: a click on its row does the same): SSim's tree has them too; its bench's menu
  // SSim's own commands (Go To Source), then the bench's
  await page.rightClick('#task-sim-panel .task-sim-bench .row > .lbl');
  await page.click('body > .menu-popup .mi', { text: 'Simulate' });
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top' && !window.Silinx.active.view.state.running, [], { what: 'SSim', timeout: 60000 });
  await page.showSide();
  assert.deepEqual(await bars('#task-sim-host .isim-inst-panel'), []);
  await page.rightClick('#task-sim-host .isim-tree li.task-sim-bench > .row .lbl', { text: 'tb_top' });
  const m = await ssimMenu();
  // (its items as the app's menus' items: #1409)
  assert.equal(await page.eval(() => Math.round(document.querySelector('.isim-menu-root > .isim-menu-item').getBoundingClientRect().height)), 30);
  assert.deepEqual(m.slice(0, 3), ['Add to Wave Window', 'Add to Wave Window (Recursive)', 'Go To Source']);
  assert.deepEqual(m.slice(-BENCH.length), BENCH);
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  // (tb_top folded: the tree's empty space under it)
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .twisty');
  await page.waitFor(() => ![...document.querySelectorAll('#task-sim-host .isim-tree [data-proc*="#"]')].some((x) => x.getClientRects().length), [], { what: 'tb_top folded' });
  await page.rightClick(await below('#task-sim-host .isim-inst-panel > .body'));
  assert.deepEqual(await ssimMenu(), EMPTY);
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  // Portuguese
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#task-sim-tab .tab-lbl, #task-switch .task-btn[data-task="sim"]')?.textContent.includes('Simular'), [], { what: 'Portuguese' });
  await page.rightClick(await below('#task-sim-host .isim-inst-panel > .body'));
  assert.deepEqual(await ssimMenu(), ['Nova Bancada de Teste…', 'Importar Bancada de Teste…', 'Propriedades da Simulação…', 'Plano de Verificação…', 'Executar Regressão']);
  await page.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  // Go To Source on an instance: its module's source in Design (u_speed: its ASM drawing)
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .twisty');
  await page.rightClick('#task-sim-host .isim-tree .row .lbl', { text: 'u_speed' });
  await ssimMenu();
  await page.click('.isim-menu-root > .isim-menu-item', { text: 'Go To Source' });
  await page.waitFor(() => document.documentElement.dataset.task === 'edit' && /speed_ctrl\.asm\.json$/.test(window.Silinx.active?.id || ''), [], { what: 'its ASM in Design' });
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.S.docs.find((d) => d.id === 'isim:tb_top')));
  await page.waitFor(() => !window.SilinxApp.S.docs.some((d) => /^isim:/.test(d.id)) && !document.getElementById('task-sim-panel').hidden, [], { what: 'closed, the panel again' });
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1395, #8545: no Files page of Simulate's own (the side panel's Files tab, one side panel): no tabs in the Simulation tab's
// page, nothing simulated or a simulation open
uiTest('#1395 #8545 Tasks ▸ Simulate: no tabs of its own in the Simulation tab, the side panel\'s Files tab the files\'', E, async (page) => {
  await makeProject(env, { name: 'TasksSimFiles', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimFiles');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.waitFor(() => document.querySelector('#task-sim-panel .task-sim-bench .row')?.getClientRects().length > 0, [], { what: 'the panel' });
  assert.equal(await page.eval(() => document.querySelectorAll('#left .task-sim-tabs, #left .task-sim-files').length), 0);
  await page.click('#task-sim-panel .task-sim-bench .row > .lbl');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top' && !window.Silinx.active.view.state.running, [], { what: 'SSim', timeout: 60000 });
  await page.showSide();
  assert.equal(await page.eval(() => document.querySelectorAll('.task-sim-tabs, .task-sim-files').length), 0);
  // the side panel's Files tab: the test bench's file there, opened in the document area
  await page.click('#left-tabs .tab[data-page="files"]');
  await page.waitFor(() => /tb_top\.vhd/.test(document.getElementById('files-page')?.textContent || ''), [], { what: 'the Files tab' });
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });

// #1396: every simulation closed, a test bench's HDL still open: the Simulation tab's test benches shown, the HDL beside it
uiTest('#1396 Tasks ▸ Simulate: the simulations closed, a test bench\'s HDL still open: the side panel shown, the HDL beside it', E, async (page) => {
  await makeProject(env, { name: 'TasksSimHdlLeft', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('TasksSimHdlLeft');
  await page.click('#task-switch .task-btn[data-task="sim"]');
  await page.click('#task-sim-panel .task-sim-bench .row > .lbl');
  await page.waitFor(() => window.Silinx.active?.id === 'isim:tb_top' && !window.Silinx.active.view.state.running, [], { what: 'SSim', timeout: 60000 });
  await page.showSide();
  await page.click('#task-sim-host .isim-tree li.task-sim-bench > .row .badge', { text: 'VHDL-2008' });
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/sim/tb_top.vhd', [], { what: 'its HDL' });
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.S.docs.find((d) => d.id === 'isim:tb_top')));
  await page.waitFor(() => !window.SilinxApp.S.docs.some((d) => /^isim:/.test(d.id)) && window.Silinx.active?.id === 'file:basys2/sim/tb_top.vhd', [], { what: 'the simulation closed' });
  await page.waitFor(() => !!document.getElementById('task-sim-panel')?.getClientRects().length, [], { what: 'the side panel', timeout: 5000 });
  assert.deepEqual(await page.eval(() => {
    const p = document.getElementById('task-sim-panel').getBoundingClientRect(), d = window.Silinx.active.el.getBoundingClientRect(), t = document.getElementById('doc-tabs').getBoundingClientRect();
    return { page: document.getElementById('left').dataset.page, beside: d.left >= p.right - 1, tabs: t.left >= p.right - 1, under: d.top >= t.bottom - 1, bench: [...document.querySelectorAll('#task-sim-panel .task-sim-bench > .row .lbl')].map((e) => e.textContent) };
  }), { page: 'sim', beside: true, tabs: true, under: true, bench: ['tb_top : top'] });
  assert.doesNotMatch(await logText(page), /WARNING|ERROR/);
}, { build: DEV });
