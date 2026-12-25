// The page's history over a project followed live (#10631): the calls whose files the server writes (web/js/history.js SERVER:
// a version's restore, a pull, a branch switched or merged, a contribution…) are the followed project's own once
// attach() took them (web/js/collab-follow-api.js followApi, the real one), never this page's server's: a restore asked of
// the owner, the others refused; the page's server's again once following ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as Y from 'yjs';
import { memStorage } from './fixtures/mem-storage.js';
import { createHistory } from '../web/js/history.js';
import { publishProject } from '../core/collab-doc.js';
import { watchRequests, putDone } from '../core/collab-versions.js';

registerHooks({ resolve: (s, c, next) => next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c) });
globalThis.localStorage ??= memStorage();
const { followApi } = await import('../web/js/collab-follow-api.js');
const { collab } = await import('../web/js/collab-state.js');

const NAMES = ['kicadImport', 'kicadCataloguePart', 'gitPull', 'gitSwitch', 'gitMerge', 'mergeContribution', 'undoMerge', 'syncXise'];
const PJ = { name: 'P', top: 'a', files: [{ path: 'src/a.vhd' }] };
// an owner's document and a participant's, joined; the participant's page: its server's calls (`served`: those it got) and
// its history, following the owner's project as web/js/collab-follow.js does
function room({ editor = true } = {}) {
  const owner = new Y.Doc(), doc = new Y.Doc(), served = [];
  owner.on('update', (u, from) => { if (from !== doc) Y.applyUpdate(doc, u, owner); });
  doc.on('update', (u, from) => { if (from !== owner) Y.applyUpdate(owner, u, doc); });
  publishProject(owner, { project: PJ, files: { 'src/a.vhd': 'A' } });
  const api = { project: async () => ({ ...structuredClone(PJ), fileTree: ['src/a.vhd'] }) };
  for (const k of ['readFile', 'readFileBytes', 'writeFile', 'deleteFile', 'renameFile', 'saveProject', 'restoreVersion', ...NAMES]) api[k] = async (...a) => { served.push([k, ...a]); return { ok: true }; };
  const h = createHistory(api, { project: () => 'P', files: () => ['src/a.vhd'], flush: async () => {}, restored: async () => {} });
  const own = { ...api };
  Object.assign(collab, { role: 'follower', owner: 'Ana', project: 'P', editor, session: { owner: () => ({ client: owner.clientID }) } });
  Object.assign(api, followApi(api, doc));
  const detach = h.attach();
  return { owner, api, served, h, leave: () => { Object.assign(api, own); detach(); } };
}
const REFUSED = { message: 'read only: you follow Ana\'s project (its owner edits it)', status: 403 };

test('an editor\'s restore of a version: asked of the owner, whose answer it gets, in a command and outside one; this page\'s server asked nothing', async () => {
  const r = room(), asked = [];
  watchRequests(r.owner, q => { asked.push([q.kind, q.id, q.path]); putDone(r.owner, { nonce: q.nonce, kind: q.kind, by: q.by, ok: true, line: 'done', result: { restored: q.id } }); });
  assert.deepEqual(await r.api.restoreVersion('P', 1, { path: 'src/a.vhd' }), { restored: '1' });
  let got;
  await r.h.run('Restore', async () => { got = await r.api.restoreVersion('P', 2); });
  assert.deepEqual(got, { restored: '2' });
  assert.deepEqual([asked, r.served], [[['restore', '1', 'src/a.vhd'], ['restore', '2', null]], []]);
});

test('a read-only follower\'s restore: refused, nothing asked of the owner nor of this page\'s server', async () => {
  const r = room({ editor: false }), asked = [];
  watchRequests(r.owner, q => asked.push(q));
  await assert.rejects(r.api.restoreVersion('P', 1), REFUSED);
  assert.deepEqual([asked, r.served], [[], []]);
});

for (const k of NAMES) {
  test(`${k} in a project followed: refused, this page's server not asked; asked again once following ends`, async () => {
    const r = room();
    await assert.rejects(r.api[k]('P', 'x'), REFUSED);
    await assert.rejects(r.h.run('Command', () => r.api[k]('P', 'x')), REFUSED);
    assert.deepEqual(r.served, []);
    r.leave();
    assert.deepEqual(await r.api[k]('P', 'x'), { ok: true });
    assert.deepEqual(r.served, [[k, 'P', 'x']]);
  });
}
