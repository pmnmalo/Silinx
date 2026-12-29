// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The pages' Trusted Types policy (core/trusted-types.js, #7168 phase 3): the addresses a script is started from (a
// Worker's, a <script>'s, the service worker's) taken only from the page's own origin, a blob: Silinx made of its own
// script, or the browser edition's assets' site; a foreign one refused, with Trusted Types or without; and the code it
// runs (scriptFunction, phase 4), from the modules listed here only. The pages' HTML sinks: test/safe-output.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allowedScriptUrl, scriptBlobUrl, scriptFunction, trustedScriptUrl, trustedHtml } from '../core/trusted-types.js';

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

test('#7168 no page\'s address (Node, where no location is): no address of its own, its blobs and the assets\' site only', () => {
  assert.equal(globalThis.location, undefined);
  for (const url of ['https://silinx.example/js/x.js', '/js/x.js', 'js/x.js', 'data:text/javascript,1', 'javascript:1']) {
    assert.throws(() => allowedScriptUrl(url), refused, url);
    assert.throws(() => trustedScriptUrl(url), refused, url);
  }
  const blob = scriptBlobUrl('1');
  assert.equal(allowedScriptUrl(blob), blob);
  assert.equal(allowedScriptUrl(`${ASSETS}x.js`, { site: ASSETS }), `${ASSETS}x.js`);
  // (a test that starts a Worker in Node gives it its page's address)
  globalThis.location = { href: PAGE };
  try {
    assert.equal(allowedScriptUrl('/js/x.js'), '/js/x.js');
  } finally {
    delete globalThis.location;
  }
});

test('#7168 with Trusted Types: one policy, `silinx`, its HTML and its scripts\' addresses; a refused address never reaches it', async () => {
  const made = [], scripts = [];
  globalThis.trustedTypes = {
    createPolicy(name, rules) {
      made.push(name);
      return {
        createHTML: (s) => ({ html: rules.createHTML(s) }), createScriptURL: (s) => ({ url: rules.createScriptURL(s) }),
        // (eval runs a TrustedScript as its text, which a fake's object is not: the text, recorded)
        createScript: (s) => { scripts.push(s); return rules.createScript(s); },
      };
    },
  };
  try {
    const m = await import('../core/trusted-types.js?policy');
    assert.deepEqual(m.trustedHtml('<b>x</b>'), { html: '<b>x</b>' });
    assert.deepEqual(m.trustedScriptUrl('/js/x.js', { href: PAGE }), { url: '/js/x.js' });
    const blob = m.scriptBlobUrl('1');
    assert.deepEqual(m.trustedScriptUrl(blob, { href: PAGE }), { url: blob });
    assert.throws(() => m.trustedScriptUrl('https://evil.example/x.js', { href: PAGE }), refused);
    assert.equal(m.scriptFunction(['a', 'b'], 'return a + b;')(2, 3), 5);
    assert.deepEqual(scripts, ['(function (a, b) {\nreturn a + b;\n})'], 'the code through the policy\'s createScript');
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

test('#7168 scriptFunction: new Function\'s function, its parameters, its body\'s last line a comment, async, in the global scope', async () => {
  assert.equal(scriptFunction(['H'], 'return H.x * 2; // the end')({ x: 21 }), 42);
  assert.equal(scriptFunction([], 'return typeof PAGE;')(), 'undefined', 'the global scope, not this module\'s');
  const f = scriptFunction(['fetch'], 'const r = await fetch(1);\nreturn { r };', { async: true });
  assert.equal(f.constructor.name, 'AsyncFunction');
  assert.deepEqual(await f(async (n) => n + 1), { r: 2 });
  assert.equal(scriptFunction(['a'], 'return this;').call(null, 1), globalThis, 'sloppy, as new Function\'s');
  assert.throws(() => scriptFunction([], 'return )'), SyntaxError);
});

// the modules that run code of their own through the policy (scriptFunction), each with what it runs: the policy takes
// any code, so a new caller is reviewed here
const SCRIPT_CALLERS = {
  'core/compiled-sim.js': 'the compiled simulator\'s JavaScript, which it writes for a design from its netlist (#384)',
  'web/js/nextpnr-ice40-browser.js': 'the bundle of the @yowasp nextpnr package, checked against package-lock.json\'s SHA-512',
  'web/js/avr-gcc-worker.js': '@silinx/avr-gcc\'s tools\' modules, its tarball checked against core/avr-gcc-pin.js',
  'web/js/mips-gcc-worker.js': '@silinx/mips-gcc\'s tools\' modules, its tarball checked against core/mips-gcc-pin.js',
  'web/js/msp430-gcc-worker.js': '@silinx/msp430-gcc\'s tools\' modules, its tarball checked against core/msp430-gcc-pin.js',
  'web/js/xc16-worker.js': '@silinx/xc16\'s tools\' modules, its tarball checked against core/xc16-pin.js',
};
// what makes code of a string, but through scriptFunction: new Function, an AsyncFunction (or any function's
// constructor), eval (core/trusted-types.js's own indirect one aside), a string to setTimeout or setInterval
const DYNAMIC = /new\s+(?:Async)?Function\s*\(|(?<!['"])\bAsyncFunction\b(?!['"])|\(\s*(?:async\s*)?(?:\(\)\s*=>|function\s*\(\))[^)]*\)\s*\)?\.constructor|(?<![\w$.])eval\s*\(|set(?:Timeout|Interval)\(\s*['"`]/g;

test('#7168 no code made of a string in web/ and core/ but through scriptFunction, and only by the modules it lists', () => {
  const files = execFileSync('git', ['ls-files', 'web', 'core'], { cwd: ROOT, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(?:js|mjs|html)$/.test(f) && !/(?:^|\/)vendor\//.test(f));
  const bad = [], callers = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(DYNAMIC)) {
      const line = src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index));
      // (a method named eval, its definition: c-interp-expr's, cpp-tb-run's; a comment)
      if (/^\s*eval\s*\([^)]*\)\s*\{/.test(line) || /^\s*(?:\/\/|\/?\*)/.test(line)) continue;
      if (f === 'core/trusted-types.js' && line.includes('return (0, eval)(p ? p.createScript(src) : src);')) continue;
      bad.push(`${f}: ${line.trim().slice(0, 100)}`);
    }
    if (f !== 'core/trusted-types.js' && /\bscriptFunction\b/.test(src)) callers.add(f);
  }
  assert.deepEqual(bad, [], 'code made of a string, not through scriptFunction');
  assert.deepEqual([...callers].sort(), Object.keys(SCRIPT_CALLERS).sort(), 'the modules that run code through the policy');
});

test('#7168 the compilers\' packages: new Function only as factoryOf\'s default (Node\'s); their pages\' workers give scriptFunction', () => {
  for (const [pkg, make, worker] of [['silinx-avr-gcc', 'createAvrGcc', 'avr-gcc'], ['silinx-msp430-gcc', 'createMsp430Gcc', 'msp430-gcc'],
    ['silinx-xc16', 'createXc16', 'xc16'], ['silinx-mips-gcc', 'createMipsGcc', 'mips-gcc']]) {
    // (every module of the package, one of a folder too: #11032)
    const found = fs.readdirSync(path.join(ROOT, 'packages', pkg, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.js')).sort().flatMap((f) => {
      const src = fs.readFileSync(path.join(ROOT, 'packages', pkg, 'src', f), 'utf8');
      return [...src.matchAll(DYNAMIC)].map((m) => `${f}: ${src.slice(src.lastIndexOf('\n', m.index) + 1, src.indexOf('\n', m.index)).trim()}`);
    });
    assert.deepEqual(found, ['tools.js: function factoryOf(text, require, scriptFunction = (params, body) => new Function(...params, body)) {'], pkg);
    const w = fs.readFileSync(path.join(ROOT, `web/js/${worker}-worker.js`), 'utf8');
    assert.match(w, new RegExp(`${make}\\(\\{ read: .*, scriptFunction \\}\\)`),`${worker}-worker.js gives its package scriptFunction`);
  }
});
