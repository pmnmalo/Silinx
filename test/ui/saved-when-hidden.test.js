// UI: the documents saved at once when the page stops being seen (#11575, web/js/documents.js saveWhenHidden): a tablet may end
// a page left behind another app with nothing asked. The page told it is hidden just after an edit, long before the
// autosave's 0.8 s: the edit is written; seen again, nothing more is. No warnings.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject, readWs } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const F = 'basys2/src/top.v', TEXT = 'module top(input a, output y);\n  assign y = a;\nendmodule\n';

uiTest('#11575 a page hidden just after an edit: every document with changes saved at once, not after the autosave\'s wait', () => env, async (page) => {
  const G = 'basys2/src/other.v', OTHER = 'module other(input a, output y);\n  assign y = ~a;\nendmodule\n';
  await makeProject(env, { name: 'Hidden', files: { [F]: TEXT, [G]: OTHER }, top: 'top', board: 'basys2' });
  await page.openProject('Hidden');
  for (const f of [F, G]) await page.eval((p) => window.SilinxApp.openFile(p), f);
  await page.waitFor(() => window.Silinx.docs.length === 2 && window.Silinx.docs.every((d) => d.editor), [], { what: 'both editors' });
  const out = await page.eval(async () => {
    const see = (v) => { Object.defineProperty(document, 'visibilityState', { get: () => v, configurable: true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); };
    // (the page's own timers of 0.8 s held: what is written is written by the page hidden)
    const real = window.setTimeout, held = [];
    window.setTimeout = (fn, ms, ...a) => { if (ms === 800) { held.push(fn); return 0; } return real(fn, ms, ...a); };
    const docs = window.Silinx.docs, wait = (ms) => new Promise((r) => real(r, ms));
    for (const d of docs) d.editor.setValue(`${d.editor.getValue()}// typed\n`);
    await wait(100);
    const before = docs.map((d) => d.dirty);
    see('visible');
    await wait(100);
    const seen = docs.map((d) => d.dirty);
    see('hidden');
    for (let i = 0; i < 100 && docs.some((d) => d.dirty); i++) await wait(50);
    window.setTimeout = real;
    see('visible');
    return { before, seen, after: docs.map((d) => d.dirty), held: held.length > 0 };
  });
  assert.deepEqual(out, { before: [true, true], seen: [true, true], after: [false, false], held: true });
  assert.deepEqual([await readWs(env, 'Hidden', F), await readWs(env, 'Hidden', G)], [`${TEXT}// typed\n`, `${OTHER}// typed\n`]);
  assert.deepEqual((await page.consoleText()).split('\n').filter((l) => /^(WARNING|ERROR)/.test(l)), []);
});
