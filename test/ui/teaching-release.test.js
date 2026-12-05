// UI (#7391): the side panel's Teaching tab hidden in a release (core/build-channel.js's TEACHING_IN_RELEASE, the local
// server's channel 'release': SILINX_CHANNEL) until it is mature: no Teaching tab with a project open, in English and in
// Portuguese; its page asked for (a saved view's) opens the Design page instead; the Project menu's labs and exercises
// as they were. No warnings. (In the development build: test/ui/teaching-tab.test.js.)
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { process.env.SILINX_CHANNEL = 'release'; env = await setupUi(); delete process.env.SILINX_CHANNEL; });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const side = (page) => page.eval(() => ({
  shown: [...document.querySelectorAll('#left-tabs .tab[data-page]')].filter((t) => t.getClientRects().length).map((t) => t.dataset.page).filter((p) => !['procs', 'emu'].includes(p)),
  labels: [...document.querySelectorAll('#left-tabs .tab .tab-lbl')].filter((l) => l.getClientRects().length).map((l) => l.textContent) }));

uiTest('#7391 a release: no Teaching tab, in English and in Portuguese; its page asked for opens the Design page', E, async (page) => {
  assert.equal(await page.eval(() => globalThis.SILINX_CHANNEL), 'release');
  await makeProject(env, { name: 'NoTeach', template: 'gates-fpga' });
  await page.openProject('NoTeach');
  await page.waitFor(() => window.SilinxApp.S.project?.name === 'NoTeach', [], { what: 'the project' });
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab[data-page=teaching]').hidden), true);
  const en = await side(page);
  assert.deepEqual(en.shown, ['start', 'design', 'files', 'collab']);
  assert.equal(en.labels.includes('Teaching'), false);
  // (a saved view on the Teaching page: the Design page)
  await page.eval(async () => (await import('/js/app.js')).showLeftPage('teaching'));
  assert.deepEqual(await page.eval(() => [document.querySelector('#left-tabs .tab.active')?.dataset.page, [...document.querySelectorAll('.left-page')].filter((p) => !p.hidden).map((p) => p.dataset.page)]), ['design', ['design']]);
  // (the Project menu's Guided Labs… as before)
  await page.menu('Project', 'Guided Labs…');
  await page.waitDialog('Guided Labs');
  await page.dialogButton('Cancel');
  await page.waitNoDialog();
  await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
  try {
    const pt = await side(page);
    assert.deepEqual(pt.shown, en.shown);
    assert.equal(pt.labels.includes('Ensino'), false);
    assert.ok(pt.labels.includes('Ficheiros'), pt.labels.join());
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  const lines = await page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent.trim()));
  assert.deepEqual(lines.filter((l) => /^(WARNING|ERROR)/.test(l)), []);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn' || c.type === 'error').map((c) => c.text), []);
});
