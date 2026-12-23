// UI: the side panel's tabs with no project open (#4257, #4322): the Start tab in the row, and Collaboration's (#4619: the
// GitHub sign-in, Open from GitHub Repository…), not Design, Files, Libraries, Teaching (#4577); Start active, its page only;
// a project opened brings the others back, on the tab last chosen, and closing it leaves the Start and Collaboration tabs again (the Silinx interface: on its Design page, #1171); an FPGA
// project and a design and simulation one (#3780); on a narrow screen (the Silinx interface's activity bar with its Start
// icon); the local server and the browser edition; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, ROOT } from './harness.js';
import { buildSite } from './site-lib.js';
import { buildInfo } from '../../server/build-commit.js';
import { VERSION } from '../../core/version.js';

let env, site;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

async function noWarnings(page) {
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
  assert.deepEqual(await page.eval(() => [document.getElementById('warn-count').textContent, ...[...document.querySelectorAll('#console-warnings .diag')].map((d) => d.textContent)]), ['']);
}
// the side panel as shown: its tab row (the tabs one can see, the active one) and its page
const side = (page) => page.eval(() => {
  const row = document.getElementById('left-tabs');
  const tabs = [...row.querySelectorAll('.tab[data-page]')].filter((t) => t.getClientRects().length).map((t) => t.dataset.page).filter((p) => p !== 'procs');
  return { row: row.getClientRects().length > 0, tabs, active: row.querySelector('.tab.active')?.dataset.page || null,
    pages: [...document.querySelectorAll('.left-page')].filter((p) => !p.hidden).map((p) => p.dataset.page) };
});
const NONE = { row: true, tabs: ['start', 'collab'], active: 'start', pages: ['start'] };
// the Start page shown, its boxes drawn, its tab beside it
async function startShown(page) {
  await page.waitFor(() => document.getElementById('start-page').getClientRects().length && document.querySelector('#start-page .start-box h3'), [], { what: 'the Start page' });
  assert.equal(await page.eval(() => document.querySelector('#left-tabs .tab.active[data-page="start"]')?.getClientRects().length > 0), true, 'the Start tab shown, active');
}
const close = async (page) => {
  await page.eval(() => window.SilinxApp.closeProject());
  await page.waitFor(() => !window.Silinx.project && document.documentElement.hasAttribute('data-no-project'), [], { what: 'the project closed' });
};
// opened as File ▸ Open Project does: no page asked
const open = async (page, name) => {
  await page.eval((n) => window.SilinxApp.openProject(n), name);
  await page.waitFor((n) => window.Silinx.project?.name === n && !document.documentElement.hasAttribute('data-no-project'), [name], { what: `${name} open` });
};

uiTest('#4257 #4322 #4619 no project: the Start and Collaboration tabs, the Start page only; a project opened brings the tabs back on the last chosen, closed leaves the Start and Collaboration tabs; a design project; a narrow screen', E, async (page) => {
  await page.setViewport(1366, 768);
  await close(page);
  assert.deepEqual(await side(page), NONE);
  await startShown(page);
  // an FPGA project: the tabs back; Files chosen
  await makeProject(env, { name: 'TabsFpga', template: 'gates-fpga' });
  await page.openProject('TabsFpga');
  const all = ['design', 'sim', 'impl', 'files', 'collab'];   // (no Teaching tab, #7391)
  assert.deepEqual(await side(page), { row: true, tabs: all, active: 'design', pages: ['design'] });
  await page.leftTab('files');
  await close(page);
  assert.deepEqual(await side(page), NONE);
  // opened again: on Files, the tab last chosen (the Silinx interface's layout by tasks: its Design page, #1171)
  const chosen = 'design';
  await open(page, 'TabsFpga');
  assert.deepEqual(await side(page), { row: true, tabs: all, active: chosen, pages: [chosen] });
  // a design and simulation project (never opened: nothing of its own kept): its tabs too, the same tab
  await makeProject(env, { name: 'TabsDesign', start: 'circuit' });
  await open(page, 'TabsDesign');
  assert.deepEqual(await side(page), { row: true, tabs: all, active: chosen, pages: [chosen] });
  await page.leftTab('collab');
  await close(page);
  assert.deepEqual(await side(page), NONE);
  // a narrow screen: the Start and Collaboration tabs (the Silinx interface: its activity bar's icons), the Start page; a project: the
  // tabs back
  await page.setViewport(820, 1000);
  assert.deepEqual((await side(page)).tabs, ['start', 'collab']);
  await startShown(page);
  await open(page, 'TabsFpga');
  await page.leftTab('design');
  await page.waitFor(() => document.getElementById('hier').getClientRects().length && document.querySelector('#hier .row'), [], { what: 'the Design page' });
  assert.deepEqual(await side(page), { row: true, tabs: all, active: 'design', pages: ['design'] });
  await close(page);
  assert.deepEqual(await side(page), NONE);
  await startShown(page);
  await page.setViewport(1366, 768);
  await noWarnings(page);
});

// the browser edition: the same, its project made with File ▸ New Project…
uiTest('#4257 #4322 #4619 the browser edition: the Start and Collaboration tabs with no project, the tabs with one, the Start and Collaboration tabs again once closed', () => (site?.skip ? { skip: site.skip } : env), async (page) => {
  site ??= await buildSite(env.tmp);
  if (site.skip) return;
  try {
    await page.setViewport(1366, 768);
    await page.goto(`${site.url}index.html`);
    await page.booted({ startup: true, what: 'site boot', timeout: 60000 });
    assert.deepEqual(await side(page), NONE);
    await startShown(page);
    await page.menu('File', 'New Project…');
    await page.waitDialog('New Project Wizard');
    await page.dialogButton('Next >');   // (its kind: With an FPGA, #5041)
    await page.fill('.dlg-overlay .wiz-main input[type=text]', 'WebTabs');
    await page.dialogButton('Next >');
    await page.dialogButton('Finish');
    await page.waitNoDialog();
    // (the wizard done: its toast, after the project opened and its Design page shown)
    await page.waitFor(() => window.Silinx.project?.name === 'WebTabs' && [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('WebTabs')), [], { what: 'WebTabs made' });
    // (the Implementation tab once the task bar's refresh has seen the project's tool, #8388)
    // (the site built here: a development build's, with the Teaching tab, but at the release's tagged commit, #10119)
    const teaching = buildInfo(ROOT, VERSION) ? ['teaching'] : [];
    const want = { row: true, tabs: ['design', 'sim', 'impl', 'files', 'collab', ...teaching], active: 'design', pages: ['design'] };
    for (let i = 0; i < 40 && JSON.stringify(await side(page)) !== JSON.stringify(want); i++) await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual(await side(page), want);
    await close(page);
    assert.deepEqual(await side(page), NONE);
    await noWarnings(page);
  } finally { site.close?.(); site = null; }
});
