// UI (#6710): a document opened once every document was closed brings its task forward (web/js/tasks.js
// followActive): the last one closed with none in its place is forgotten, not taken for the one the new document
// replaced (#854, which keeps the task). The Design Summary, opened behind with the project, closed: opened again, it is
// shown, in Design (Implement's until #8388, which made Implement Design's Implementation tab).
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
  // (the Design Summary opened behind, as the project's opening did before #8388)
  await page.eval(() => window.SilinxApp.openSummary({ background: true }));
  await page.waitFor(() => window.Silinx.docs.some((d) => d.id === 'summary'), [], { what: 'the Design Summary opened behind' });
  assert.equal(await page.eval(() => document.documentElement.dataset.task), 'edit');
  await page.eval(() => window.SilinxApp.closeDoc(window.SilinxApp.findDoc('summary')));
  await page.waitFor(() => !window.Silinx.docs.length, [], { what: 'no document left' });
  await page.eval(() => window.SilinxApp.openSummary());
  await page.waitFor(() => window.Silinx.active?.id === 'summary', [], { what: 'the Design Summary' });
  await page.waitFor(() => window.SilinxApp.findDoc('summary')?.el.getClientRects().length, [], { what: 'the Design Summary shown' });
  assert.deepEqual(await front(page), { task: 'edit', active: 'summary', shown: 1 });
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
});
