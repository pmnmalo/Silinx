// The backend of a project followed live (web/js/collab-follow-api.js followApi): what a page asks of its own writes of a file
// (web/js/api.js ownTag, ownSent) before it reads one again, a document's whose file the owner changed (#11412): none, at once.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as Y from 'yjs';
import { memStorage } from './fixtures/mem-storage.js';
import { publishProject, putFile } from '../core/collab-doc.js';
import { readSettled, ownTexts } from '../core/text-tag.js';

registerHooks({ resolve: (s, c, next) => next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c) });
globalThis.localStorage ??= memStorage();
const { followApi } = await import('../web/js/collab-follow-api.js');
const { collab } = await import('../web/js/collab-state.js');

const F = 'src/t.bool.json';
for (const editor of [false, true]) {
  test(`#11412 ${editor ? 'an editor' : 'a viewer'}'s page has no write of its own to know or to wait for: the owner's change is read; what followApi does not define refuses`, async () => {
    const own = ownTexts(), doc = new Y.Doc();
    own.note('P', F, { tag: 't-1' });   // (this page's own backend: a project of the same name)
    const real = { ownTag: own.of, ownSent: own.sent, readFile: async () => assert.fail('not this page\'s server\'s'), deleteBuild: async () => assert.fail('not this page\'s server\'s') };
    publishProject(doc, { project: { name: 'P', files: [{ path: F }] }, files: { [F]: '{"rows":[0]}' } });
    Object.assign(collab, { role: 'follower', owner: 'Ana', project: 'P', editor });
    const api = { ...real, ...followApi(real, doc) };
    assert.equal(api.ownTag('P', F), null);
    assert.equal(await api.ownSent('P', F), undefined);
    assert.equal(await api.ownSent(), undefined);
    putFile(doc, F, '{"rows":[1]}');
    // (as web/js/project-watch.js readNow)
    assert.equal(await readSettled({ read: () => api.readFile('P', F), own: () => api.ownTag('P', F), sent: () => api.ownSent('P', F) }), '{"rows":[1]}');
    await assert.rejects(api.deleteBuild('P'), { status: 403 });
  });
}

test('#11496 a file that may not be there (ifAny): null when the shared project has none, its text when it has; without it, a 404', async () => {
  const doc = new Y.Doc();
  publishProject(doc, { project: { name: 'P', files: [{ path: F }] }, files: { [F]: '{"rows":[0]}' } });
  Object.assign(collab, { role: 'follower', owner: 'Ana', project: 'P', editor: false });
  const api = followApi({ readFile: async () => assert.fail('not this page\'s server\'s') }, doc);
  assert.equal(await api.readFile('P', 'build/simulation.json', { ifAny: true }), null);
  assert.equal(await api.readFile('P', F, { ifAny: true }), '{"rows":[0]}');
  await assert.rejects(api.readFile('P', 'build/simulation.json'), { status: 404 });
});
