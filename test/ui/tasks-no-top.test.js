// UI (#1224): Tasks ▸ Implement with no top module says so in its empty list (no Design Summary/Reports either, #1287) and offers
// Set Top Module…: the top chosen among the design's modules (the hierarchy's roots first, no test bench), then its
// processes; in Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, chromeOnly } from './harness.js';
import { rowItems } from './row-menu.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DEV = { commit: 'abc1234', date: '2026-10-24 12:00' };

const INV = 'library ieee; use ieee.std_logic_1164.all;\nentity inv is port (a : in std_logic; y : out std_logic); end inv;\narchitecture r of inv is begin y <= not a; end r;\n';
const TOP = 'library ieee; use ieee.std_logic_1164.all;\nentity top is port (x : in std_logic; z : out std_logic); end top;\narchitecture r of top is begin u : entity work.inv port map (a => x, y => z); end r;\n';
const OTHER = 'module other(input p, output q); assign q = p; endmodule\n';
async function tasksInterface(page) {
  await page.eval(() => localStorage.setItem('silinx.ui', 'tasks'));
  await page.reload();
  await page.booted({ startup: true });
}
const note = (page) => page.eval(() => {
  const n = document.querySelector('#procs .task-no-top');
  return n && n.getClientRects().length ? { text: n.querySelector('p').textContent, button: n.querySelector('button').textContent } : null;
});
const rows = (page) => page.eval(() => [...document.querySelectorAll('#procs .row .lbl')].filter((e) => e.getClientRects().length).map((e) => e.textContent));

uiTest('#1224 Tasks ▸ Implement with no top module: said so, Set Top Module… chooses one; Portuguese', E, async (page) => {
  await makeProject(env, { name: 'NoTop', top: '', files: { 'xc3s250e/src/inv.vhd': INV, 'xc3s250e/src/top.vhd': TOP, 'xc3s250e/src/other.v': OTHER } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('NoTop');
  await page.eval(async () => { window.SilinxApp.S.project.top = ''; await window.SilinxApp.saveProjectJson(); window.SilinxApp.renderProcesses(); });
  await page.implementation();
  await page.waitFor(() => !!document.querySelector('#procs .task-no-top'), [], { what: 'the note' });
  const [pj, dev, ...none] = await rows(page);
  assert.deepEqual([pj, !!dev, none], ['NoTop', true, []], 'its project\'s and its device\'s rows (#11281), no processes, no Design Summary/Reports (#1287)');
  assert.ok(await page.eval(() => !!document.querySelector('#procs li[data-proc="impl-device"] .task-no-top')), 'the note under the device\'s row, as beside other devices (#11281)');
  // nor the Design Summary itself, opened behind with the project (#1295)
  await page.waitFor(() => !window.SilinxApp.findDoc('summary'), [], { what: 'no Design Summary' });
  assert.ok(!(await page.eval(() => [...document.querySelectorAll('#doc-tabs > .tab')].some((t) => t.getClientRects().length && /Design Summary/.test(t.textContent)))), 'no Design Summary tab');
  assert.deepEqual(await note(page), { text: 'No top module is set: the design is implemented from its top module, so set one to see its processes.', button: 'Set Top Module…' });
  // Set Top Module…: the roots first (top, other), then the others (inv)
  await page.click('#procs .task-no-top button');
  await page.waitDialog('Set Top Module');
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('.dlg-overlay select option')].map((o) => o.value)), ['other', 'top', 'inv']);
  await page.eval(() => { const s = document.querySelector('.dlg-overlay select'); s.value = 'top'; });
  await page.dialogButton('OK');
  await page.waitFor(() => window.Silinx.project.top === 'top' && [...document.querySelectorAll('#procs .lbl')].some((e) => e.textContent.startsWith('Synthesize')), [], { what: 'the top set, its processes' });
  assert.equal(await note(page), null, 'no note with a top');
  assert.equal((await rows(page))[3], 'Design Summary/Reports', 'the Design Summary with a top (#1287), under the project, its device and its top (#5789)');
  assert.equal((await env.server.api('GET', '/api/projects/NoTop')).top, 'top');
  // no Design Summary opened by it, the Implementation tab kept in front (#8927, the maintainer's: opened at once before)
  await new Promise((r) => setTimeout(r, 500));
  assert.deepEqual(await page.eval(() => [!!window.SilinxApp.findDoc('summary'), document.getElementById('left').dataset.page]), [false, 'impl'], 'no Design Summary');
  // in Portuguese
  await page.eval(async () => { window.SilinxApp.S.project.top = ''; await window.SilinxApp.saveProjectJson(); window.SilinxApp.renderProcesses(); });
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#procs .task-no-top button')?.textContent === 'Definir Módulo de Topo…', [], { what: 'Portuguese' });
  assert.match((await note(page)).text, /^Não está definido nenhum módulo de topo/);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV });

// #9162: a project with no device on its bench (a Circuit project's) has no flow, whatever its top: the Implementation tab
// says why, as the menus' items do, with no Set Top Module… (it said "No top module is set" and offered one before)
uiTest('#9162 Implementation with no device on the bench: the reason, no Set Top Module…; Portuguese', E, async (page) => {
  // (a module and no top, as a Circuit project's: its tabs every task's, #8129)
  await makeProject(env, { name: 'NoDevImpl', start: 'circuit', top: '', files: { 'src/inv.vhd': INV } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('NoDevImpl');
  await page.waitFor(() => window.Silinx.project.onBench?.length === 0 && !document.getElementById('task-procs-tab')?.hidden, [], { what: 'the Implementation tab' });
  await page.implementation();
  await page.waitFor(() => !!document.querySelector('#procs .task-no-top')?.getClientRects().length, [], { what: 'the note' });
  const said = () => page.eval(() => { const n = document.querySelector('#procs .task-no-top'); return [n.querySelector('p').textContent, !!n.querySelector('button')]; });
  assert.deepEqual(await said(), ['Place an FPGA on the bench to implement or program it', false]);
  assert.deepEqual(await rows(page), [], 'no processes');
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  await page.waitFor(() => document.querySelector('#procs .task-no-top p')?.textContent.startsWith('Coloque'), [], { what: 'Portuguese' });
  assert.deepEqual(await said(), ['Coloque uma FPGA na bancada para a implementar ou programar', false]);
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV });

// #1422, #8051: with no top module nothing to try: the device's Try it off (Emulate's side panel said so before, with Set
// Top Module…, until the Emulate task went, #8051: Implement's says it, above); Implement's Set Top Module… chooses one,
// its Try it then on, in Implement's tree too
uiTest('#1422 #8051 Tasks: no Emulate task; with no top module the device\'s Try it is off, Set Top Module… turns it on', E, async (page) => {
  await makeProject(env, { name: 'NoTopEmu', top: '', files: { 'xc3s250e/src/inv.vhd': INV, 'xc3s250e/src/top.vhd': TOP } });
  await page.setViewport(1366, 768);
  await tasksInterface(page);
  await page.openProject('NoTopEmu');
  await page.eval(async () => { window.SilinxApp.S.project.top = ''; await window.SilinxApp.saveProjectJson(); window.SilinxApp.renderProcesses(); });
  assert.deepEqual(await page.eval(() => [!!document.querySelector('#task-switch .task-btn[data-task="emu"]'), !!document.getElementById('task-emu-panel')]), [false, false]);
  await page.leftTab('design');
  const dev = await page.waitFor(() => document.querySelector('#hier .row[data-key="device"] .lbl')?.textContent, [], { what: 'the device\'s row' });
  const tryIt = async () => (await rowItems(page, '#hier', dev)).filter((i) => /^Try it( \(disabled\))?$/.test(i));   // (by its name: Open is first, #11304)
  assert.deepEqual(await tryIt(), ['Try it (disabled)']);
  await page.implementation();
  await page.waitFor(() => !!document.querySelector('#procs .task-no-top')?.getClientRects().length, [], { what: 'the note' });
  await page.click('#procs .task-no-top button');
  await page.waitDialog('Set Top Module');
  await page.eval(() => { document.querySelector('.dlg-overlay select').value = 'top'; });
  await page.dialogButton('OK');
  await page.waitFor(() => window.Silinx.project.top === 'top' && document.querySelector('#procs li[data-proc="pins"]')?.getClientRects().length > 0, [], { what: 'its processes (no Try it row, #8444)' });
  await page.click('#task-switch .task-btn[data-task="edit"]');
  await page.leftTab('design');
  assert.deepEqual(await tryIt(), ['Try it']);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
}, { build: DEV });

// #7468: a project with no top module (a multi-device one's) opens no Design Summary, not even for the moment before the
// Processes panel closed it (#1295): a test waiting for it as the open's end passed only when it looked in time
uiTest('#7468 a multi-device project (no top module) opened: no Design Summary, not even for a moment', E, async (page) => {
  await makeProject(env, { name: 'NoTopSys', template: 'uart-avr' });
  // (the documents' tabs watched from before the open to a second after it)
  await page.eval(() => {
    window.summarySeen = false;
    window.summaryWatch = new MutationObserver(() => { if (window.SilinxApp.findDoc('summary')) window.summarySeen = true; });
    window.summaryWatch.observe(document.getElementById('doc-tabs'), { childList: true, subtree: true });
  });
  await page.openProject('NoTopSys');
  await page.eval(() => new Promise((r) => setTimeout(r, 1500)));
  assert.deepEqual(await page.eval(() => { window.summaryWatch.disconnect(); return [window.SilinxApp.S.project.name, window.SilinxApp.S.project.top, window.summarySeen, !!window.SilinxApp.findDoc('summary')]; }),
    ['NoTopSys', '', false, false]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
