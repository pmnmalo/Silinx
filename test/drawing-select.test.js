// A drawing editor's selection of several items (#7707, web/js/drawing-select.js, the Circuit editor's #7518 shared):
// Shift-click adding and removing one, its first item the editor's `sel`; a box selecting the items all within it (in the
// editor's units: the world's over `scale`), a click (a box under `min`) none, added to the selection before with `add`;
// the selection dragged together by `moveBy`, a refusal kept; the items kept after an undo or a merge's renames; the band
// drawn in the world and taken off. A world and a DOM of their own (no browser).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';

let doc;
before(() => {
  doc = globalThis.document;
  globalThis.document = { createElementNS: (ns, tag) => ({ tag, attrs: {}, isConnected: false, setAttribute(k, v) { this.attrs[k] = v; }, append() {}, remove() { this.isConnected = false; } }), createTextNode: (text) => ({ text }) };
});
after(() => { globalThis.document = doc; });

const { mountDrawingSelect } = await import('../web/js/drawing-select.js');
// a drawing of three nodes, each a point; inBox: those within; moveBy: their coordinates moved, one refused
const ITEMS = [{ kind: 'state', id: 'a', x: 10, y: 10 }, { kind: 'state', id: 'b', x: 50, y: 10 }, { kind: 'trans', id: 't', x: 30, y: 80 }];
function make({ scale = 1, min = 4 } = {}) {
  let first = null;
  const world = { kids: [], append(el) { this.kids.push(el); el.isConnected = true; } };
  const s = mountDrawingSelect({ sel: () => first, setSel: (x) => { first = x; }, world, scale, min,
    inBox: (b) => ITEMS.filter((i) => i.x >= b.l && i.x <= b.r && i.y >= b.t && i.y <= b.b).map(({ kind, id }) => ({ kind, id })),
    moveBy: (base, ids, by) => (ids.includes('t') && by[0] > 100 ? { error: 'too far' } : { model: { ...base, moved: { ids, by } } }) });
  return { s, world, first: () => first };
}

test('#7707 Shift-click adds and removes one, its first item the editor\'s', () => {
  const { s, first } = make();
  s.set({ kind: 'state', id: 'a' });
  s.toggle({ kind: 'trans', id: 't' });
  assert.deepEqual([s.ids(), s.many(), first()], [['a', 't'], true, { kind: 'state', id: 'a' }]);
  s.toggle({ kind: 'state', id: 'a' });
  assert.deepEqual([s.ids(), first(), s.has({ kind: 'trans', id: 't' }), s.has({ kind: 'state', id: 't' })], [['t'], { kind: 'trans', id: 't' }, true, false]);
  s.toggle({ kind: 'trans', id: 't' });
  assert.deepEqual([s.ids(), first()], [[], null]);
});

test('#7707 a box: the items within it; a click none; added to the selection before; the band drawn, then taken off', () => {
  const { s, world } = make();
  s.bandStart({ x: 0, y: 0 }, false);
  assert.equal(s.banding(), true);
  s.bandTo({ x: 60, y: 20 });
  assert.deepEqual(world.kids[0].attrs, { class: 'asm-rubber', x: 0, y: 0, width: 60, height: 20 });
  s.bandEnd();
  assert.deepEqual([s.ids(), s.banding(), world.kids[0].isConnected], [['a', 'b'], false, false]);
  // (a click: none; the selection before cleared)
  s.bandStart({ x: 5, y: 5 }, false); s.bandTo({ x: 6, y: 6 }); s.bandEnd();
  assert.deepEqual(s.ids(), []);
  // (with `add`: the box's items after the selection before)
  s.set({ kind: 'trans', id: 't' });
  s.bandStart({ x: 40, y: 0 }, true); s.bandTo({ x: 60, y: 20 }); s.bandEnd();
  assert.deepEqual(s.ids(), ['t', 'b']);
  // (the editor's units: a circuit's grid steps, the world over its scale)
  const g = make({ scale: 10, min: 0.2 });
  g.s.bandStart({ x: 0, y: 0 }, false); g.s.bandTo({ x: 600, y: 200 }); g.s.bandEnd();
  assert.deepEqual(g.s.ids(), ['a', 'b']);
});

test('#7707 the selection dragged together; a refusal kept; after an undo or a merge, the items kept and renamed', () => {
  const { s } = make();
  s.set({ kind: 'state', id: 'a' }, [{ kind: 'trans', id: 't' }]);
  const d = s.groupStart([0, 0], { name: 'm' });
  assert.deepEqual(s.groupTo(d, [5, 3]), { name: 'm', moved: { ids: ['a', 't'], by: [5, 3] } });
  assert.deepEqual([d.moved, d.refused], [true, null]);
  assert.equal(s.groupTo(d, [5, 3]), null, 'the same place: nothing');
  assert.equal(s.groupTo(d, [200, 0]), null);
  assert.equal(d.refused, 'too far');
  s.keep((id) => id !== 't', new Map([['a', 'a2']]));
  assert.deepEqual(s.items(), [{ kind: 'state', id: 'a2' }]);
  s.bandStart({ x: 0, y: 0 }, false); s.cancel();
  assert.equal(s.banding(), false);
});

test('#7707 the editor\'s own selection of another item (a click, an undo): that one alone, the others dropped', () => {
  const sel = { v: null };
  const s = mountDrawingSelect({ sel: () => sel.v, setSel: (x) => { sel.v = x; }, world: { append() {} }, inBox: () => [], moveBy: () => ({}) });
  s.set({ kind: 'state', id: 'a' }, [{ kind: 'state', id: 'b' }]);
  assert.deepEqual(s.ids(), ['a', 'b']);
  sel.v = { kind: 'state', id: 'a' };   // (the same item, another object: kept)
  assert.deepEqual(s.ids(), ['a', 'b']);
  sel.v = { kind: 'trans', id: 't' };
  assert.deepEqual(s.ids(), ['t']);
  sel.v = null;
  assert.deepEqual(s.ids(), []);
});
