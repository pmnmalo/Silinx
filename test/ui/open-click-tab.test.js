// UI (#9915): a tab of the side panel clicked while a project is still opening (its tabs already shown, its documents not
// reopened yet) stays in front once it is open, and the project's documents are reopened as they were; with no click, the
// project opens in Design (#1171). No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const DOCS = ['file:basys2/src/top.vhd', 'fsm:basys2/src/traffic.fsm.json'];

// the project opened, `tab` clicked as soon as its Design rows are drawn, before its documents are reopened: the page in
// front and the documents once it is open
const opened = (page, name, tab) => page.eval(async (n, t) => {
  let clicked = !t;
  const click = () => {
    if (clicked) return;
    if (window.Silinx.project?.name !== n || !document.querySelector('#hier .row')) { setTimeout(click, 0); return; }
    clicked = true;
    document.querySelector(`#left-tabs .tab[data-page="${t}"]`).click();
  };
  setTimeout(click, 0);
  await window.SilinxApp.openProject(n);
  return { clicked, page: document.getElementById('left').dataset.page, docs: window.Silinx.docs.map((d) => d.id) };
}, name, tab);

// the two projects, TabA with a source and a state diagram open, TabB in front
async function twoProjects(page, a, b) {
  for (const name of [a, b]) await makeProject(env, { name, template: 'traffic-fpga' });
  await page.openProject(a);
  await page.eval(async () => { await window.SilinxApp.openFile('basys2/src/top.vhd'); await window.SilinxApp.openFsm('basys2/src/traffic.fsm.json'); });
  await page.openProject(b);
}

uiTest('#9915 a tab clicked as a project opens stays in front; none clicked, Design', E, async (page) => {
  await twoProjects(page, 'TabA', 'TabB');
  for (const tab of ['impl', 'files', null]) {
    const r = await opened(page, 'TabA', tab);
    assert.deepEqual([r.clicked, r.page], [true, tab ?? 'design'], `clicked: ${tab}`);
    await page.openProject('TabB');
  }
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});

uiTest('#9915 a tab clicked as a project opens: its documents reopened as they were, after a reload too', E, async (page) => {
  await twoProjects(page, 'DocsA', 'DocsB');
  const r = await opened(page, 'DocsA', 'impl');
  assert.deepEqual([r.clicked, r.docs], [true, DOCS]);
  await page.reload();
  await page.waitFor(() => window.Silinx.project?.name === 'DocsA' && !document.documentElement.hasAttribute('data-starting'), [], { what: 'the project reopened' });
  assert.deepEqual(await page.eval(() => window.Silinx.docs.map((d) => d.id)), DOCS);
  assert.doesNotMatch(await page.consoleText(), /^\s*(ERROR|WARNING)/m);
});
