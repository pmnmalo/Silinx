// UI (#10705): the open tabs of a circuit and of a register map come back when the page is loaded again, as any
// drawing's, and are in the view of a copied link; no warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

uiTest('#10705 a circuit\'s and a register map\'s tabs reopened with the project, and in a link\'s view', E, async (page) => {
  await makeProject(env, { name: 'RegTabs', template: 'regs-avr' });
  await page.openProject('RegTabs');
  const map = await page.eval(() => window.Silinx.fileTree.find((f) => f.endsWith('.regs.json')));
  const ids = ['circ:bench.circ.json', `regs:${map}`];
  const opened = (what) => page.waitFor((w) => w.every((id) => window.Silinx.docs.some((d) => d.id === id)) && window.Silinx.active?.id === w[1], [ids], { what, timeout: 30000 });
  await page.eval(async (m) => { const d = await import('/js/drawings.js'); await d.openView('bench.circ.json'); await d.openView(m); }, map);
  await opened('the two tabs');
  const link = () => page.eval(async () => {
    const [v, l] = [await import('/js/view-state.js'), await import('/core/design-link.js')];
    return l.decodeUi(l.encodeUi(v.currentViewState())).view;
  });
  const kept = await link();
  assert.deepEqual([ids.filter((id) => !kept.open.includes(id)), kept.active], [[], ids[1]]);
  await page.reload();
  await opened('the two tabs again');
  assert.deepEqual(page.console.filter((c) => /^(warning|warn|error)$/.test(c.type)).map((c) => c.text), []);
});
