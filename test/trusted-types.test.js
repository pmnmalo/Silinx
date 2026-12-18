// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The pages' Trusted Types policy (core/trusted-types.js, #7168 phase 3): the addresses a script is started from (a
// Worker's, a <script>'s, the service worker's) taken only from the page's own origin, a blob: Silinx made of its own
// script, or the browser edition's assets' site; a foreign one refused, with Trusted Types or without. The pages'
// sinks pass them through it: test/safe-output.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allowedScriptUrl, scriptBlobUrl, trustedScriptUrl, trustedHtml } from '../core/trusted-types.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PAGE = 'https://silinx.example/index.html';
const SITE = 'https://pmnmalo.github.io/Silinx/';
const ASSETS = 'https://assets.example/silinx/v1/';
const refused = { name: 'TypeError', message: /Silinx starts no script from/ };

test('#7168 the page\'s own origin: its paths, relative or absolute, taken as they are', () => {
  for (const url of ['/js/yosys-worker.js', 'js/bench-worker.js', 'https://silinx.example/vendor/elk/elk.bundled.js']) {
    assert.equal(allowedScriptUrl(url, { href: PAGE }), url);
  }
  // the Pages site's editions: the stable one at the root, dev/ beside it, the service worker of each
  assert.equal(allowedScriptUrl(`${SITE}dev/sw.js`, { href: `${SITE}dev/` }), `${SITE}dev/sw.js`);
  assert.equal(allowedScriptUrl(new URL('/js/x.js', PAGE), { href: PAGE }), 'https://silinx.example/js/x.js', 'a URL object: its text');
});

test('#7168 a foreign origin, a data: or javascript: address, a blob: Silinx did not make: refused', () => {
  for (const url of ['https://evil.example/x.js', '//evil.example/x.js', 'http://silinx.example/js/x.js',
    'https://silinx.example:8443/js/x.js', 'data:text/javascript,alert(1)', 'javascript:alert(1)',
    'blob:https://silinx.example/0b6e7f5c-0000-4000-8000-000000000000', 'ws://silinx.example/x.js']) {
    assert.throws(() => allowedScriptUrl(url, { href: PAGE }), refused, url);
  }
  assert.throws(() => allowedScriptUrl('https://evil.example/x.js', { href: PAGE, site: ASSETS }), refused, 'the assets\' site is not any site');
  assert.throws(() => allowedScriptUrl('https://assets.example/silinx/v2/x.js', { href: PAGE, site: ASSETS }), refused,
    'only under the site\'s folder');
  assert.throws(() => trustedScriptUrl('https://evil.example/x.js', { href: PAGE }), refused, 'trustedScriptUrl checks it too');
});

test('#7168 a blob: of Silinx\'s own script (a Worker\'s embedded text, the single-file edition\'s): taken, the same address only', () => {
  const url = scriptBlobUrl('postMessage(1)');
  assert.match(url, /^blob:/);
  assert.equal(allowedScriptUrl(url, { href: PAGE }), url);
  assert.equal(allowedScriptUrl(url, { href: 'file:///Users/me/Silinx.html' }), url, 'from a page opened from a file');
  assert.equal(trustedScriptUrl(url), url, 'no Trusted Types: the string');
  const other = URL.createObjectURL(new Blob(['postMessage(2)'], { type: 'text/javascript' }));
  assert.throws(() => allowedScriptUrl(other, { href: PAGE }), refused, 'a blob: made elsewhere');
  URL.revokeObjectURL(other);
});

test('#7168 the browser edition\'s assets\' site: its folder\'s scripts taken, from a page of another origin or a file', () => {
  const url = `${ASSETS}yosys/yosys-bundle.js`;
  assert.equal(allowedScriptUrl(url, { href: PAGE, site: ASSETS }), url);
  assert.equal(allowedScriptUrl(url, { href: 'file:///Users/me/Silinx.html', site: ASSETS }), url);
  assert.equal(allowedScriptUrl(url, { href: PAGE, site: `${ASSETS}index.json` }), url, 'the site named by a file of its folder');
});

test('#7168 a page opened from a file (origin "null"): no address of its own, its blobs and the assets\' site only', () => {
  const href = 'file:///Users/me/Silinx.html';
  for (const url of ['js/x.js', 'file:///Users/me/x.js', 'https://silinx.example/js/x.js']) {
    assert.throws(() => allowedScriptUrl(url, { href }), refused, url);
  }
});

test('#7168 a Worker started from a blob: its address\'s origin is its page\'s', () => {
  const href = 'blob:https://silinx.example/0b6e7f5c-0000-4000-8000-000000000000';
  assert.equal(allowedScriptUrl('https://silinx.example/js/x.js', { href }), 'https://silinx.example/js/x.js');
  assert.throws(() => allowedScriptUrl('https://evil.example/js/x.js', { href }), refused);
});

test('#7168 no page (Node\'s tests): any path or http(s) address, nothing else', () => {
  assert.equal(allowedScriptUrl('https://silinx.example/js/x.js', { href: undefined }), 'https://silinx.example/js/x.js');
  assert.throws(() => allowedScriptUrl('data:text/javascript,1', { href: undefined }), refused);
  assert.equal(allowedScriptUrl('/js/x.js', { href: undefined }), '/js/x.js');
  assert.throws(() => allowedScriptUrl('javascript:1', { href: undefined }), refused);
});

test('#7168 with Trusted Types: one policy, `silinx`, its HTML and its scripts\' addresses; a refused address never reaches it', async () => {
  const made = [];
  globalThis.trustedTypes = {
    createPolicy(name, rules) {
      made.push(name);
      return { createHTML: (s) => ({ html: rules.createHTML(s) }), createScriptURL: (s) => ({ url: rules.createScriptURL(s) }) };
    },
  };
  try {
    const m = await import('../core/trusted-types.js?policy');
    assert.deepEqual(m.trustedHtml('<b>x</b>'), { html: '<b>x</b>' });
    assert.deepEqual(m.trustedScriptUrl('/js/x.js', { href: PAGE }), { url: '/js/x.js' });
    const blob = m.scriptBlobUrl('1');
    assert.deepEqual(m.trustedScriptUrl(blob, { href: PAGE }), { url: blob });
    assert.throws(() => m.trustedScriptUrl('https://evil.example/x.js', { href: PAGE }), refused);
    assert.deepEqual(made, ['silinx'], 'made once, on its first use');
  } finally {
    delete globalThis.trustedTypes;
  }
  assert.equal(trustedHtml('<i>'), '<i>', 'no Trusted Types: the string');
});

// every place the pages and their Workers start a script: its address through trustedScriptUrl (the Node-only modules,
// which start Node's worker_threads, are in server/ and the packages)
const SINK = /new (?:Shared)?Worker(?:Of)?\(|serviceWorker\.register\(|importScripts\(|\.src = |setAttribute\(\s*'src'/g;

test('#7168 every Worker, service worker and <script> of web/ and core/ starts from trustedScriptUrl(…)', () => {
  const files = execFileSync('git', ['ls-files', 'web', 'core'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(?:js|mjs|html)$/.test(f) && !/(?:^|\/)vendor\//.test(f));
  const sinks = [], bad = [];
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const scripts = src.includes("createElement('script')");
    for (const m of src.matchAll(SINK)) {
      const at = `${f}:${src.slice(0, m.index).split('\n').length}`;
      const rest = src.slice(m.index + m[0].length).trimStart();
      // an element's .src that is no <script>'s (an image's): not a script's address
      if (m[0] === '.src = ' && !scripts) continue;
      sinks.push(at);
      if (!rest.startsWith('trustedScriptUrl(')) bad.push(`${at}: ${m[0]}${rest.slice(0, 50)}`);
    }
  }
  assert.deepEqual(bad, [], 'a script started from an address that is not trustedScriptUrl\'s');
  assert.ok(sinks.length >= 14, `the sinks found (${sinks.length}): the scan still sees them`);
});
