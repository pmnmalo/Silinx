// UI (#7539): a document's tab follows its file when a command moves it, as Rename's does: Move to Library (pong-fpga's
// debounce.v open, in front: open at lib/debounce.v after, still in front, not closed) and a board placed on a circuit's
// bench (traffic-circuit's state diagram open: open at basys2/src/ after, its files moved into the device's folder). No
// warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;
const tabs = (page) => page.eval(() => window.Silinx.docs.map((d) => d.path).filter(Boolean));
const front = (page) => page.eval(() => window.Silinx.active?.path ?? null);
const problems = (page) => page.eval(() => [...document.querySelectorAll('#console-log .ln')].map((l) => l.textContent).filter((l) => /^(WARNING|ERROR)/.test(l)));

uiTest('#7539 Move to Library: the module\'s open tab follows its file into lib/, in front still', E, async (page) => {
  await makeProject(env, { name: 'TabsLib', template: 'pong-fpga' });
  await page.openProject('TabsLib');
  await page.leftTab('design');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/debounce.v'));
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/debounce.v', [], { what: 'debounce.v open' });
  await page.treeRow('#hier', 'db1 : debounce', { right: true, exact: true });
  await page.waitForSelector('body > .menu-popup');
  await page.click('body > .menu-popup .mi', { text: 'Move to Library' });
  await page.waitConsole(/^Move to Library: debounce \(basys2\/src\/debounce\.v → lib\/debounce\.v\)/m);
  await page.waitFor(() => window.Silinx.docs.some((d) => d.path === 'lib/debounce.v'), [], { what: 'its tab at its new place' });
  assert.ok(!(await tabs(page)).includes('basys2/src/debounce.v'));
  assert.equal(await front(page), 'lib/debounce.v');
  assert.deepEqual(await problems(page), []);
});

uiTest('#7539 a board placed on a circuit\'s bench: the open state diagram\'s tab follows its file into the device\'s folder', E, async (page) => {
  await makeProject(env, { name: 'TabsShape', template: 'traffic-circuit' });
  await page.openProject('TabsShape');
  await page.leftTab('design');
  await page.eval(() => window.SilinxApp.openFile('src/traffic.fsm.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'src/traffic.fsm.json', [], { what: 'the state diagram open' });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench open' });
  await page.eval(async () => {
    const d = window.Silinx.active, m = d.circuitEditor.getModel();
    d.circuitEditor.setModel({ ...m, parts: [...m.parts, { id: 'F1', type: 'fpga-basys2', x: 0, y: 40, label: 'fpga' }] });
    const app = await import('/js/app.js');
    app.setDirty(d, true);
    setTimeout(() => app.flushDoc(d));
  });
  await page.waitFor(() => window.Silinx.project?.board === 'basys2', [], { what: 'a single device' });
  await page.waitFor(() => window.Silinx.docs.some((d) => d.path === 'basys2/src/traffic.fsm.json'), [], { what: 'its tab at its new place' });
  assert.ok(!(await tabs(page)).includes('src/traffic.fsm.json'));
  assert.deepEqual(await problems(page), []);
});
