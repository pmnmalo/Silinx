// The Petri nets of the diagram corpus (#205): Model Checking Contest models (test/diagram-corpus/mcc.json),
// fetched for testing only, never committed. Each archive is checked against its SHA-256, then only the
// net used is kept, checked against its own (fileSha256) whenever it is taken from there: <main checkout>/.cache/diagram-corpus/mcc/<instance>.pnml (shared by the worktrees,
// like the design corpus).
//   node scripts/fetch-diagram-corpus.mjs [--force]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mainCheckout } from './fetch-design-corpus.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MCC_MANIFEST = path.join(ROOT, 'test', 'diagram-corpus', 'mcc.json');
const MCC_CACHE = path.join(mainCheckout(ROOT), '.cache', 'diagram-corpus', 'mcc');
export const netFile = net => path.join(MCC_CACHE, `${net.instance}.pnml`);

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
// (the pauses between the tries of a download, in ms: four tries)
const PAUSES = [5000, 15000, 45000];

/** A URL's bytes, tried again after each pause on a network error (no answer in a minute too) or a 5xx answer only:
 *  another answer, as a 404, is final. */
async function download(url, { get, pauses, log }) {
  for (let k = 0; ; k++) {
    let why;
    try {
      const res = await get(url, { signal: AbortSignal.timeout(60000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      why = `HTTP ${res.status}`;
      if (res.status < 500) k = pauses.length;
    } catch (e) { why = e.cause?.code || e.cause?.message || e.message; }
    if (k >= pauses.length) throw new Error(`the download failed: ${url}: ${why}`);
    log(`${url}: ${why}; tried again in ${pauses[k] / 1000} s`);
    await new Promise((r) => setTimeout(r, pauses[k]));
  }
}

/** Fetch the nets not in the cache yet (`dir`), or not as mcc.json's fileSha256 says. Returns { fetched, cached }.
 *  (`get`, `pauses`: a test's own server and pauses) */
export async function fetchMcc({ force = false, log = console.log, manifest = JSON.parse(fs.readFileSync(MCC_MANIFEST, 'utf8')), dir = MCC_CACHE, get = fetch, pauses = PAUSES } = {}) {
  let fetched = 0, cached = 0;
  fs.mkdirSync(dir, { recursive: true });
  for (const net of manifest.nets) {
    const out = path.join(dir, `${net.instance}.pnml`);
    if (!force && fs.existsSync(out)) {
      if (sha256(fs.readFileSync(out)) === net.fileSha256) { cached++; continue; }
      log(`${net.instance}: the cached net is not the one of mcc.json, fetched again`);
    }
    if (!/^https:\/\/mcc\.lip6\.fr\//.test(net.url) || net.file.split('/').includes('..')) throw new Error(`${net.instance}: not an MCC archive or path`);
    log(`fetch ${net.url}`);
    const buf = await download(net.url, { get, pauses, log });
    const sha = sha256(buf);
    if (sha !== net.sha256) throw new Error(`${net.url}: SHA-256 ${sha}, expected ${net.sha256}`);
    // the one net, out of the archive (a folder of its own, removed after)
    const tmp = fs.mkdtempSync(path.join(dir, '.x-'));
    try {
      fs.writeFileSync(path.join(tmp, 'a.tar.gz'), buf);
      execFileSync('tar', ['-xzf', 'a.tar.gz', net.file], { cwd: tmp, stdio: 'ignore' });
      const got = sha256(fs.readFileSync(path.join(tmp, net.file)));
      if (got !== net.fileSha256) throw new Error(`${net.url}: ${net.file}: SHA-256 ${got}, expected ${net.fileSha256}`);
      fs.renameSync(path.join(tmp, net.file), `${out}.part`);
      fs.renameSync(`${out}.part`, out);
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
    fetched++;
  }
  return { fetched, cached };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const r = await fetchMcc({ force: process.argv.includes('--force') });
    console.log(`${r.fetched} fetched, ${r.cached} already there (${MCC_CACHE})`);
  } catch (e) { console.error(`ERROR: ${e.message}`); process.exit(1); }
}
