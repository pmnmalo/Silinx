// UI (#8444, the maintainer's): Design's Implementation tab holds the project's tree and its processes alone: no list of
// the flow's files above them (the top module's row with the constraints and the memory images under it, #4591, #4622,
// #4651; Implement's Files tab before, #4609, then above the tab's processes, #8388), nor a Try it row among the processes
// (the device's menu's and the toolbar's). Its first row is the project's (its [Circuit] badge, the bench's), then the
// device, its top and its processes, as on a single device project's Basys2 and on an iCE40 board. The constraints and the
// memory images are the Files view's; the Design page has no row of them (#8069, #8302). In Portuguese. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';
import { resolveBoard } from '../../server/devices.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

// the Implementation tab's side panel: the lists shown above the processes' tree (none), the flow's files' lists, the
// tree's rows shown
const implPanel = (page) => page.eval(() => {
  const panel = document.getElementById('proc-panel'), procs = document.getElementById('procs');
  const shown = (e) => e.getClientRects().length > 0;
  const above = [...panel.children].filter((e) => e !== procs && (e.compareDocumentPosition(procs) & Node.DOCUMENT_POSITION_FOLLOWING) && shown(e) && e.querySelector('.row'));
  return {
    above: above.map((e) => [...e.querySelectorAll('.row .lbl')].map((l) => l.textContent.trim())),
    flowLists: document.querySelectorAll('#task-impl-files, .task-flow-files').length,
    rows: [...procs.querySelectorAll('.row')].filter(shown).map((r) => r.querySelector('.lbl')?.textContent.trim()),
  };
});
async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
  assert.doesNotMatch(await page.consoleText(), /WARNING|ERROR/);
}
// the Implementation tab: nothing above its tree, no file nor Try it in it; the project's row first, then the device, the top
async function onlyTheTree(page, { project, top, files, tryIt = 'Try it' }) {
  await page.implementation();
  await page.waitFor((p, t) => { const l = [...document.querySelectorAll('#procs .row .lbl')].map((x) => x.textContent.trim()); return l[0] === p && l.includes(t); }, [project, top], { what: `${project}'s tree` });
  const got = await implPanel(page);
  assert.deepEqual(got.above, [], `${project}: nothing above the tree`);
  assert.equal(got.flowLists, 0, `${project}: no list of the flow's files`);
  assert.deepEqual([got.rows[0], got.rows[2]], [project, top], `${project}: ${got.rows}`);
  for (const f of [...files.map((p) => p.split('/').pop()), tryIt]) assert.ok(!got.rows.includes(f), `${project}: no ${f} row: ${got.rows}`);
  return got.rows;
}

uiTest('#8444 the Implementation tab: the project\'s tree and its processes alone, no top module and constraints above it, no Try it row (a single device project\'s Basys2, an iCE40 board); the files the Files view\'s; the Design page as it was; in Portuguese', E, async (page) => {
  const files = ['basys2/constraints/top.ucf', 'basys2/src/rom.mem'];
  await makeProject(env, { name: 'ImplOnly', template: 'blinky-fpga', files: { 'basys2/src/rom.mem': '00\n01\n' } });
  await page.setViewport(1680, 1050);
  await page.openProject('ImplOnly');
  // the Design page: its tree, no constraints nor memory image rows (#8069, #8302), as before
  await page.leftTab('design');
  await page.waitFor(() => [...document.querySelectorAll('#hier .row .lbl')].some((l) => l.textContent.trim() === 'top'), [], { what: 'the Design pane' });
  assert.deepEqual(await page.eval(() => [...document.querySelectorAll('#hier .row .lbl')].map((l) => l.textContent.trim()).filter((l) => /\.(ucf|mem)$/.test(l))), []);
  const rows = await onlyTheTree(page, { project: 'ImplOnly', top: 'top', files });
  // (the device, I/O Pin Planning and the implementation's processes still there)
  assert.equal(rows[1], 'Basys2');
  for (const p of ['Design Summary/Reports', 'I/O Pin Planning', 'Generate Programming File']) assert.ok(rows.includes(p), `${p}: ${rows}`);
  // the files: the Files view's rows
  await page.leftTab('files');
  for (const f of files) await page.waitFor((x) => !!document.querySelector(`#files-page tr[data-file="${x}"]`), [f], { what: `${f} in the Files view` });
  // in Portuguese: the same
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    await page.waitFor(() => document.querySelector('#task-procs-tab .tab-lbl')?.textContent === 'Implementação', [], { what: 'Portuguese' });
    await onlyTheTree(page, { project: 'ImplOnly', top: 'top', files, tryIt: 'Experimentar' });
  } finally { await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en')); }
  // an iCE40 board: its PCF neither
  await makeProject(env, { name: 'ImplIce', template: 'blinky-fpga', board: 'icebreaker', device: resolveBoard('icebreaker').device });
  await page.openProject('ImplIce');
  await onlyTheTree(page, { project: 'ImplIce', top: 'top', files: ['icebreaker/constraints/top.pcf'] });
  await noWarnings(page);
}, { ui: 'silinx' });
