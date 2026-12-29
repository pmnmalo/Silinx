// A project's file read as one that may not be there (`ifAny`, #11496: the build's state files, build/simulation.json and
// build/silinx-status.json): the server answers 204, no refused request, and the browser edition (web/js/api-local.js) null.
// Without it a 404 as before; every other refusal stays. A follower's page: test/collab-follow-api.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { scratchEnv, startApp } from './server-helpers.js';
import { memStorage } from './fixtures/mem-storage.js';

registerHooks({ resolve: (s, c, next) => {
  if (s === 'silinx-examples') return { url: 'data:text/javascript,export default {}', shortCircuit: true };
  return next(/^\/(core|packages)\//.test(s) ? new URL(`..${s}`, import.meta.url).href : s, c);
} });
globalThis.localStorage ??= memStorage();

const SIMS = 'build/simulation.json';
let tmp, app;
before(async () => { tmp = await scratchEnv('silinx-if-any-'); app = await startApp(); });
after(async () => { await app.close(); await fs.rm(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

test('#11496 the server: no such file a 204 when asked with ifAny, else a 404; a file there, empty too, its text; a bad path refused', async () => {
  await app.call('POST', '/projects', { name: 'Any', board: 'basys2' });
  const get = (path, more = '') => app.call('GET', `/projects/Any/file?path=${encodeURIComponent(path)}${more}`);
  assert.equal((await get(SIMS)).status, 404);
  assert.equal((await get(SIMS, '&ifAny=1')).status, 204);
  assert.equal((await get(SIMS, '&ifAny=0')).status, 404);
  await app.call('PUT', `/projects/Any/file?path=${encodeURIComponent(SIMS)}`, '{"runs":{}}');
  let r = await get(SIMS, '&ifAny=1');
  assert.equal(r.status, 200);
  assert.deepEqual(typeof r.body === 'string' ? JSON.parse(r.body) : r.body, { runs: {} });
  await app.call('PUT', '/projects/Any/file?path=notes.txt', '');
  r = await get('notes.txt', '&ifAny=1');
  assert.deepEqual([r.status, r.body], [200, '']);
  const bad = await get('../../etc/passwd', '&ifAny=1');
  assert.ok(bad.status >= 400 && bad.status < 500, `${bad.status}`);
});

test('#11496 the browser edition: null when asked with ifAny, else the same error as before; a file there its text', async () => {
  const { api } = await import('../web/js/api-local.js');
  await api.createProject({ name: 'here', board: 'basys2' });
  await assert.rejects(api.readFile('here', SIMS), { status: 404 });
  assert.equal(await api.readFile('here', SIMS, { ifAny: true }), null);
  assert.equal(await api.readFile('here', 'nothing.txt', { ifAny: true }), null);
  await api.writeFile('here', SIMS, '{"runs":{}}');
  assert.equal(await api.readFile('here', SIMS, { ifAny: true }), '{"runs":{}}');
});
