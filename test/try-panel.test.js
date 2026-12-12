// Try it's side panels (#8138, web/js/try-panel.js trySides): collapsed when it starts, those of no use disabled, each put
// back as it was when it ends (one expanded or collapsed while it ran too); a panel folded by its class, one over the
// canvas on a narrow screen. The panel in the editors: test/ui/try-panel.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { foldPanel, overlayPanel, trySides } = await import('../web/js/try-panel.js');

/** An element's stand-in: its classes, its attributes, inert. */
function el() {
  const cls = new Set(), attrs = new Map();
  return {
    inert: false, attrs,
    classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c), toggle: (c, on) => { if (on ?? !cls.has(c)) cls.add(c); else cls.delete(c); return cls.has(c); } },
    setAttribute: (k, v) => attrs.set(k, v), removeAttribute: (k) => attrs.delete(k),
  };
}
/** A panel folded by the class `cls` of `root`, its folds recorded ([folded, remember]). */
function folding(root, cls, useful) {
  const side = el(), calls = [];
  const p = foldPanel(side, { root, cls, setFolded: (f, remember = true) => { root.classList.toggle(cls, f); calls.push([f, remember]); } }, useful);
  return { side, calls, p };
}
const off = (side) => [side.inert, side.classList.contains('try-off'), side.attrs.get('aria-disabled') ?? null];

test('#8138 Try it started: every side panel collapsed (not remembered), those of no use disabled; ended: each as it was', () => {
  const root = el();
  const parts = folding(root, 'parts-folded', false), props = folding(root, 'props-folded', true);
  const sides = trySides(() => [parts.p, props.p]);
  assert.equal(sides.active(), false);
  sides.start();
  assert.equal(sides.active(), true);
  assert.deepEqual([root.classList.contains('parts-folded'), root.classList.contains('props-folded')], [true, true]);
  assert.deepEqual([parts.calls, props.calls], [[[true, false]], [[true, false]]]);   // (the user's choice kept: not remembered)
  assert.deepEqual(off(parts.side), [true, true, 'true']);
  assert.deepEqual(off(props.side), [false, false, null]);
  sides.start();   // (started again: nothing more)
  assert.deepEqual([parts.calls.length, props.calls.length], [1, 1]);
  sides.end();
  assert.equal(sides.active(), false);
  assert.deepEqual([root.classList.contains('parts-folded'), root.classList.contains('props-folded')], [false, false]);
  assert.deepEqual([parts.calls.at(-1), props.calls.at(-1)], [[false, true], [false, true]]);
  assert.deepEqual(off(parts.side), [false, false, null]);
  sides.end();   // (ended again: nothing more)
  assert.deepEqual([parts.calls.length, props.calls.length], [2, 2]);
});

test('#8138 a panel collapsed before Try it stays collapsed after it, even expanded while it ran; one expanded before is expanded after, even collapsed while it ran', () => {
  const root = el();
  root.classList.add('props-folded');
  const props = folding(root, 'props-folded', true), sym = folding(root, 'sym-folded', false);
  const sides = trySides(() => [props.p, sym.p]);
  sides.start();
  assert.deepEqual(props.calls, []);   // (collapsed already: left as it is)
  props.p.setFolded(false);            // (expanded by a click while it runs)
  sides.end();
  assert.equal(root.classList.contains('props-folded'), true);
  assert.deepEqual(props.calls.at(-1), [true, true]);
  assert.equal(root.classList.contains('sym-folded'), false);
  // (expanded before, collapsed by hand while it ran: expanded after)
  sides.start();
  props.p.setFolded(false); props.p.setFolded(true);
  sides.end();
  assert.equal(root.classList.contains('props-folded'), true);
});

test('#8138 a panel over the canvas (a narrow screen) closed by Try it, open again after it; no panel, nothing', () => {
  const root = el(), side = el(), button = el();
  root.classList.add('side-open');
  const sides = trySides(() => [overlayPanel(side, root, 'side-open', button, true), null]);
  sides.start();
  assert.equal(root.classList.contains('side-open'), false);
  assert.equal(button.attrs.get('aria-pressed'), 'false');
  sides.end();
  assert.equal(root.classList.contains('side-open'), true);
  assert.equal(button.attrs.get('aria-pressed'), 'true');
  const none = trySides(() => []);
  none.start(); none.end();
  assert.equal(none.active(), false);
});

test('#8138 the editor\'s panels over the canvas (narrow.js\'s ☰ buttons, pressed) closed by their button while it runs, opened again after', () => {
  const press = (on) => { const b = el(); b.setAttribute('aria-pressed', String(on)); b.getAttribute = (k) => b.attrs.get(k); b.clicks = 0; b.click = () => { b.clicks++; b.setAttribute('aria-pressed', String(b.attrs.get('aria-pressed') !== 'true')); }; return b; };
  const open = press(true), shut = press(false);
  const root = { querySelectorAll: (s) => (s === '.narrow-only[aria-pressed="true"]' ? [open, shut].filter((b) => b.attrs.get('aria-pressed') === 'true') : []) };
  const sides = trySides(() => [], { root });
  sides.start();
  assert.deepEqual([open.attrs.get('aria-pressed'), open.clicks, shut.clicks], ['false', 1, 0]);
  sides.end();
  assert.deepEqual([open.attrs.get('aria-pressed'), open.clicks, shut.clicks], ['true', 2, 0]);
});
