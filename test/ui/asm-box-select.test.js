// UI (#7707, the drawing editors' box selection, web/js/drawing-select.js): the ASM chart editor (blinky-fpga's speed_ctrl):
// a box dragged on the empty canvas selects the boxes all within it (s1 and d1; d2, half in it, not); Shift adds those of a
// second box; a click on the empty canvas clears the selection; the selection dragged together by one of its boxes, one
// Undo; Delete of the group, one Undo; copied and pasted, the pasted boxes selected; Properties' count, in Portuguese.
// The background no longer pans with the left button (Space, the middle button, two fingers, the trackpad do). No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .asm-editor';
const model = (page) => page.eval(() => window.Silinx.active.asmEditor.getModel());
const at = (m, id) => { const n = m.nodes.find((x) => x.id === id); return n && [n.x, n.y]; };
// the boxes' screen rectangle, a margin round it
const around = (page, ids, pad = 24) => page.eval((ed, xs, p) => {
  const rs = xs.map((id) => document.querySelector(`${ed} [data-node="${id}"]`).getBoundingClientRect());
  return { a: { x: Math.min(...rs.map((r) => r.left)) - p, y: Math.min(...rs.map((r) => r.top)) - p }, b: { x: Math.max(...rs.map((r) => r.right)) + p, y: Math.max(...rs.map((r) => r.bottom)) + p } };
}, ED, ids, pad);
async function band(page, { a, b }, modifiers = 0) {
  await page.mouse('mouseMoved', a.x, a.y);
  await page.mouse('mousePressed', a.x, a.y, { modifiers });
  for (let i = 1; i <= 6; i++) await page.mouse('mouseMoved', a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6, { buttons: 1, modifiers });
  await page.mouse('mouseReleased', b.x, b.y, { modifiers });
}
const title = (page) => page.eval((ed) => document.querySelector(`${ed} .asm-selection:not([hidden]) h3`)?.textContent ?? null, ED);

uiTest('#7707 the ASM chart: a box selects, Shift adds, a click clears; the group moved, deleted, copied and pasted, one Undo each; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'AsmBox', template: 'blinky-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('AsmBox');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/speed_ctrl.asm.json'));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-node="s1"]`), [ED], { what: 'the chart' });
  const m0 = await model(page);
  // a box round s1 and d1: those two (d2 below, not in it)
  const r = await around(page, ['s1', 'd1']);
  assert.equal(await page.eval((p) => document.elementFromPoint(p.x, p.y)?.closest?.('[data-node]') ?? null, r.a), null, 'its corner on the background');
  await band(page, r);
  await page.waitFor((ed) => /^2 boxes selected$/.test(document.querySelector(`${ed} .asm-selection:not([hidden]) h3`)?.textContent ?? ''), [ED], { what: 'two selected' });
  // Shift: d2's box added
  await band(page, await around(page, ['d2'], 8), 8);
  await page.waitFor((ed) => /^3 boxes selected$/.test(document.querySelector(`${ed} .asm-selection:not([hidden]) h3`)?.textContent ?? ''), [ED], { what: 'three selected' });
  // the group dragged by s1: all three moved by the same steps, one Undo
  const s1 = await page.eval((ed) => { const r = document.querySelector(`${ed} [data-node="s1"]`).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED);
  await page.drag(s1, { x: s1.x + 60, y: s1.y });
  const m1 = await model(page);
  const dx = at(m1, 's1')[0] - at(m0, 's1')[0];
  assert.ok(dx > 0);
  assert.deepEqual(['s1', 'd1', 'd2', 'd3'].map((id) => at(m1, id)[0] - at(m0, id)[0]), [dx, dx, dx, 0]);
  await page.key('z', { modifiers: 2 });
  await page.waitFor((x) => window.Silinx.active.asmEditor.getModel().nodes.find((n) => n.id === 's1').x === x, [at(m0, 's1')[0]], { what: 'the move undone' });
  assert.deepEqual(at(await model(page), 'd2'), at(m0, 'd2'));
  // a click on the empty canvas: none selected
  await page.click(r.a);
  await page.waitFor((ed) => !document.querySelector(`${ed} .asm-selection:not([hidden]) h3`), [ED], { what: 'none selected' });
  // the group (s1, d1) deleted, one Undo
  await band(page, await around(page, ['s1', 'd1']));
  await page.key('Delete');
  await page.waitFor(() => !window.Silinx.active.asmEditor.getModel().nodes.some((n) => n.id === 's1' || n.id === 'd1'), [], { what: 'deleted' });
  await page.key('z', { modifiers: 2 });
  await page.waitFor(() => ['s1', 'd1'].every((id) => window.Silinx.active.asmEditor.getModel().nodes.some((n) => n.id === id)), [], { what: 'back' });
  // copied and pasted: two new boxes, selected
  await band(page, await around(page, ['s1', 'd1']));
  await page.key('c', { modifiers: 2 });
  await page.key('v', { modifiers: 2 });
  await page.waitFor((n) => window.Silinx.active.asmEditor.getModel().nodes.length === n + 2, [m0.nodes.length], { what: 'pasted' });
  assert.equal(await title(page), '2 boxes selected');
  // in Portuguese: the count
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .asm-selection:not([hidden]) h3`)?.textContent === '2 caixas selecionadas', [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
