// The server started again (#11445): the page's request refused for its token alone is sent once more, with the one the
// browser has kept since; any other 403 is the answer, sent once: a file that cannot be written may come after others were.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fsp from 'node:fs/promises';
import { scratchEnv, startApp } from './server-helpers.js';

const kept = new Map();
globalThis.localStorage = { getItem: k => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) };
globalThis.location = { hash: '', pathname: '/', search: '' };
const { prefKey } = await import('../web/js/prefs.js');
const KEY = prefKey('silinx-token');
kept.set(KEY, 'the-token-before');   // (what the page starts with)
const { api } = await import('../web/js/api.js');

let tmp, app;
const was = globalThis.fetch, sent = [];
let answer;
before(async () => {
  tmp = await scratchEnv('silinx-token-again-');
  app = await startApp({ token: 'the-token-now' });
  globalThis.fetch = (url, opts) => { sent.push(opts.headers['X-Silinx-Token']); return answer(url, opts); };
});
after(async () => { globalThis.fetch = was; await app?.close(); await fsp.rm(tmp, { recursive: true, force: true }); });
const served = (url, opts) => was(app.base + url.replace(/^\/api/, ''), opts);
const refusal = (status, error) => async () => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } });
const asked = async () => { sent.length = 0; const r = await api.projects().then(x => x, e => e.message); return [r, [...sent]]; };

test('a 403 that is not of the token: said, the request not sent again, whatever token the browser keeps', async () => {
  kept.set(KEY, 'another-token');
  for (const error of ["'src/top.vhd': permission denied", 'cross-site request refused', "Project \"P\" is not trusted"]) {
    answer = refusal(403, error);
    assert.deepEqual(await asked(), [error, ['the-token-before']]);
  }
  answer = async () => new Response('Forbidden', { status: 403, statusText: 'Forbidden' });
  assert.deepEqual(await asked(), ['403 Forbidden', ['the-token-before']]);
});

test('the server\'s own refusal of the token: sent again with the one kept since, that one used from then on; the same one kept, not sent again', async () => {
  answer = served;
  kept.set(KEY, 'the-token-before');
  assert.deepEqual(await asked(), ['this Silinx server needs its token: open the URL it printed at start-up', ['the-token-before']]);
  kept.set(KEY, 'the-token-now');
  assert.deepEqual(await asked(), [[], ['the-token-before', 'the-token-now']]);
  assert.deepEqual(await asked(), [[], ['the-token-now']]);
});
