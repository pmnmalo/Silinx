// The browser edition keeps a version of a project before a migration writes it (beforeMigrate, set as web/js/api-local.js
// sets it: web/js/versions-local.js's save) inside the project's own lock (#9795, web/js/project-store.js oneAtATime): that
// version is read from the store itself, never through a locked operation, which would wait for its own turn for ever, the
// project never open. In the browser's storage and in a workspace folder, with the browser's Web Locks and without.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fakeDirectory } from './fixtures/fs-access-fake.js';
import { fakeIndexedDB } from './fixtures/fake-idb.js';
import { memStorage } from './fixtures/mem-storage.js';
import { browserStore, folderStore, projectOps } from '../web/js/project-store.js';
import { localVersions } from '../web/js/versions-local.js';
import { normalizeDoc } from '../core/schdoc.js';
import { PROJECT_VERSION } from '../core/doc-format.js';

const V1 = { name: 'Old', version: 1, kind: 'design', device: { family: 'spartan3e', part: 'xc3s250e', package: 'cp132', speed: '-4' }, board: null, top: '', simTop: '', files: [], constraints: null, stimuli: {}, impl: { optMode: 'Speed', optLevel: 1 } };
const OLD_SCH = `${JSON.stringify({ version: 4, name: 'old', lang: 'vhdl', sheet: { w: 1700, h: 1100 }, symbols: [], wires: [], labels: [], ports: [] }, null, 1)}\n`;

// one holder of a name at a time, the others in their order, as the browser's
const webLocks = () => {
  const last = new Map();
  return { request: (key, fn) => { const r = (last.get(key) ?? Promise.resolve()).then(fn); last.set(key, r.catch(() => {})); return r; } };
};
/** `run`, or an error when it has not ended in 5 s: it waits for itself. */
const ends = async (what, run) => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what}: never ends, waiting for its own lock`)), 5000); });
  try { return await Promise.race([run(), late]); } finally { clearTimeout(timer); }
};
const PLACES = {
  'the browser\'s storage': () => { const store = browserStore(memStorage()); return { store, putOld: () => store.saveJson('Old', V1) }; },
  'a workspace folder': () => {
    const root = fakeDirectory('Silinx-projects');
    return { store: folderStore(root), putOld: async () => { const w = await (await (await root.getDirectoryHandle('Old')).getFileHandle('silinx.json', { create: true })).createWritable(); await w.write(`${JSON.stringify(V1, null, 2)}\n`); await w.close(); } };
  },
};

for (const [where, place] of Object.entries(PLACES)) for (const locks of [webLocks(), undefined]) {
  test(`#9795 ${where}, ${locks ? 'with' : 'without'} Web Locks: an older project opened, a document's first save in a newer format: a version kept before each, neither waiting for itself`, async (t) => {
    fakeIndexedDB().use(t);
    const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', { value: { locks }, configurable: true });
    t.after(() => (was ? Object.defineProperty(globalThis, 'navigator', was) : delete globalThis.navigator));
    const { store, putOld } = place();
    // (as web/js/api-local.js's)
    let versions = null;
    const versionsOf = async () => (versions ||= localVersions({ store: () => store, ops, snapshots: () => ({ read: async () => null }) }));
    const ops = projectOps(() => store, {}, { beforeMigrate: (name, { json } = {}) => versionsOf().then((v) => v.save(name, { reason: 'before-migrate', json })) });
    const kept = async () => (await (await versionsOf()).list('Old')).map((v) => v.reason);

    await ops.create({ name: 'Old', start: 'circuit' });
    await putOld();
    await ends('the opening', () => ops.project('Old'));
    assert.equal((await store.load('Old', { fresh: true })).json.version, PROJECT_VERSION, 'migrated');
    assert.deepEqual(await kept(), ['before-migrate']);
    const [first] = await (await versionsOf()).list('Old');
    assert.equal((await (await versionsOf()).read('Old', first.id)).json.version, 1, 'the description as it was');

    await ops.writeFile('Old', 'src/a.sch.json', OLD_SCH);
    await ends('the save', () => ops.writeFile('Old', 'src/a.sch.json', JSON.stringify(normalizeDoc(JSON.parse(OLD_SCH)))));
    assert.ok(JSON.parse(await ops.readFile('Old', 'src/a.sch.json')).version > 4, 'saved in the newer format');
    assert.deepEqual(await kept(), ['before-migrate', 'before-migrate']);
  });
}
