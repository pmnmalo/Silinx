// UI (#7707, the drawing editors' box selection, web/js/drawing-select.js, core/graph-group.js): the Petri net editor
// (lock-fpga's alarm): a box dragged on the empty canvas selects the places, transitions and arcs all within it (p1, t1,
// p2 and their arcs a1, a2; t4 below, not); Shift + click adds one; the group dragged together by one of its items, its
// arcs following, one Undo; Delete of the group with its arcs, one Undo; copied and pasted, the pasted ones selected;
// Properties' count, in Portuguese. The background no longer pans with the left button. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .petri-editor';
const model = (page) => page.eval(() => window.Silinx.active.petriEditor.getModel());
const node = (m, id) => [...m.places, ...m.transitions].find((x) => x.id === id);
const rectOf = (page, ids, pad) => page.eval((ed, xs, p) => {
  const rs = xs.map((id) => document.querySelector(`${ed} [data-kind][data-id="${id}"]`).getBoundingClientRect());
  return { a: { x: Math.min(...rs.map((r) => r.left)) - p, y: Math.min(...rs.map((r) => r.top)) - p }, b: { x: Math.max(...rs.map((r) => r.right)) + p, y: Math.max(...rs.map((r) => r.bottom)) + p } };
}, ED, ids, pad);
async function band(page, { a, b }) {
  await page.mouse('mouseMoved', a.x, a.y);
  await page.mouse('mousePressed', a.x, a.y);
  for (let i = 1; i <= 6; i++) await page.mouse('mouseMoved', a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6, { buttons: 1 });
  await page.mouse('mouseReleased', b.x, b.y);
}
// (a place's circle's middle, a transition's bar's: not its label's)
const center = (page, id) => page.eval((ed, x) => { const g = document.querySelector(`${ed} [data-kind][data-id="${x}"]`), r = (g.querySelector('.pn-bar, .pn-circle') ?? g).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED, id);
const title = (page) => page.eval((ed) => document.querySelector(`${ed} .pn-selection:not([hidden]) h3`)?.textContent ?? null, ED);
const selected = (page) => page.eval(() => JSON.parse(JSON.stringify(window.Silinx.active.petriEditor.sharedSelection()?.items ?? [])));

uiTest('#7707 the Petri net: a box selects, Shift adds; the group moved, deleted, copied and pasted, one Undo each; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'PnBox', template: 'lock-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('PnBox');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/alarm.pn.json'));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-kind="place"][data-id="p1"]`), [ED], { what: 'the net' });
  const m0 = await model(page);
  // a box round p1, t1 and p2 (its places' circles within it): those, and the arcs between them
  const r = await rectOf(page, ['p1', 'p2'], 16);
  await band(page, r);
  await page.waitFor((ed) => /^\d+ objects selected$/.test(document.querySelector(`${ed} .pn-selection:not([hidden]) h3`)?.textContent ?? ''), [ED], { what: 'several selected' });
  assert.deepEqual((await selected(page)).sort(), ['arc:a1', 'arc:a2', 'place:p1', 'place:p2', 'transition:t1']);
  assert.equal(await title(page), '5 objects selected');
  // Shift + click: t4 added
  const t4 = await center(page, 't4');
  await page.click(t4, { modifiers: 8 });
  await page.waitFor((ed) => document.querySelector(`${ed} .pn-selection:not([hidden]) h3`)?.textContent === '6 objects selected', [ED], { what: 't4 added' });
  // the group dragged by p1: all four nodes moved by the same steps, one Undo
  await page.drag(await center(page, 'p1'), { x: (await center(page, 'p1')).x + 60, y: (await center(page, 'p1')).y });
  const m1 = await model(page);
  const dx = node(m1, 'p1').x - node(m0, 'p1').x;
  assert.ok(dx > 0);
  assert.deepEqual(['p1', 't1', 'p2', 't4', 'p3'].map((id) => node(m1, id).x - node(m0, id).x), [dx, dx, dx, dx, 0]);
  await page.key('z', { modifiers: 2 });
  await page.waitFor((x) => window.Silinx.active.petriEditor.getModel().places.find((p) => p.id === 'p1').x === x, [node(m0, 'p1').x], { what: 'the move undone' });
  // the group deleted with its arcs, one Undo
  await band(page, await rectOf(page, ['p1', 'p2'], 16));
  await page.key('Delete');
  await page.waitFor(() => { const m = window.Silinx.active.petriEditor.getModel(); return !m.places.some((p) => p.id === 'p1' || p.id === 'p2') && !m.transitions.some((t) => t.id === 't1'); }, [], { what: 'deleted' });
  assert.ok(!(await model(page)).arcs.some((a) => ['a1', 'a2', 'a3', 'a7', 'a8', 'a10'].includes(a.id)), 'their arcs with them');
  await page.key('z', { modifiers: 2 });
  await page.waitFor((n) => window.Silinx.active.petriEditor.getModel().arcs.length === n, [m0.arcs.length], { what: 'back' });
  // copied and pasted: three new nodes, selected (with the arcs between them)
  await band(page, await rectOf(page, ['p1', 'p2'], 16));
  await page.key('c', { modifiers: 2 });
  await page.key('v', { modifiers: 2 });
  await page.waitFor((n) => { const m = window.Silinx.active.petriEditor.getModel(); return m.places.length + m.transitions.length === n + 3; }, [m0.places.length + m0.transitions.length], { what: 'pasted' });
  assert.equal(await title(page), '3 objects selected');
  // in Portuguese: the count
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .pn-selection:not([hidden]) h3`)?.textContent === '3 objetos selecionados', [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
