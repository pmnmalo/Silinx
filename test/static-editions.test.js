// The static editions' Content-Security-Policy and versioned assets (#487): server/csp.js (one policy
// for the server's header and the pages' <meta>), the usage counter's script added to it
// (scripts/site-analytics.mjs), the assets' URLs of a built page (web/js/open-flow-browser.js LAYOUT).
// The built pages themselves, and the app under their policy: test/ui/standalone.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { contentSecurityPolicy, inlineScriptHashes, inlineStyleHashes, workerCsp, trustedTypesReportOnly, TRUSTED_TYPES_ENFORCED, scriptHash, withMetaCsp, metaCsp, addSources, relaySources, siteSource, TRACKER_SOURCES, WORKERS_SOURCES } from '../server/csp.js';
import { relayList } from '../core/collab-link.js';
import { addAnalytics } from '../scripts/site-analytics.mjs';
import './ui/core-hooks.js';   // (/core/… of the browser's modules)

const directives = (csp) => Object.fromEntries(csp.split('; ').map((d) => d.split(' ')).map(([k, ...v]) => [k, v]));

test('#487 scriptHash / inlineScriptHashes: SHA-256 in base64 of each inline script\'s text, as the browser hashes it', () => {
  // the empty text's digest, a published constant
  assert.equal(scriptHash(''), "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='");
  const page = '<script>a()</script><script src="x.js"></script><script type="module">\nb();\n</script><script type="text/plain" id="n">t</script>';
  const ref = (t) => `'sha256-${crypto.createHash('sha256').update(t, 'utf8').digest('base64')}'`;
  assert.deepEqual(inlineScriptHashes(page), [ref('a()'), ref('\nb();\n'), ref('t')]);
  assert.deepEqual(inlineScriptHashes('<p>no script</p>'), []);
});

test('#6926 inlineStyleHashes: each inline style sheet\'s text hashed as the browser does, once each; the policy takes them, and enforces Trusted Types', () => {
  const ref = (t) => `'sha256-${crypto.createHash('sha256').update(t, 'utf8').digest('base64')}'`;
  const page = '<style>a{}</style><link rel="stylesheet" href="x.css"><style media="print">\nb{}\n</style><style>a{}</style><p style="c:d">';
  assert.deepEqual(inlineStyleHashes(page), [ref('a{}'), ref('\nb{}\n')]);
  assert.deepEqual(inlineStyleHashes('<p>no style</p>'), []);
  const d = directives(contentSecurityPolicy({ styles: inlineStyleHashes(page), meta: true }));
  assert.deepEqual([d['style-src'], d['style-src-attr']], [["'self'", ref('a{}'), ref('\nb{}\n')], ["'unsafe-inline'"]]);
  // (#7168: Trusted Types enforced, the policy silinx alone, in the header and a <meta> alike)
  assert.deepEqual([d['require-trusted-types-for'], d['trusted-types']], [["'script'"], ['silinx']]);
  // (the kill switch, SECURITY.md: enforced, so no report-only policy)
  assert.deepEqual([TRUSTED_TYPES_ENFORCED, trustedTypesReportOnly()], [true, null]);
});

test('#487 contentSecurityPolicy: the server\'s header and a page\'s <meta> (no frame-ancestors), extra origins', () => {
  const header = directives(contentSecurityPolicy({ hashes: ["'sha256-x'"] }));
  // (a shared project's meeting point, #3227: the WebTorrent trackers' origins, with no path)
  assert.deepEqual(TRACKER_SOURCES, ['wss://open.ftorrent.com', 'wss://tracker.webtorrent.dev', 'wss://tracker.openwebtorrent.com', 'wss://tracker.files.fm:7073']);
  assert.deepEqual(header, {
    'default-src': ["'self'"],
    // (#4741: no 'unsafe-eval': the page evaluates no code, the compiled simulator runs in its worker)
    'script-src': ["'self'", "'wasm-unsafe-eval'", "'sha256-x'"],
    'worker-src': ["'self'", 'blob:'],
    'connect-src': ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com', 'https://registry.npmjs.org', 'https://gitlab.com', ...TRACKER_SOURCES],
    'img-src': ["'self'", 'data:', 'blob:'],
    // (#6926: inline style sheets by their hashes alone, style="…" attributes allowed)
    'style-src': ["'self'"],
    'style-src-attr': ["'unsafe-inline'"],
    'font-src': ["'self'", 'data:'],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'frame-ancestors': ["'none'"],
    'form-action': ["'self'"],
    // (#7168: Trusted Types enforced)
    'require-trusted-types-for': ["'script'"],
    'trusted-types': ['silinx'],
  });
  const meta = directives(contentSecurityPolicy({ hashes: ["'sha256-y'"], scripts: ['https://a.test'], connect: ['https://a.test'], meta: true }));
  assert.equal(meta['frame-ancestors'], undefined);
  assert.deepEqual(meta['script-src'], ["'self'", "'wasm-unsafe-eval'", 'https://a.test', "'sha256-y'"]);
  // (the static editions' workers start from Blobs, under the page's policy: 'unsafe-eval' kept there, #4741)
  assert.deepEqual(directives(contentSecurityPolicy({ hashes: ["'sha256-y'"], meta: true, evalInWorkers: true }))['script-src'], ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'", "'sha256-y'"]);
  assert.deepEqual(meta['connect-src'], ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com', 'https://registry.npmjs.org', 'https://gitlab.com', ...TRACKER_SOURCES, 'https://a.test']);
  assert.deepEqual([meta['require-trusted-types-for'], meta['trusted-types']], [["'script'"], ['silinx']], 'a <meta> enforces Trusted Types too');
  // (#7168: the local server's scripts' policy, which governs the Workers started from them: the page's, with
  // 'unsafe-eval' for the code they run through scriptFunction, and Trusted Types)
  const worker = directives(workerCsp());
  assert.deepEqual(worker['script-src'], ["'self'", "'unsafe-eval'", "'wasm-unsafe-eval'"]);
  assert.deepEqual([worker['require-trusted-types-for'], worker['trusted-types']], [["'script'"], ['silinx']]);
  assert.deepEqual(worker['connect-src'], header['connect-src']);
});

test('#487 withMetaCsp / metaCsp / addSources: the <meta> first in <head>, replaced in place, quotes escaped', () => {
  const page = '<!doctype html><html><head>\n<meta charset="utf-8">\n<title>t</title><script>x()</script></head><body></body></html>';
  const csp = contentSecurityPolicy({ hashes: inlineScriptHashes(page), meta: true });
  const out = withMetaCsp(page, csp);
  assert.ok(out.indexOf('http-equiv="Content-Security-Policy"') > out.indexOf('<meta charset="utf-8">'));
  assert.ok(out.indexOf('http-equiv="Content-Security-Policy"') < out.indexOf('<script>'));
  assert.equal(metaCsp(out), csp);
  assert.doesNotMatch(out.match(/<meta http-equiv[^>]*>/)[0], /content="[^"]*'[^"]*"[^"]*"/, 'one attribute value');
  // replaced, not added twice
  const again = withMetaCsp(out, 'default-src \'none\'; x "q"');
  assert.equal(again.split('http-equiv="Content-Security-Policy"').length, 2);
  assert.equal(metaCsp(again), 'default-src \'none\'; x "q"');
  assert.match(again, /content="default-src 'none'; x &quot;q&quot;"/);
  assert.equal(metaCsp(page), null);
  assert.throws(() => withMetaCsp('<html><head></head></html>', csp), /no <meta charset="utf-8">/);
  assert.equal(addSources("script-src 'self'; img-src 'self'", 'img-src', ['https://b.test', "'self'"]), "script-src 'self'; img-src 'self' https://b.test");
});

test('#487 the usage counter added to a page with a policy: its loader\'s hash, its script\'s and its counts\' origins', () => {
  const page = withMetaCsp('<!doctype html><html><head><meta charset="utf-8"></head><body><script>app()</script></body></html>', contentSecurityPolicy({ hashes: [scriptHash('app()')], meta: true }));
  const out = addAnalytics(page, 'silinx');
  const d = directives(metaCsp(out));
  // every inline script of the page is allowed by its hash: the application's and the loader; the counter's script by
  // its one versioned URL (#1439), not its host
  assert.deepEqual(d['script-src'], ["'self'", "'wasm-unsafe-eval'", ...inlineScriptHashes(out), 'https://gc.zgo.at/count.v5.js']);
  assert.deepEqual(d['connect-src'], ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com', 'https://registry.npmjs.org', 'https://gitlab.com', ...TRACKER_SOURCES, 'https://silinx.goatcounter.com']);
  assert.deepEqual(d['img-src'], ["'self'", 'data:', 'blob:', 'https://silinx.goatcounter.com']);
  assert.equal(addAnalytics(out, 'silinx'), out, 'once');
  // a page without a policy: none added
  assert.equal(metaCsp(addAnalytics('<html><body></body></html>', 'silinx')), null);
});

test('#487 the assets\' URLs of a built page: its version\'s folder next to the page served, on the site it names opened from a file; Yosys shared', async () => {
  const layout = { dir: '15.12.0/', yosys: '../vendor/yowasp-yosys/0.70.1258/gen/bundle.js', site: 'https://pmnmalo.github.io/Silinx/' };
  globalThis.SILINX_ASSET_LAYOUT = layout;
  delete globalThis.SILINX_ASSETS;
  try {
    const { assetsBase, yosysBundleUrl, assetsRoot } = await import('../web/js/open-flow-browser.js?layout=1');
    assert.equal(assetsBase({ protocol: 'file:', href: 'file:///tmp/Downloads/Silinx.html' }), 'https://pmnmalo.github.io/Silinx/assets/15.12.0/');
    assert.equal(assetsBase({ protocol: 'https:', href: 'https://pmnmalo.github.io/Silinx/' }), 'https://pmnmalo.github.io/Silinx/assets/15.12.0/');
    assert.equal(assetsBase({ protocol: 'https:', href: 'https://pmnmalo.github.io/Silinx/dev/index.html' }), 'https://pmnmalo.github.io/Silinx/dev/assets/15.12.0/');
    assert.equal(yosysBundleUrl('https://pmnmalo.github.io/Silinx/assets/15.12.0/'), 'https://pmnmalo.github.io/Silinx/assets/vendor/yowasp-yosys/0.70.1258/gen/bundle.js');
    // the folder of every version's assets (the cache's other versions pruned under it, #967): each edition's own
    assert.equal(assetsRoot('https://pmnmalo.github.io/Silinx/assets/15.12.0/'), 'https://pmnmalo.github.io/Silinx/assets/');
    assert.equal(assetsRoot('https://pmnmalo.github.io/Silinx/dev/assets/15.12.0/'), 'https://pmnmalo.github.io/Silinx/dev/assets/');
    // a test's SILINX_ASSETS replaces them
    globalThis.SILINX_ASSETS = 'http://127.0.0.1:9/assets/x/';
    assert.equal(assetsBase({ protocol: 'file:', href: 'file:///x.html' }), 'http://127.0.0.1:9/assets/x/');
  } finally { delete globalThis.SILINX_ASSET_LAYOUT; delete globalThis.SILINX_ASSETS; }
  // unbuilt (the module as it is in web/js): the unversioned folder, as the tests' servers have it
  const { assetsBase, yosysBundleUrl, assetsRoot } = await import('../web/js/open-flow-browser.js?layout=0');
  assert.equal(assetsBase({ protocol: 'http:', href: 'http://127.0.0.1:8/' }), 'http://127.0.0.1:8/assets/');
  assert.equal(assetsRoot('http://127.0.0.1:8/assets/'), 'http://127.0.0.1:8/assets/');
  assert.equal(yosysBundleUrl('http://127.0.0.1:8/assets/'), 'http://127.0.0.1:8/assets/vendor/yowasp-yosys/gen/bundle.js');
});

test('#3227 the relays a page may use: each its origin and its WebSockets\' in connect-src, as the build lists them (SILINX_SITE_RELAYS); none by default', () => {
  assert.deepEqual(relaySources([]), []);
  assert.deepEqual(relaySources(relayList('https://relay.example.org/x http://127.0.0.1:8642')), ['https://relay.example.org', 'wss://relay.example.org', 'http://127.0.0.1:8642', 'ws://127.0.0.1:8642']);
  const page = directives(contentSecurityPolicy({ connect: ['https://site.example', ...relaySources(relayList('https://relay.example.org'))], meta: true }));
  assert.deepEqual(page['connect-src'], ["'self'", 'https://api.github.com', 'https://raw.githubusercontent.com', 'https://registry.npmjs.org', 'https://gitlab.com', ...TRACKER_SOURCES, 'https://site.example', 'https://relay.example.org', 'wss://relay.example.org']);
  // (never a scheme alone: no other WebSocket server reached)
  for (const csp of [contentSecurityPolicy({}), contentSecurityPolicy({ connect: relaySources(relayList('https://relay.example.org')) })]) assert.ok(!directives(csp)['connect-src'].some((c) => /^wss?:$/.test(c)));
});

test('#4543 the site\'s policy lets its pages reach Cloudflare Workers\' relays (https and wss of *.workers.dev), no other host by a scheme alone; the server\'s does not', async () => {
  assert.deepEqual(WORKERS_SOURCES, ['https://*.workers.dev', 'wss://*.workers.dev']);
  const build = (await import('node:fs')).readFileSync(new URL('../scripts/build-standalone.mjs', import.meta.url), 'utf8');
  assert.match(build, /connect: \[site, \.\.\.\(relay \? \[relay\] : \[\]\), \.\.\.relaySources\(SITE_RELAYS\), \.\.\.WORKERS_SOURCES\]/);
  const page = directives(contentSecurityPolicy({ connect: [...WORKERS_SOURCES], meta: true }));
  assert.ok(WORKERS_SOURCES.every(w => page['connect-src'].includes(w)));
  assert.ok(!page['connect-src'].some((c) => /^wss?:$|^https?:$|^\*$/.test(c)));
  assert.ok(!directives(contentSecurityPolicy({}))['connect-src'].some((c) => c.includes('workers.dev')));
});

test('the single file\'s policy: the assets\' site by its folder, never the origin every GitHub Pages site of the account shares', () => {
  const PUB = 'https://pmnmalo.github.io/Silinx/';
  assert.equal(siteSource(PUB, PUB), PUB);
  assert.equal(siteSource(`${PUB}dev/`, PUB), PUB, 'the development site: under the released one\'s folder');
  assert.equal(siteSource('https://site.example/', PUB), 'https://site.example/');
  assert.equal(siteSource('http://127.0.0.1:8/assets-site/?x=1#y', PUB), 'http://127.0.0.1:8/assets-site/');
  const d = directives(contentSecurityPolicy({ scripts: [siteSource(PUB, PUB)], connect: [siteSource(PUB, PUB)], meta: true }));
  assert.ok(d['script-src'].some((s) => s === PUB) && d['connect-src'].some((s) => s === PUB));
  assert.equal([...d['script-src'], ...d['connect-src']].some((s) => s === 'https://pmnmalo.github.io'), false, 'no origin source');
  // (the single file built with it: test/ui/standalone.test.js #487)
});
