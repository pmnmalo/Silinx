// The drawings' queue of the page (web/js/page-store.js serialDrawings, #4750): what rewrites drawings or their HDL files
// runs one at a time, in the order asked, a failure not stopping the next; replaced a flag (S.syncing) that skipped a
// drawing's sync while another operation ran.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serialDrawings, pageStore } from '../web/js/page-store.js';

const tick = (ms) => new Promise((r) => setTimeout(r, ms));

test('#4750 serialDrawings: one at a time, in order, each one\'s result', async () => {
  const log = [];
  let running = 0, most = 0;
  const job = (name, ms) => async () => { running++; most = Math.max(most, running); log.push(`${name}+`); await tick(ms); log.push(`${name}-`); running--; return name; };
  const r = await Promise.all([serialDrawings(job('rename', 30)), serialDrawings(job('sync', 1)), serialDrawings(job('convert', 10))]);
  assert.deepEqual(r, ['rename', 'sync', 'convert']);
  assert.deepEqual(log, ['rename+', 'rename-', 'sync+', 'sync-', 'convert+', 'convert-']);
  assert.equal(most, 1);
});

test('#4750 serialDrawings: a failure is its caller\'s, the next one still runs', async () => {
  const failed = serialDrawings(async () => { await tick(5); throw new Error('no such file'); });
  const next = serialDrawings(() => 'ran');
  await assert.rejects(failed, /no such file/);
  assert.equal(await next, 'ran');
  // (a synchronous throw too)
  await assert.rejects(serialDrawings(() => { throw new Error('bad'); }), /bad/);
  assert.equal(await serialDrawings(() => 42), 42);
});

test('#4750 pageStore: the operations core/drawing-sync.js and core/rename-module.js use', () => {
  const P = pageStore();
  for (const k of ['readProject', 'fileTree', 'readSources', 'readFile', 'writeFile', 'deleteFile', 'renameFile', 'updateProject']) assert.equal(typeof P[k], 'function', k);
});

test('#9761 pageStore: a file deleted that is not there is nothing to do for a command, but when it asks; another error is thrown', async (t) => {
  const { api } = await import('../web/js/api.js');
  const was = api.deleteFile, said = (status, message) => Object.assign(new Error(message), { status });
  t.after(() => { api.deleteFile = was; });
  const asked = [];
  let error = said(404, 'no file or folder \'x\' in the project \'p\'');
  api.deleteFile = async (...a) => { asked.push(a); if (error) throw error; return { ok: true, trashed: '.trash/x' }; };
  assert.deepEqual(await pageStore().deleteFile('p', 'x', { trash: true }), { ok: true });
  await assert.rejects(pageStore().deleteFile('p', 'x', { mustExist: true }), { status: 404 });
  error = said(409, 'busy');
  await assert.rejects(pageStore().deleteFile('p', 'x'), { status: 409, message: 'busy' });
  error = null;
  assert.deepEqual(await pageStore().deleteFile('p', 'x', { trash: true }), { ok: true, trashed: '.trash/x' });
  assert.deepEqual(asked[0], ['p', 'x', { trash: true }]);
});
