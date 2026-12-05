// UI (#6710): a document opened once every document was closed brings its task forward (web/js/tasks.js
// followActive): the last one closed with none in its place is forgotten, not taken for the one the new document
// replaced (#854, which keeps the task). The Design Summary, opened behind with the project, closed: the
// constraints file then opened is Implement's, shown.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const front = (page) => page.eval(() => ({ task: document.documentElement.dataset.task, active: window.Silinx.active?.id,
  shown: [...document.querySelectorAll('#workspace > .doc')].filter((d) => d.getClientRects().length).length }));

uiTest('#6710 Tasks: a document opened after the last one was closed comes forward in its task', E, async (page) => {
  await makeProject(env, { name: 'TasksAfterNone', template: 'blinky-fpga' });
  await page.setViewport(1366, 768);
  await page.openProject('TasksAfterNone');
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'summary'), [], { what: 'the Design Summary opened with the project' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('summary')));
  await page.waitFor(() => !window.Silinx.docs.length, [], { what: 'no document left' });
  await page.eval(() => window.SilinxApp.openFile('basys2/constraints/top.ucf'));
  await page.waitFor(() => window.Silinx.active?.id === 'file:basys2/constraints/top.ucf', [], { what: 'the constraints file' });
  await page.waitFor(() => document.documentElement.dataset.task === 'impl', [], { what: 'Implement in front' });
  assert.deepEqual(await front(page), { task: 'impl', active: 'file:basys2/constraints/top.ucf', shown: 1 });
  assert.ok(await page.eval(() => document.querySelector('.doc:not([hidden]) .cm-editor')?.getClientRects().length > 0), 'its editor shown');
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
});
