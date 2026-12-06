// UI (#7621, the maintainer's): a module's chip double-clicked in the Circuit editor opens its module, its row selected in
// the Design pane (blinky-fpga's bench: U1 : speed_ctrl opens its ASM chart; U2 : prescaler, an HDL module alone, its file);
// a catalogue IC's (a 7408) opens nothing. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .circuit-editor';
const front = (page) => page.eval(() => window.Silinx.active?.path ?? null);
const selected = (page, mod) => page.eval((m) => !!document.querySelector(`#hier .row.sel[data-module="${m}"]`), mod);
// the bench in front again, its part `id` double-clicked
async function dbl(page, id) {
  await page.eval(() => window.SilinxApp.activateDoc(window.SilinxApp.findDoc('circ:bench.circ.json')));
  await page.waitFor((ed, x) => !!document.querySelector(`${ed} [data-kind=part][data-id=${x}]`), [ED, id], { what: `${id} drawn` });
  await page.eval((x) => window.Silinx.active.circuitEditor.reveal({ id: x }), id);   // (in the middle of the view)
  const at = await page.eval((ed, x) => { const r = document.querySelector(`${ed} [data-kind=part][data-id=${x}]`).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, ED, id);
  await page.dblclick(at);
}

uiTest('#7621 a module\'s chip double-clicked opens its module (its drawing, else its HDL file), its row selected; a 7408\'s nothing', () => env, async (page) => {
  await makeProject(env, { name: 'ChipOpen', template: 'blinky-fpga' });
  await page.openProject('ChipOpen');
  await page.leftTab('design');
  await page.waitFor(() => !!document.querySelector('#hier .row[data-module="prescaler"]'), [], { what: 'the modules' });
  await page.eval(() => window.SilinxApp.openFile('bench.circ.json'));
  await page.waitFor(() => window.Silinx.active?.path === 'bench.circ.json' && !!window.Silinx.active.circuitEditor, [], { what: 'the bench' });
  await page.eval(() => {
    const ed = window.Silinx.active.circuitEditor, m = ed.getModel();
    ed.applyModel({ ...m, parts: [...m.parts, { id: 'U1', type: 'module:speed_ctrl', x: 0, y: 60 }, { id: 'U2', type: 'module:prescaler', x: 40, y: 60 }, { id: 'U3', type: '7408', x: 80, y: 60 }] }, { mine: true });
  });
  // its drawing, its row selected
  await dbl(page, 'U1');
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/speed_ctrl.asm.json', [], { what: 'speed_ctrl\'s ASM chart' });
  assert.ok(await selected(page, 'speed_ctrl'), 'its row selected');
  // an HDL module alone: its file
  await dbl(page, 'U2');
  await page.waitFor(() => window.Silinx.active?.path === 'basys2/src/counter.v', [], { what: 'prescaler\'s file, counter.v' });
  assert.ok(await selected(page, 'prescaler'));
  // a catalogue IC: nothing opened, the bench in front
  await dbl(page, 'U3');
  await new Promise((r) => setTimeout(r, 500));
  assert.equal(await front(page), 'bench.circ.json');
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
