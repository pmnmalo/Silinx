// server/asset-routes.js (#6341): the folders outside web/ that createApp serves, mounted alone on an app of their
// own: what it serves, with its headers, and what it refuses, as server/server.js did before the move.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { mountAssets, ASSET_CSP } from '../server/asset-routes.js';
import * as server from '../server/server.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let listening, origin;

before(async () => {
  const app = express();
  mountAssets(app, ROOT);
  await new Promise((ok) => { listening = app.listen(0, '127.0.0.1', ok); });
  origin = `http://127.0.0.1:${listening.address().port}`;
});
after(() => new Promise((ok) => listening.close(ok)));

test('#6341 server.js still exports ASSET_CSP, the module\'s own', () => {
  assert.equal(server.ASSET_CSP, ASSET_CSP);
  assert.equal(ASSET_CSP, "default-src 'none'; sandbox");
  assert.equal(typeof server.createApp, 'function');
});

test('#6341 the app\'s scripts and data, from core/, the packages and node_modules: the data with the CSP, the scripts without', async () => {
  for (const [u, type, csp] of [['/core/zip.js', /javascript/, null], ['/packages/silinx-hdl/src/vhdl/parser.js', /javascript/, null],
    ['/packages/silinx-pic24/src/index.js', /javascript/, null], ['/vendor/elk/elk-worker.min.js', /javascript/, null],
    ['/vendor/npm/lib0/array.js', /javascript/, null], ['/vendor/yowasp-yosys/package.json', /json/, ASSET_CSP],
    ['/vendor/npm/lib0/README.md', /markdown/, ASSET_CSP]]) {
    const r = await fetch(origin + u);
    assert.equal(r.status, 200, u);
    assert.match(r.headers.get('content-type'), type, u);
    assert.equal(r.headers.get('content-security-policy'), csp, u);
  }
  // (avr8js's imports with no extension, resolved as a bundler does)
  const r = await fetch(`${origin}/vendor/npm/avr8js/dist/esm/index`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /javascript/);
});

test('#6341 no document, no folder\'s index, nothing of a package\'s folder but its .js files where only those are served', async () => {
  for (const u of ['/vendor/npm/lib0/test.html', '/vendor/npm/lib0/test%2Ehtml', '/vendor/npm/lib0/TEST.HTML', '/vendor/npm/lib0/', '/core/',
    '/vendor/yowasp-yosys/', '/packages/silinx-fpga/src/', '/packages/silinx-pic24/README.md', '/packages/silinx-avr-gcc/package.json']) {
    const r = await fetch(origin + u, { redirect: 'manual' });
    assert.equal(r.status, 404, u);
  }
});

test('#6341 a downloaded firmware\'s name that is not one: a 404 as JSON that does not repeat it', async () => {
  const r = await fetch(`${origin}/vendor/rp2040/no-such%3Cb%3E.uf2`);
  assert.equal(r.status, 404);
  assert.deepEqual(await r.json(), { error: 'no such file' });
});
