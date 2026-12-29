// UI: web/js/app.js split (#10853's phase 4): the open documents, a text file's document and Cut / Copy / Paste / Delete in modules
// of their own, the same functions app.js gives; a file opened, edited through the clipboard, saved and closed by them.
import { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { setupUi, uiTest, makeProject } from './harness.js';

let env;
before(async () => { env = await setupUi(); });
after(async () => { await env?.teardown?.(); });
const E = () => env;

const A = 'module a(input x, output y);\n  assign y = x;\nendmodule\n';

uiTest('#10853 documents.js, text-doc.js and edit-clip.js: app.js\'s own functions; a file opened, cut and pasted, saved, closed', E, async (page) => {
  const same = await page.eval(async () => {
    const app = await import('/js/app.js'), out = {};
    for (const m of ['edit-clip', 'documents', 'text-doc']) {
      const own = await import(`/js/${m}.js`);
      out[m] = Object.keys(own).filter((n) => app[n] !== own[n]);   // (what app.js does not give: its helpers for the others)
    }
    return out;
  });
  assert.deepEqual(same, { 'edit-clip': ['textClip'], documents: ['docPath', 'retitleDoc', 'saveWhenHidden'], 'text-doc': [] });
  await makeProject(env, { name: 'Split', top: 'a', files: { 'xc3s250e/src/a.v': A } });
  await page.openProject('Split');
  await page.waitFor(() => window.Silinx.modules?.some((m) => m.name === 'a'), [], { what: 'the module' });
  const got = await page.eval(async () => {
    const T = await import('/js/text-doc.js'), D = await import('/js/documents.js'), C = await import('/js/edit-clip.js');
    const d = await T.openFile('xc3s250e/src/a.v'), open = [D.findDoc('file:xc3s250e/src/a.v') === d, window.Silinx.active === d, D.docPath(d)];
    document.activeElement?.blur?.();
    const none = [C.canCopyAny(), C.canDeleteAny()];
    d._userAt = Date.now();
    d.editor.exec('selectAll');
    const some = [C.canCopyAny(), C.canDeleteAny()];
    C.cutAny();
    const cut = d.editor.getValue();
    await C.pasteAny(); await C.pasteAny();
    const text = d.editor.getValue(), dirty = d.dirty;
    const saved = await D.flushDoc(d);
    const closed = [d.dirty, await D.closeDoc(d), D.findDoc('file:xc3s250e/src/a.v') ?? null];
    return { open, none, some, cut, text, dirty, saved, closed };
  });
  assert.deepEqual(got, { open: [true, true, 'xc3s250e/src/a.v'], none: [false, false], some: [true, true], cut: '', text: A + A, dirty: true, saved: true, closed: [false, true, null] });
  assert.equal(await env.server.api('GET', '/api/projects/Split/file?path=xc3s250e/src/a.v', undefined, { text: true }), A + A);
});
