// The test corpora's downloads (#10956, scripts/download.mjs), from a server of the test's own, no network: tried again on a 5xx, a
// 429 or a network error only; the design corpus's fetch through it; no corpus downloaded without it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { download, PAUSES } from '../scripts/download.mjs';
import { fetchDesignCorpus, sourceDir } from '../scripts/fetch-design-corpus.mjs';

const BODY = Buffer.from([0, 255, 10, 13]);
/** A server that gives `answers` in turn (a status; 'cut': the connection closed), the last one again. */
async function serve(t, answers) {
  const asked = [], lines = [];
  const server = http.createServer((req, res) => {
    const a = answers[Math.min(asked.length, answers.length - 1)];
    asked.push(req.url);
    if (a === 'cut') { req.socket.destroy(); return; }
    res.writeHead(a, { connection: 'close' });
    res.end(a === 200 ? BODY : 'no');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  return { base: `http://127.0.0.1:${server.address().port}`, asked, lines, opts: { pauses: [1, 2], log: (l) => lines.push(l) } };
}

test('#10956 a download: a 503, then a 200: its bytes, the try again said', async (t) => {
  const s = await serve(t, [503, 200]), url = `${s.base}/a`;
  assert.deepEqual(await download(url, s.opts), BODY);
  assert.deepEqual([s.asked.length, s.lines], [2, [`${url}: HTTP 503; tried again in 0.001 s`]]);
});

test('#10956 a 429 and a network error tried again too; three tries by default, the pauses growing', async (t) => {
  const s = await serve(t, [429, 'cut', 200]), url = `${s.base}/a`;
  assert.deepEqual(await download(url, s.opts), BODY);
  assert.equal(s.asked.length, 3);
  assert.equal(s.lines[0], `${url}: HTTP 429; tried again in 0.001 s`);
  assert.match(s.lines[1], /: \S.*; tried again in 0\.002 s$/);
  assert.equal(PAUSES.length, 2);
  assert.ok(PAUSES[0] < PAUSES[1]);
});

test('#10956 the site down: three tries, then the error; a 404 or a 403: one', async (t) => {
  for (const [answer, tries] of [[503, 3], [429, 3], [404, 1], [403, 1]]) {
    const s = await serve(t, [answer]), url = `${s.base}/a`;
    await assert.rejects(download(url, s.opts), { message: `the download failed: ${url}: HTTP ${answer}` });
    assert.deepEqual([s.asked.length, s.lines.length], [tries, tries - 1], String(answer));
  }
});

test('#10956 the design corpus: a file after a 503, kept whole; a 404 an error at once, its design named, nothing kept', async (t) => {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-corpus-'));
  t.after(() => fs.rmSync(cache, { recursive: true, force: true }));
  const src = { repo: 'o/r', commit: 'c0', licenceFile: 'LICENSE' }, manifest = { sources: { s: src }, designs: [{ name: 'd', source: 's', files: ['rtl/a.v'] }] };
  const run = (s) => fetchDesignCorpus({ manifest, cache, ...s.opts, get: (u, o) => fetch(u.replace('https://raw.githubusercontent.com', s.base), o) });
  const no = await serve(t, [404]);
  await assert.rejects(run(no), { message: 'd: the download failed: https://raw.githubusercontent.com/o/r/c0/rtl/a.v: HTTP 404' });
  assert.deepEqual([no.asked.length, fs.readdirSync(cache)], [1, []]);
  const s = await serve(t, [503, 200]);
  assert.deepEqual(await run(s), { fetched: 2, cached: 0 });
  assert.deepEqual(s.asked, ['/o/r/c0/rtl/a.v', '/o/r/c0/rtl/a.v', '/o/r/c0/LICENSE']);
  assert.deepEqual(fs.readFileSync(path.join(sourceDir(src, cache), 'rtl/a.v')), BODY);
  assert.deepEqual(await run(s), { fetched: 0, cached: 2 });
});

test('#10956 every corpus downloaded by it: no fetch of their own', () => {
  for (const f of ['scripts/fetch-design-corpus.mjs', 'scripts/fetch-diagram-corpus.mjs', 'scripts/fetch-yosys-tests.mjs', 'scripts/leko-leku.mjs', 'scripts/collapse-cone.mjs', 'scripts/hls-corpus-manifest.mjs', 'test/ap-int-ref.js']) {
    const text = fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(text, /import \{ download \} from '[^']*\/download\.mjs';/, f);
    assert.doesNotMatch(text, /\bfetch\(/, f);
  }
});
