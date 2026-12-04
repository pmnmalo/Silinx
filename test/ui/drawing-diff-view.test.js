// UI: Compare's marks of a drawing (#3197, web/js/drawing-diff-view.js) when an object's id holds CSS's own characters
// (#6934): the traffic example's state diagram against a copy with a state added whose id holds a newline, quotes,
// brackets and braces. Its marks' style sheet holds only the panes' selectors (every rule scoped by .diff-before or
// .diff-after), the page's look is as it was, and the state added is marked on the newer side alone. No errors.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { setupUi, uiTest, ROOT } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const ODD = 'x"\n] {} body { background: rgb(1, 2, 3) !important } x[y="\\';

uiTest('#6934 Compare: a drawing\'s object whose id holds CSS\'s characters is marked, its id never read as style', E, async (page) => {
  const text = fs.readFileSync(path.join(ROOT, 'examples', 'traffic-fpga', 'src', 'traffic.fsm.json'), 'utf8');
  const m = JSON.parse(text);
  m.states.push({ ...m.states[0], id: ODD, name: 'odd', x: m.states[0].x + 200 });
  const got = await page.eval(async (a, b, odd) => {
    const look = () => getComputedStyle(document.body).backgroundColor;
    const was = look();
    const { openCompare } = await import('/js/drawing-diff-view.js');
    await openCompare('src/traffic.fsm.json', { text: a, label: 'before' }, { text: b, label: 'after' });
    const split = document.querySelector('.diff-split');
    // (the marks a constructed sheet of the document, no <style> element: the page's policy, #6926)
    const sheet = document.adoptedStyleSheets.find((s) => [...s.cssRules].some((r) => r.selectorText?.startsWith('.diff-')));
    const elements = split.parentElement.querySelectorAll('style').length;
    const marked = await new Promise((resolve) => {
      const t0 = Date.now();
      const poll = () => {
        const els = ['before', 'after'].map((side) => [...split.querySelectorAll(`.diff-${side} [data-state]`)]);
        if (els[1].some((e) => e.dataset.state === odd) || Date.now() - t0 > 10000) {
          resolve(els.map((l) => l.filter((e) => getComputedStyle(e).filter !== 'none').map((e) => e.dataset.state)));
        } else setTimeout(poll, 100);
      };
      poll();
    });
    // (the selector the added state's mark expects, as the browser writes it back)
    const want = new CSSStyleSheet();
    want.replaceSync(`.diff-after [data-state="${CSS.escape(odd)}"] { color: red }`);
    return {
      same: look() === was,
      elements,
      selectors: [...sheet.cssRules].map((r) => (r.selectorText === want.cssRules[0].selectorText ? 'the added state' : r.cssText)),
      marked,
    };
  }, text, JSON.stringify(m, null, 2), ODD);
  assert.ok(got.same, "the page's background as it was");
  assert.deepEqual(got.selectors, ['the added state']);
  assert.equal(got.elements, 0);
  assert.deepEqual(got.marked, [[], [ODD]]);
  assert.deepEqual(page.console.filter((c) => c.type === 'warning' || c.type === 'warn').map((c) => c.text), []);
});
