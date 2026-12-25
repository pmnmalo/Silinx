// The Petri nets' download (#10651, scripts/fetch-diagram-corpus.mjs), from a server of the test's own, no network: tried
// again on a network error or a 5xx only; a net taken from the cache checked as a downloaded one; what each failure says.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fetchMcc, MCC_MANIFEST } from '../scripts/fetch-diagram-corpus.mjs';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const URL_ = 'https://mcc.lip6.fr/2026/archives/N-pnml.tar.gz';
const NET = '<pnml/>\n';

/** A net's archive, a server that gives `answers` in turn (a status; 'cut': the connection closed; the last one again),
 *  and fetchMcc on them, its cache a folder of the test's. */
async function setup(t, answers) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mcc-'));
  fs.mkdirSync(path.join(root, 'N/PT'), { recursive: true });
  fs.writeFileSync(path.join(root, 'N/PT/n.pnml'), NET);
  execFileSync('tar', ['-czf', 'a.tar.gz', 'N/PT/n.pnml'], { cwd: root });
  const archive = fs.readFileSync(path.join(root, 'a.tar.gz'));
  const net = { instance: 'N', url: URL_, sha256: sha256(archive), file: 'N/PT/n.pnml', fileSha256: sha256(NET) };
  const asked = [], lines = [];
  const server = http.createServer((req, res) => {
    const a = answers[Math.min(asked.length, answers.length - 1)];
    asked.push(req.url);
    if (a === 'cut') { req.socket.destroy(); return; }
    res.writeHead(a, { connection: 'close' });
    res.end(a === 200 ? archive : 'no');
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); fs.rmSync(root, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`, dir = path.join(root, 'cache');
  const run = (over = {}) => fetchMcc({ manifest: { nets: [{ ...net, ...over }] }, dir, pauses: [1, 1, 1], log: (l) => lines.push(l), get: (u, o) => fetch(u.replace('https://mcc.lip6.fr', base), o) });
  return { run, asked, lines, out: path.join(dir, 'N.pnml'), dir };
}

test('#10651 a download tried again after a network error and a 5xx, then the net kept; the next run takes it from the cache', async (t) => {
  const s = await setup(t, ['cut', 503, 200]);
  assert.deepEqual(await s.run(), { fetched: 1, cached: 0 });
  assert.equal(s.asked.length, 3);
  assert.equal(s.lines.length, 3);
  assert.match(s.lines[1], /N-pnml\.tar\.gz: \S.*; tried again in 0\.001 s$/);
  assert.equal(s.lines[2], `${URL_}: HTTP 503; tried again in 0.001 s`);
  assert.equal(fs.readFileSync(s.out, 'utf8'), NET);
  assert.deepEqual(await s.run(), { fetched: 0, cached: 1 });
  assert.equal(s.asked.length, 3);
});

test('#10651 the site down: four tries, then an error that says it was the download; nothing kept', async (t) => {
  for (const [answer, why] of [[502, /^the download failed: https:\/\/mcc\.lip6\.fr\/2026\/archives\/N-pnml\.tar\.gz: HTTP 502$/], ['cut', /^the download failed: https:\/\/mcc\.lip6\.fr\/\S+: \S/]]) {
    const s = await setup(t, [answer]);
    await assert.rejects(s.run(), { message: why });
    assert.equal(s.asked.length, 4);
    assert.deepEqual(fs.readdirSync(s.dir), []);
  }
});

test('#10651 no other try: a 404, an archive or a net whose SHA-256 is not the list\'s', async (t) => {
  for (const [answer, over, why] of [[404, {}, /^the download failed: .*HTTP 404$/], [200, { sha256: '0' }, /^https:\S+: SHA-256 [0-9a-f]{64}, expected 0$/], [200, { fileSha256: '1' }, /n\.pnml: SHA-256 [0-9a-f]{64}, expected 1$/]]) {
    const s = await setup(t, [answer]);
    await assert.rejects(s.run(over), { message: why });
    assert.equal(s.asked.length, 1);
    assert.deepEqual(fs.readdirSync(s.dir), []);
  }
});

test('#10651 a net of the cache that is not the list\'s is fetched again; with the site down it is an error, never used', async (t) => {
  const s = await setup(t, [200, 503]);
  fs.mkdirSync(s.dir, { recursive: true });
  fs.writeFileSync(s.out, 'another');
  assert.deepEqual(await s.run(), { fetched: 1, cached: 0 });
  assert.equal(s.lines[0], 'N: the cached net is not the one of mcc.json, fetched again');
  assert.equal(fs.readFileSync(s.out, 'utf8'), NET);
  fs.writeFileSync(s.out, 'another');
  await assert.rejects(s.run(), { message: /^the download failed: .*HTTP 503$/ });
});

test('#10651 mcc.json: every net with the SHA-256 of its archive and its own', () => {
  for (const n of JSON.parse(fs.readFileSync(MCC_MANIFEST, 'utf8')).nets) for (const k of ['sha256', 'fileSha256']) assert.match(n[k], /^[0-9a-f]{64}$/, `${n.instance} ${k}`);
});
