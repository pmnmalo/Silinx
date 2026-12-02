// Settings ▸ Help & Feedback (#6938): core/feedback.js's channels and their pages, a bug report's prefilled form (the
// version, the edition, the browser and the system, nothing else), the user agents read coarsely; the issue forms the
// pages name exist, with the fields the prefill fills.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FEEDBACK_CHANNELS, feedbackChannel, feedbackUrl, bugEnvironment, browserAndOs, EDITIONS } from '../core/feedback.js';
import { REPOSITORY } from '../core/version.js';

const GH = `https://github.com/${REPOSITORY}`;
const UA = {
  chromeMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.86 Safari/537.36',
  edgeWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  safariIphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  chromeAndroid: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.81 Mobile Safari/537.36',
  operaWin: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
  chromeOs: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  headless: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.6778.33 Safari/537.36',
  chromeIos: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
};

test('#6938 the channels: bug and feature the issue forms, question and feedback Discussions, security the private advisory', () => {
  assert.deepEqual(FEEDBACK_CHANNELS.map(c => [c.id, c.title, c.url, c.public]), [
    ['bug', 'Report a Bug', `${GH}/issues/new?template=bug_report.yml`, true],
    ['feature', 'Request a Feature', `${GH}/issues/new?template=feature_request.yml`, true],
    ['question', 'Ask a Question', `${GH}/discussions/new?category=q-a`, true],
    ['feedback', 'Send Feedback', `${GH}/discussions/new?category=general`, true],
    ['security', 'Report a Security Problem', `${GH}/security/advisories/new`, false],
  ]);
  // (the security one SECURITY.md's page, never an issue)
  const sec = fs.readFileSync(new URL('../SECURITY.md', import.meta.url), 'utf8');
  assert.ok(sec.includes(feedbackChannel('security').url));
  assert.doesNotMatch(feedbackUrl('security', bugEnvironment({ version: '1', edition: 'server', userAgent: UA.chromeMac })), /issues|version=/);
  assert.throws(() => feedbackChannel('nope'), /no feedback channel 'nope' \(bug, feature, question, feedback, security\)/);
});

test('#6938 the browser and the system by name and major version, coarsely; unknown when not said', () => {
  assert.deepEqual(Object.fromEntries(Object.entries(UA).map(([k, u]) => [k, browserAndOs(u)])), {
    chromeMac: { browser: 'Chrome 131', os: 'macOS' }, edgeWin: { browser: 'Edge 131', os: 'Windows' },
    firefoxLinux: { browser: 'Firefox 133', os: 'Linux' }, safariMac: { browser: 'Safari 18', os: 'macOS' },
    safariIphone: { browser: 'Safari 18', os: 'iOS' }, chromeAndroid: { browser: 'Chrome 131', os: 'Android' },
    operaWin: { browser: 'Opera 115', os: 'Windows' }, chromeOs: { browser: 'Chrome 131', os: 'ChromeOS' },
    headless: { browser: 'Chrome 131', os: 'Linux' }, chromeIos: { browser: 'Chrome 131', os: 'iOS' },
  });
  for (const u of ['', undefined, null, 'curl/8.4.0']) assert.deepEqual(browserAndOs(u), { browser: 'unknown', os: 'unknown' });
});

test('#6938 a bug report prefilled: the version, the edition, the browser and the system, nothing else', () => {
  assert.deepEqual(EDITIONS, { server: 'local server', browser: 'browser', file: 'single file' });
  const env = bugEnvironment({ version: 'dev:abc1234 (2026-12-02)', edition: 'file', userAgent: UA.edgeWin });
  assert.deepEqual(env, { version: 'dev:abc1234 (2026-12-02)', edition: 'single file', browser: 'Edge 131', os: 'Windows' });
  const url = feedbackUrl('bug', env);
  assert.equal(url, `${GH}/issues/new?template=bug_report.yml&version=dev%3Aabc1234+%282026-12-02%29&edition=single+file&browser=Edge+131+on+Windows`);
  const q = new URL(url).searchParams;
  assert.deepEqual([...q.keys()], ['template', 'version', 'edition', 'browser']);
  // (the user agent's whole string never: no build number, no device model)
  for (const u of Object.values(UA)) {
    const all = feedbackUrl('bug', bugEnvironment({ version: '15.30.0', edition: 'browser', userAgent: u }));
    assert.doesNotMatch(decodeURIComponent(all), /Mozilla|AppleWebKit|Pixel|x86_64|\d+\.\d+\.\d+\.\d+|NT 10/, all);
  }
  // (not agreed: the form alone)
  assert.equal(feedbackUrl('bug'), `${GH}/issues/new?template=bug_report.yml`);
  assert.equal(feedbackUrl('feature', env), `${GH}/issues/new?template=feature_request.yml`);
  // (an unknown edition or version said so)
  assert.deepEqual(bugEnvironment({}), { version: 'unknown', edition: 'unknown', browser: 'unknown', os: 'unknown' });
});

test('#6938 the issue forms the pages open exist, with the fields the prefill fills, and the config\'s links', () => {
  const read = f => fs.readFileSync(new URL(`../.github/ISSUE_TEMPLATE/${f}`, import.meta.url), 'utf8');
  const bug = read('bug_report.yml'), feature = read('feature_request.yml'), config = read('config.yml');
  for (const id of ['version', 'edition', 'browser']) assert.match(bug, new RegExp(`\\n {4}id: ${id}\\n`), id);
  assert.match(bug, /^labels: \[bug\]$/m);
  assert.match(feature, /^labels: \[enhancement\]$/m);
  for (const c of ['question', 'security']) assert.ok(config.includes(`url: ${feedbackChannel(c).url}`), c);
  // (the security link said in the bug form too)
  assert.ok(bug.includes(feedbackChannel('security').url));
});
