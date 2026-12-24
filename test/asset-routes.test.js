// server/asset-routes.js (#6341): the folders outside web/ that createApp serves, mounted alone on an app of their
// own: what it serves, with its headers, and what it refuses, as server/server.js did before the move. #6920: a route that
// may download on its first request refuses another site's page.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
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
    '/vendor/yowasp-yosys/', '/packages/silinx-fpga/src/', '/packages/silinx-pic24/README.md', '/packages/silinx-avr-gcc/package.json', '/packages/silinx-riscv/package.json', '/packages/silinx-riscv/src/']) {
    const r = await fetch(origin + u, { redirect: 'manual' });
    assert.equal(r.status, 404, u);
  }
});

// the modules a file imports, statically or on demand, and those it names for a worker: their paths from the repository's root
const IMPORTED = /(?:\bfrom\s*|\bimport\s*\(?\s*|\bnew URL\(\s*)['"]((?:\.\.?)?\/[^'"\n]+\.m?js)['"]/g;
const importsOf = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n').matchAll(IMPORTED)
  .map(([, to]) => (to.startsWith('/') ? to.slice(1) : path.posix.join(path.posix.dirname(file), to)));

test('#9232 every module of a package that core/ and web/js/ import, and those it imports in turn, is served: a new package has its route', async () => {
  const found = new Map();   // (a package's module: the first file that imports it)
  const follow = (file) => { for (const to of importsOf(file)) if (to.startsWith('packages/') && !found.has(to)) { found.set(to, file); if (fs.existsSync(path.join(ROOT, to))) follow(to); } };
  for (const dir of ['core', 'web/js']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir), { recursive: true }).map((x) => String(x).replace(/\\/g, '/')).filter((x) => x.endsWith('.js')).sort()) follow(`${dir}/${f}`);
  }
  // (fewer: the imports no longer read as they are written)
  const packages = new Set([...found.keys()].map((x) => x.split('/')[1]));
  for (const name of ['silinx-fpga', 'silinx-hdl', 'silinx-pic24', 'silinx-msp430', 'silinx-cortexm', 'silinx-riscv', 'silinx-avr-gcc']) assert.ok(packages.has(name), name);
  const wrong = [];
  for (const [file, by] of found) {
    const r = await fetch(`${origin}/${file}`);
    await r.arrayBuffer();
    if (r.status !== 200 || !/javascript/.test(r.headers.get('content-type'))) wrong.push(`${file} (${by}): ${r.status}`);
  }
  assert.deepEqual(wrong, [], 'a package with no route in server/asset-routes.js');
});

test('#6341 a downloaded firmware\'s name that is not one: a 404 as JSON that does not repeat it', async () => {
  // (#8665: UVM's tarball's route the same, before anything is downloaded)
  for (const u of ['/vendor/rp2040/no-such%3Cb%3E.uf2', '/vendor/uvm/no-such%3Cb%3E.tar.gz', '/vendor/uvm/uvm-core-2020.3.0.tar.gz']) {
    const r = await fetch(origin + u);
    assert.deepEqual([r.status, await r.json()], [404, { error: 'no such file' }], u);
  }
});

test('#6920 a route that may download: another site\'s request refused before anything is downloaded; the page\'s own served', async () => {
  // (names that are no file of theirs, and the nextpnr packages installed: the old code answered them without a download)
  for (const u of ['/vendor/rp2040/nothing.uf2', '/vendor/micropython-jspi/nothing.wasm', '/vendor/nextpnr-spartan6/package.json', '/vendor/nextpnr-xc7/package.json', '/vendor/clang-arm/package.json', '/vendor/uvm/uvm-core-2020.3.1.tar.gz'])
    for (const site of ['cross-site', 'same-site']) {
      const r = await fetch(origin + u, { headers: { 'Sec-Fetch-Site': site } });
      assert.deepEqual([r.status, await r.json()], [403, { error: 'cross-site request refused' }], `${u} ${site}`);
    }
  // (the page's own: a name that is none answered as before)
  const r = await fetch(`${origin}/vendor/rp2040/nothing.uf2`, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
  assert.equal(r.status, 404);
  // (the other folders as before)
  assert.equal((await fetch(`${origin}/core/zip.js`, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status, 200);
});

test('#7545 a downloaded file kept under a dot-folder (~/.silinx/…) is served, not a 404', async () => {
  // (the JSPI MicroPython's route: its file kept is served as it is; the RP2040's and the micro:bit's send theirs the same way)
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-7545-')), '.silinx', 'micropython-jspi');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'micropython.mjs'), 'export const kept = 1;');
  process.env.SILINX_MICROPYTHON_JSPI_CACHE = dir;
  // (the kept file the pinned one, #8715: one that is not would be downloaded again, #8775)
  const { MICROPYTHON_JSPI_TESTING } = await import('../server/micropython-jspi.js');
  MICROPYTHON_JSPI_TESTING.files = [{ file: 'micropython.mjs', url: 'https://example.test/micropython.mjs', what: 'the test\'s module',
    sha256: crypto.createHash('sha256').update('export const kept = 1;').digest('hex') }];
  try {
    const r = await fetch(`${origin}/vendor/micropython-jspi/micropython.mjs`, { headers: { 'Sec-Fetch-Site': 'same-origin' } });
    assert.equal(r.status, 200);
    assert.equal(await r.text(), 'export const kept = 1;');
    // (a name that is none still a 404 as JSON)
    const n = await fetch(`${origin}/vendor/micropython-jspi/nothing.wasm`);
    assert.deepEqual([n.status, await n.json()], [404, { error: 'no such file' }]);
  } finally {
    MICROPYTHON_JSPI_TESTING.files = null;
    delete process.env.SILINX_MICROPYTHON_JSPI_CACHE;
    fs.rmSync(path.dirname(path.dirname(dir)), { recursive: true, force: true });
  }
});
