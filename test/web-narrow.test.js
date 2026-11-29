// web/js/narrow.js (#266): the narrow screens' editors' panel buttons, with a minimal
// stand-in for the page (no browser): the state kept per viewer, no storage, the wide screens left
// alone; the breakpoint is the same in the stylesheets and the page's first-paint script.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const N = await import('../web/js/narrow.js');

// a page element: attributes, classes, click listeners
function el() {
  const attrs = {}, cls = new Set(), on = [];
  return {
    attrs, on,
    setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k] ?? null,
    classList: { add: (c) => cls.add(c), contains: (c) => cls.has(c), toggle: (c, f) => { const v = f ?? !cls.has(c); if (v) cls.add(c); else cls.delete(c); return v; } },
    addEventListener: (ev, fn) => on.push([ev, fn]),
    click() { for (const [ev, fn] of on) if (ev === 'click') fn(); },
  };
}
let page, store, narrow;
function setup({ storage = true, ui = 'silinx' } = {}) {
  store = {};
  const ids = {};
  page = { ids, html: { dataset: { ui } } };
  globalThis.document = { documentElement: page.html, getElementById: (id) => ids[id] || null };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      if (!storage) throw new Error('SecurityError: storage disabled');
      return { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    },
  });
  globalThis.matchMedia = (q) => ({ matches: q === N.NARROW_QUERY && narrow });
}
beforeEach(() => { narrow = true; setup(); });

test('the side panel\'s tabs watched (#4625): nothing to watch with no tab row (the drawer retired, #6414)', () => {
  assert.equal(N.initLeftTabs(), undefined);
  assert.equal(page.html.dataset.drawer, undefined);
});

test('an editor\'s panel button: hidden the first time, toggles its class on the editor, kept per viewer', () => {
  const root = el(), b = el();
  assert.equal(N.panelToggle(root, b, { key: N.PROPS_KEY }), b);
  assert.ok(b.classList.contains('narrow-only'));
  assert.ok(!root.classList.contains('side-open'));
  assert.equal(b.attrs['aria-pressed'], 'false');
  assert.deepEqual(store, {});
  b.click();
  assert.ok(root.classList.contains('side-open') && b.classList.contains('on'));
  assert.equal(b.attrs['aria-pressed'], 'true');
  assert.equal(store[N.PROPS_KEY], 'open');
  // another editor opened later: its panel as it was left; its own class and key
  const root2 = el(), b2 = el(), sym = el();
  N.panelToggle(root2, b2, { key: N.PROPS_KEY });
  N.panelToggle(root2, sym, { cls: 'pal-open', key: N.SYMBOLS_KEY });
  assert.ok(root2.classList.contains('side-open') && !root2.classList.contains('pal-open'));
  sym.click();
  assert.ok(root2.classList.contains('pal-open'));
  b2.click();
  assert.ok(!root2.classList.contains('side-open') && root2.classList.contains('pal-open'));
  assert.deepEqual(store, { [N.PROPS_KEY]: 'closed', [N.SYMBOLS_KEY]: 'open' });
});

test('no storage (private window, blocked site data): everything works, nothing kept', () => {
  setup({ storage: false });
  const root = el(), b = el();
  N.panelToggle(root, b, { key: N.PROPS_KEY });
  b.click();
  assert.ok(root.classList.contains('side-open'));
});

test('no matchMedia: a wide screen', () => {
  delete globalThis.matchMedia;
  assert.equal(N.isNarrow(), false);
});

test('the breakpoint (under 1024 px: 1024 px wide, an iPad in landscape, docked, #1418) is the same in the stylesheets and the scripts; no drawer (#6414)', () => {
  assert.equal(N.NARROW_QUERY, '(max-width: 1023px)');
  for (const f of ['app.css', 'silinx.css', 'asm-editor.css', 'sch-editor.css', 'tasks.css']) {
    const css = fs.readFileSync(path.join(ROOT, 'web/css', f), 'utf8');
    if (f !== 'silinx.css') assert.ok(css.includes('@media (max-width: 1023px)'), f);   // (silinx.css's: the drawer's, gone, #6414)
    assert.doesNotMatch(css, /max-width: 1024px|min-width: 1025px/, `${f}: no other breakpoint`);
  }
  assert.ok(fs.readFileSync(path.join(ROOT, 'web/js/tasks.js'), 'utf8').includes("matchMedia?.('(max-width: 1023px)')"));
  assert.ok(fs.readFileSync(path.join(ROOT, 'web/css/app.css'), 'utf8').includes('@media (min-width: 1024px) { .narrow-only { display: none !important; } }'));
  const html = fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8');
  assert.doesNotMatch(html, /drawer/);
});

test('a phone (#5121): under 600 px wide, the same breakpoint in phone.css; a phone is a narrow screen too', () => {
  assert.equal(N.PHONE_QUERY, '(max-width: 599px)');
  const css = fs.readFileSync(path.join(ROOT, 'web/css/phone.css'), 'utf8');
  assert.ok(css.includes('@media (max-width: 599px)'));
  assert.doesNotMatch(css, /max-width: (600|1023|1024)px/, 'no other breakpoint');
  assert.ok(fs.readFileSync(path.join(ROOT, 'web/index.html'), 'utf8').includes('<link rel="stylesheet" href="/css/phone.css">'));
  // the queries as a browser answers them at a width
  const at = (width) => (q) => ({ matches: width <= +q.match(/max-width: (\d+)px/)[1] });
  for (const [width, phone, narrow] of [[375, true, true], [599, true, true], [600, false, true], [768, false, true], [1024, false, false]]) {
    globalThis.matchMedia = at(width);
    assert.deepEqual([N.isPhone(), N.isNarrow()], [phone, narrow], `${width} px`);
  }
  delete globalThis.matchMedia;
  assert.equal(N.isPhone(), false, 'no matchMedia: not a phone');
});
