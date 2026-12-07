// UI (#7707, the drawing editors' box selection, web/js/drawing-select.js, core/graph-group.js): the state diagram editor
// (traffic-fpga's traffic): a box dragged on the empty canvas selects the states all within it and the transitions between
// them (CARS and CARS_YELLOW, t2; ALL_RED beside, not); Shift + click adds a state; the group dragged together by one of
// its states, its transitions following, one Undo; Delete of the group with its transitions, one Undo; copied and pasted,
// the pasted states selected; Properties' count, in Portuguese. The background no longer pans with the left button. No
// errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const ED = '.doc:not([hidden]) .fsm-editor';
const model = (page) => page.eval(() => window.Silinx.active.fsmEditor.getModel());
const st = (m, id) => m.states.find((s) => s.id === id);
const circle = (page, id) => page.eval((ed, x) => { const g = document.querySelector(`${ed} [data-state="${x}"]`), r = (g.querySelector('circle') ?? g).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, ED, id);
async function boxRound(page, ids, pad = 14) {
  const rs = await Promise.all(ids.map((id) => circle(page, id)));
  return { a: { x: Math.min(...rs.map((r) => r.l)) - pad, y: Math.min(...rs.map((r) => r.t)) - pad }, b: { x: Math.max(...rs.map((r) => r.r)) + pad, y: Math.max(...rs.map((r) => r.b)) + pad } };
}
async function band(page, { a, b }) {
  await page.mouse('mouseMoved', a.x, a.y);
  await page.mouse('mousePressed', a.x, a.y);
  for (let i = 1; i <= 6; i++) await page.mouse('mouseMoved', a.x + (b.x - a.x) * i / 6, a.y + (b.y - a.y) * i / 6, { buttons: 1 });
  await page.mouse('mouseReleased', b.x, b.y);
}
const selected = (page) => page.eval(() => [...(window.Silinx.active.fsmEditor.sharedSelection()?.items ?? [])].sort());
const title = (page) => page.eval((ed) => document.querySelector(`${ed} .asm-side section:not([hidden]) h3`)?.textContent ?? null, ED);

uiTest('#7707 the state diagram: a box selects, Shift adds; the group moved, deleted, copied and pasted, one Undo each; Portuguese', () => env, async (page) => {
  await makeProject(env, { name: 'FsmBox', template: 'traffic-fpga' });
  await page.setViewport(1440, 900);
  await page.openProject('FsmBox');
  await page.eval(() => window.SilinxApp.openFile('basys2/src/traffic.fsm.json'));
  await page.waitFor((ed) => !!document.querySelector(`${ed} [data-state="s1"]`), [ED], { what: 'the diagram' });
  const m0 = await model(page);
  // a box round CARS and CARS_YELLOW: those, and their transition t2
  const r = await boxRound(page, ['s1', 's2']);
  assert.equal(await page.eval((p) => document.elementFromPoint(p.x, p.y)?.closest?.('[data-state],[data-trans]') ?? null, r.a), null, 'its corner on the background');
  await band(page, r);
  await page.waitFor(() => (window.Silinx.active.fsmEditor.sharedSelection()?.items ?? []).length > 1, [], { what: 'several selected' });
  assert.deepEqual(await selected(page), ['state:s1', 'state:s2', 'trans:t2']);
  assert.equal(await title(page), '3 objects selected');
  // Shift + click: ALL_RED added
  const s3 = await circle(page, 's3');
  await page.click({ x: s3.x, y: s3.y }, { modifiers: 8 });
  await page.waitFor(() => window.Silinx.active.fsmEditor.sharedSelection()?.items.length === 4, [], { what: 'ALL_RED added' });
  // the group dragged by CARS: the three states moved by the same steps, WALK not; one Undo
  const s1 = await circle(page, 's1');
  await page.drag({ x: s1.x, y: s1.y }, { x: s1.x + 50, y: s1.y });
  const m1 = await model(page);
  const dx = st(m1, 's1').x - st(m0, 's1').x;
  assert.ok(dx > 0);
  assert.deepEqual(['s1', 's2', 's3', 's4'].map((id) => st(m1, id).x - st(m0, id).x), [dx, dx, dx, 0]);
  await page.key('z', { modifiers: 2 });
  await page.waitFor((x) => window.Silinx.active.fsmEditor.getModel().states.find((s) => s.id === 's1').x === x, [st(m0, 's1').x], { what: 'the move undone' });
  // the group deleted with its transitions, one Undo
  await band(page, await boxRound(page, ['s1', 's2']));
  await page.key('Delete');
  await page.waitFor(() => !window.Silinx.active.fsmEditor.getModel().states.some((s) => s.id === 's1' || s.id === 's2'), [], { what: 'deleted' });
  assert.ok(!(await model(page)).transitions.some((t) => ['s1', 's2'].includes(t.from) || ['s1', 's2'].includes(t.to)), 'their transitions with them');
  await page.key('z', { modifiers: 2 });
  await page.waitFor((n) => window.Silinx.active.fsmEditor.getModel().transitions.length === n, [m0.transitions.length], { what: 'back' });
  // copied and pasted: two new states, selected
  await band(page, await boxRound(page, ['s1', 's2']));
  await page.key('c', { modifiers: 2 });
  await page.key('v', { modifiers: 2 });
  await page.waitFor((n) => window.Silinx.active.fsmEditor.getModel().states.length === n + 2, [m0.states.length], { what: 'pasted' });
  assert.equal(await title(page), '2 objects selected');
  // in Portuguese: the count
  try {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('pt'));
    await page.waitFor((ed) => document.querySelector(`${ed} .asm-side section:not([hidden]) h3`)?.textContent === '2 objetos selecionados', [ED], { what: 'Portuguese' });
  } finally {
    await page.eval(async () => (await import('/js/i18n.js')).setLanguage('en'));
  }
  assert.deepEqual(page.console.filter((c) => c.type === 'error').map((c) => c.text), []);
});
