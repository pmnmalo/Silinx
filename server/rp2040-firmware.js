// Silinx - the RP2040 node's firmware on the local server (#5494, core/rp2040-firmware.js): MicroPython's .uf2 and the
// RP2040's bootrom, and the Pico 2's MicroPython .uf2 (#7038), which Silinx does not ship, downloaded by their first use from their pinned addresses, checked against
// their SHA-256 and kept in ~/.silinx/rp2040/ (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_RP2040_CACHE names the
// folder itself, the tests' shared one), as the open families' nextpnr is (server/nextpnr-ice40-fetch.js). The server's
// simulations read them here (core/system-sim-rp2040.js setRp2040Source), the page at /vendor/rp2040/<file>. A file kept
// is checked against its pin again by each process's first use (#6922): the bootrom's words beside it as downloaded
// (<file>.src), its bytes theirs; one changed, or kept without its words by an older version, downloaded again.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { RP2040_FILES, rp2040File, wordsBytes } from '../core/rp2040-firmware.js';
import { setRp2040Source } from '../core/system-sim-rp2040.js';

/** The folder the files are kept in. */
const rp2040Dir = () => process.env.SILINX_RP2040_CACHE || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'rp2040');
const pending = new Map();
const verified = new Set();   // (the files checked by this process)
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');

// a file kept, the one pinned: its SHA-256 (the bootrom's: its words', as downloaded, and its bytes made of them)
function keptWhole(f, to) {
  try {
    if (!f.words) return sha256(fs.readFileSync(to)) === f.sha256;
    const src = fs.readFileSync(`${to}.src`);
    return sha256(src) === f.sha256 && Buffer.from(wordsBytes(new TextDecoder().decode(src)) || []).equals(fs.readFileSync(to));
  } catch { return false; }
}

/** The path of the file `file` (one of RP2040_FILES, or of `files`: a test's), downloaded (`fetch`) and checked first when
 *  it is not kept yet; throws why not (no such file, the download failed, its SHA-256 not the pinned one). A download
 *  refused for a while (HTTP 429, 5xx) tried again after `wait(ms)` (#7461). */
export function rp2040Path(file, { files = RP2040_FILES, fetch = globalThis.fetch, wait = sleep } = {}) {
  const f = files === RP2040_FILES ? rp2040File(file) : files.find(x => x.file === file);
  if (!f) return Promise.reject(new Error(`no RP2040 firmware file '${file}' (${files.map(x => x.file).join(', ')})`));
  const to = path.join(rp2040Dir(), f.file);
  if (verified.has(to)) return Promise.resolve(to);
  if (fs.existsSync(to) && keptWhole(f, to)) { verified.add(to); return Promise.resolve(to); }
  if (!pending.has(file)) pending.set(file, download(f, to, fetch, wait).finally(() => pending.delete(file)));
  return pending.get(file);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
// a download refused for a while (#7461: GitHub's raw files answered HTTP 429, too many requests, to a CI job): tried
// again, TRIES in all, after its Retry-After's seconds (at most RETRY_MAX_MS) or 2 s, then 4 s
const TRIES = 3, RETRY_MAX_MS = 30_000;
const transient = status => status === 429 || status >= 500;
function retryAfter(r, n) {
  const s = Number(r.headers?.get?.('retry-after'));
  return Math.min(RETRY_MAX_MS, Number.isFinite(s) && s > 0 ? s * 1000 : 2000 * 2 ** n);
}

// the file downloaded, checked, and written whole (then renamed: a download stopped half way leaves nothing)
async function download(f, to, fetch, wait) {
  let data;
  try {
    for (let n = 0; ; n++) {
      const r = await fetch(f.url);
      if (r.ok) { data = new Uint8Array(await r.arrayBuffer()); break; }
      if (!transient(r.status) || n + 1 >= TRIES) throw new Error(`HTTP ${r.status}`);
      await wait(retryAfter(r, n));
    }
  } catch (e) { throw new Error(`${f.what} could not be downloaded from ${f.url} (${e.message}): the RP2040 node needs it once`); }
  const sha = sha256(data);
  if (sha !== f.sha256) throw new Error(`${f.what} downloaded from ${f.url} is not the one Silinx expects (its SHA-256 ${sha}, not ${f.sha256}): not used`);
  const bytes = f.words ? wordsBytes(new TextDecoder().decode(data)) : data;
  if (!bytes) throw new Error(`${f.what}: no words in ${f.url}`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.${process.pid}.tmp`;
  if (f.words) { fs.writeFileSync(tmp, data); fs.renameSync(tmp, `${to}.src`); }
  fs.writeFileSync(tmp, bytes);
  fs.renameSync(tmp, to);
  verified.add(to);
  return to;
}

/** The server's simulations read the firmware here (once, on its import). */
setRp2040Source(async file => new Uint8Array(await fs.promises.readFile(await rp2040Path(file))));
