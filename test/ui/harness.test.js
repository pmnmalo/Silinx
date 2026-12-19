// UI: the harness itself. One UI test runs alone (node --test --test-name-pattern), here a test that
// is not the first of its file, in a node of its own (#64).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { ROOT, BROWSER, findChrome, missingDependencies, dependenciesMessage, setupUi, uiTest, loadFailure, reportOnlyMessage, engineWarning } from './harness.js';

const skip = BROWSER === 'chrome' && !findChrome() ? 'Google Chrome / Chromium not found (set CHROME_PATH): UI tests skipped' : undefined;

test('one UI test alone with --test-name-pattern (the second of hints.test.js)', { timeout: 180000, skip }, () => {
  const missing = missingDependencies();
  assert.deepEqual(missing, [], dependenciesMessage(missing));
  const name = 'Verilog: unused bits of an input bus';
  // (NODE_TEST_CONTEXT: this test's runner, not one of the child's own)
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', `--test-name-pattern=^${name}`, path.join(ROOT, 'test/ui/hints.test.js')], { cwd: ROOT, env, encoding: 'utf8', timeout: 170000 });
  const out = `${r.stdout}\n${r.stderr}`;
  assert.equal(r.status, 0, out);
  assert.match(out, new RegExp(`^ok 1 - ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'm'), out);
  assert.match(out, /^# tests 1$/m, out);
  assert.match(out, /^# pass 1$/m, out);
  assert.match(out, /^# fail 0$/m, out);
  assert.doesNotMatch(out, /reading 'fold'|page errors/, out);
});

// (#7240, #7241) a report-only policy's own console lines, as CI's WebKit and Firefox logs said them (the local server's
// Trusted Types, #6926): not page errors; an enforced policy's violation, and any other console error, still one
test('reportOnlyMessage: WebKit\'s and Firefox\'s lines of a report-only policy, never an enforced one\'s', () => {
  for (const text of [
    '[Report Only] This requires a TrustedHTML value else it violates the following Content Security Policy directive: "require-trusted-types-for \'script\'"',
    'The Content Security Policy \'require-trusted-types-for \'script\'; trusted-types silinx\' was delivered in report-only mode, but does not specify a \'report-to\'; the policy will have no effect. Please either add a \'report-to\' directive, or deliver the policy via the \'Content-Security-Policy\' header.',
    '[JavaScript Error: "Content-Security-Policy: (Report-Only policy) The page’s settings would block assigning to an injection sink because it violates the following directive: “require-trusted-types-for ’script’“" {file: "http://127.0.0.1:37749/js/app.js" line: 780}]',
    '[JavaScript Error: "Content-Security-Policy: Prevented too many CSP reports from being sent within a short period of time." {file: "http://127.0.0.1:55189/js/icons.js" line: 113}]',
  ]) assert.equal(reportOnlyMessage(text), true, text);
  for (const text of [
    'Refused to apply a stylesheet because its hash, its nonce, or \'unsafe-inline\' does not appear in the style-src directive of the Content Security Policy.',
    'Content-Security-Policy violation: style-src-elem blocked inline',
    '[JavaScript Error: "Content-Security-Policy: The page’s settings blocked an inline script (script-src-elem) from being executed because it violates the following directive: “script-src \'self\'”"]',
    'This requires a TrustedHTML value else it violates the following Content Security Policy directive: "require-trusted-types-for \'script\'"',
    'TypeError: x is undefined',
  ]) assert.equal(reportOnlyMessage(text), false, text);
});

// (#9009) Firefox's warning of a reordered microtask (Mozilla's bug 2093538), as Firefox logs it while Import Project's check
// inflates a zip's silinx.json: the engine's, not a page warning; any other warning, or the same words in the page's own, one
test('engineWarning: Firefox\'s reordered microtasks, never another warning', () => {
  for (const text of [
    '[JavaScript Warning: "The execution of microtasks on this page was reordered to avoid unsafe execution." {file: "http://127.0.0.1:64897/" line: 0}]',
    '[JavaScript Warning: "The execution of microtasks on this page was reordered to avoid unsafe execution."]',
  ]) assert.equal(engineWarning(text), true, text);
  for (const text of [
    'The execution of microtasks on this page was reordered to avoid unsafe execution.',
    '[JavaScript Warning: "The execution of microtasks on this page was reordered to avoid unsafe execution. And more."]',
    '[JavaScript Warning: "unreachable code after return statement" {file: "http://127.0.0.1:41365/js/app.js" line: 3}]',
    'WARNING: Import Project: the zip has no silinx.json',
  ]) assert.equal(engineWarning(text), false, text);
});

// (#4428) WebKit's failed loads from the local server (as CI's log said them): run once more, as a crashed page; any other
// page error, another server's, or the same in another browser fails the test as before
test('loadFailure: WebKit\'s refused fetch and module import, Firefox\'s failed dynamic import, from the local server only', () => {
  const load = ['uncaught: Fetch API cannot load http://127.0.0.1:35875/api/workspace due to access control checks.',
    'uncaught: Unhandled Promise Rejection: TypeError: Importing a module script failed.'];
  assert.equal(loadFailure(load, 'webkit'), true);
  assert.equal(loadFailure([load[0]], 'webkit'), true);
  assert.equal(loadFailure(['uncaught: TypeError: Importing a module script failed.'], 'webkit'), true);
  // (as the WebKit job's log of #4464 said it: the address 'http: /…', alone)
  assert.equal(loadFailure(['uncaught: Fetch API cannot load http: /127.0.0.1:41455/api/workspace due to access control checks.'], 'webkit'), true);
  assert.equal(loadFailure(load, 'firefox'), false);
  // (#4471) Firefox's failed dynamic import, as CI's log said it; not WebKit's message, nor another host's, in Firefox
  const ff = 'uncaught: TypeError: error loading dynamically imported module: http://127.0.0.1:40213/js/link-hash.js';
  assert.equal(loadFailure([ff], 'firefox'), true);
  assert.equal(loadFailure([ff.replace('http://', 'http: /')], 'firefox'), true);
  assert.equal(loadFailure([ff], 'webkit'), false);
  assert.equal(loadFailure([ff], 'chrome'), false);
  assert.equal(loadFailure([ff.replace('127.0.0.1:40213', 'example.org')], 'firefox'), false);
  assert.equal(loadFailure([ff, 'uncaught: TypeError: x is undefined'], 'firefox'), false);
  assert.equal(loadFailure(load, 'chrome'), false);
  assert.equal(loadFailure([], 'webkit'), false);
  assert.equal(loadFailure([...load, 'uncaught: TypeError: undefined is not an object (evaluating \'a.b\')'], 'webkit'), false);
  assert.equal(loadFailure(['uncaught: Fetch API cannot load https://example.org/x due to access control checks.'], 'webkit'), false);
  assert.equal(loadFailure(['console.error: Importing a module script failed.'], 'webkit'), false);
  // (#8565) WebKit's console line for a module script's refused load and the import's uncaught error with no name (CI's
  // WebKit job of 2026-12-15, a reload of app's test); the line from another host, or in another browser, not
  const refused = ['console.error: Cannot load http://127.0.0.1:41177/vendor/yowasp-yosys/gen/bundle.js due to access control checks.',
    'console.error: Cannot load http://127.0.0.1:41177/packages/silinx-fpga/src/index.js due to access control checks.', 'uncaught: : Importing a module script failed.'];
  assert.equal(loadFailure(refused, 'webkit'), true);
  assert.equal(loadFailure([refused[0].replace('http://', 'http: /')], 'webkit'), true);
  assert.equal(loadFailure([refused[0].replace('127.0.0.1:41177', 'example.org')], 'webkit'), false);
  assert.equal(loadFailure([...refused, 'console.error: Cannot load the project'], 'webkit'), false);
  assert.equal(loadFailure(refused, 'firefox'), false);
  assert.equal(loadFailure(refused, 'chrome'), false);
  // (#7173) the same failed import caught by the app and logged by console.error (CI's WebKit job of 2026-12-03); Firefox's
  // too; alone only, never in Chrome, never another console.error
  const logged = 'console.error: TypeError: Importing a module script failed.';
  assert.equal(loadFailure([logged], 'webkit'), true);
  assert.equal(loadFailure([logged, load[0]], 'webkit'), true);
  assert.equal(loadFailure([logged, 'console.error: TypeError: undefined is not an object'], 'webkit'), false);
  assert.equal(loadFailure([logged], 'chrome'), false);
  assert.equal(loadFailure([logged], 'firefox'), false);
  assert.equal(loadFailure(['console.error: Fetch API cannot load http://127.0.0.1:35875/api/workspace due to access control checks.'], 'webkit'), false);
  const ffLogged = 'console.error: TypeError: error loading dynamically imported module: http://127.0.0.1:40213/js/link-hash.js';
  assert.equal(loadFailure([ffLogged], 'firefox'), true);
  assert.equal(loadFailure([ffLogged], 'webkit'), false);
  assert.equal(loadFailure([ffLogged.replace('127.0.0.1:40213', 'example.org')], 'firefox'), false);
});

// (#2497) a page whose load event does not come: the error names the requests it still waits for, with no rejection left
// behind; a page that loads, as before
let env, server;
before(async () => {
  if (BROWSER !== 'chrome') return;
  env = await setupUi();
  // a page whose image never comes, and one with none
  server = http.createServer((req, res) => {
    if (req.url === '/stalled.png') return;   // (never answered)
    res.writeHead(200, { 'content-type': 'text/html' }).end(req.url === '/stalls' ? '<p>x</p><img src="/stalled.png">' : '<p>ok</p>');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
});
after(async () => { server?.closeAllConnections(); server?.close(); await env?.teardown?.(); });

uiTest('#2497 a load that does not come names the requests still pending; a page that loads, as before', () => env || { skip: 'the CDP backend\'s (Chrome)' }, async (page) => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const unhandled = [];
  const onUnhandled = (e) => unhandled.push(String(e?.message || e));
  process.on('unhandledRejection', onUnhandled);
  try {
    await assert.rejects(page.navigated(() => page.send('Page.navigate', { url: `${base}/stalls` }), 3000),
      (e) => /^timed out waiting for Page\.loadEventFired after 3 s; requests still pending: http:\/\/127\.0\.0\.1:\d+\/stalled\.png \(Image, \d+\.\d s\)$/.test(e.message) || assert.fail(e.message));
    await page.goto(`${base}/loads`);
    assert.equal(await page.eval(() => document.body.textContent), 'ok');
    // a navigation that fails at once: its own error, and no wait left to reject later
    await assert.rejects(page.navigated(() => Promise.reject(new Error('no navigation')), 1000), /no navigation/);
    await new Promise((r) => setTimeout(r, 1500));
    assert.deepEqual(unhandled, []);
  } finally { process.off('unhandledRejection', onUnhandled); }
});

// (#7859, #7867) a click on an element whose middle another one covers: where it is on top, as one clicks what one sees
// (a board over another on the bench took the Cable tool's click meant for the one under it); covered all over: its middle
uiTest('#7859 a click on an element partly covered by another lands where it is on top; one covered all over, its middle', () => env || { skip: 'the CDP backend\'s (Chrome)' }, async (page) => {
  await page.goto(`http://127.0.0.1:${server.address().port}/loads`);
  await page.eval(() => {
    const box = (id, l, w, z) => Object.assign(document.body.appendChild(document.createElement('div')), { id }).setAttribute('style', `position:absolute;left:${l}px;top:100px;width:${w}px;height:100px;z-index:${z}`);
    box('under', 100, 200, 1); box('over', 160, 300, 2); box('hidden', 200, 50, 0);
    window.hits = [];
    document.addEventListener('click', (e) => window.hits.push(e.target.id));
  });
  // (the under one's middle, x = 200, the over one's; its left part, 100 to 160, its own)
  const a = await page.click('#under');
  assert.ok(a.x < 160, `x ${a.x}`);
  await page.click('#over');
  await page.click('#hidden');   // (all under #over: its middle, the over one's)
  assert.deepEqual(await page.eval(() => window.hits), ['under', 'over', 'over']);
});
