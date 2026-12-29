// UI (#11521): the Implementation tab in front while a device is placed on the bench, then taken off: its rows there, then gone, once the
// bench is saved, the tab as it is and the other devices' rows as they were. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });

uiTest('#11521 a device placed on the bench, or taken off, while the Implementation tab is in front: its rows follow', () => env, async (page) => {
  await makeProject(env, { name: 'Placed', template: 'uart-two-fpga' });
  await page.openProject('Placed');
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.implementation();
  const rows = () => page.eval(() => [...document.querySelectorAll('#procs li')].map((l) => l.dataset.proc).filter((p) => /^impl-n-/.test(p)));
  const settled = (id, there) => page.waitFor((p, t) => !!document.querySelector(`#procs li[data-proc="impl-n-${p}"]`) === t, [id, there], { what: `${id} ${there ? 'there' : 'gone'}` });
  await settled('receiver', true);
  assert.deepEqual(await rows(), ['impl-n-sender', 'impl-n-receiver']);
  // (as the editor's own change: saved by itself)
  const edit = (add) => page.eval((a) => {
    const d = window.Silinx.docs.find((x) => x.id === 'circ:bench.circ.json'), m = d.circuitEditor.getModel();
    d.circuitEditor.applyModel({ ...m, parts: a ? [...m.parts, { id: 'N9', type: 'fpga-basys2', x: 900, y: 0, label: 'third', module: 'top' }] : m.parts.filter((p) => p.id !== 'N9') }, { mine: true });
  }, add);
  await edit(true);
  await settled('third', true);
  assert.deepEqual(await rows(), ['impl-n-sender', 'impl-n-receiver', 'impl-n-third']);
  // its plan asked for too: why it is not built, its row's tip
  await page.waitFor(() => /third/.test(document.querySelector('#procs li[data-proc="impl-n-third"] > .row')?.title ?? ''), [], { what: 'its plan' });
  await edit(false);
  await settled('third', false);
  assert.deepEqual(await rows(), ['impl-n-sender', 'impl-n-receiver']);
  assert.equal(await page.eval(() => document.getElementById('left').dataset.page), 'impl');
  assert.deepEqual(page.console.filter((c) => ['error', 'warning', 'warn'].includes(c.type)).map((c) => c.text), []);
}, { timeout: 120000 });
