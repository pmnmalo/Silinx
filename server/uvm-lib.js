// Silinx - Accellera's UVM library on the local server (#8665, core/uvm-lib.js): its release's tarball, which Silinx does
// not ship, downloaded by its first use from its pinned address, checked against its SHA-256 and kept in ~/.silinx/uvm/
// (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_UVM_CACHE names the folder itself, the tests' shared one), as the
// RP2040's firmware is (server/rp2040-firmware.js). The server's simulations read it here, the page at
// /vendor/uvm/<file>. A tarball kept is checked against its pin again by each process's first use.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UVM_TARBALL, uvmFiles } from '../core/uvm-lib.js';
import { fetchBytes } from './fetch-tries.js';

/** The folder the tarball is kept in. */
const uvmDir = () => process.env.SILINX_UVM_CACHE || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'uvm');
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
let pending = null, verified = null;

/** The path of the tarball (tarball: UVM_TARBALL, or a test's { file, url, sha256, what }), downloaded (`fetch`) and checked
 *  first when it is not kept yet; throws why not (the download failed, its SHA-256 not the pinned one). A download
 *  refused for a while (HTTP 429, 5xx) tried again after `wait(ms)`. */
export function uvmTarballPath({ tarball = UVM_TARBALL, fetch, wait } = {}) {
  const to = path.join(uvmDir(), tarball.file);
  if (verified === to) return Promise.resolve(to);
  try { if (sha256(fs.readFileSync(to)) === tarball.sha256) { verified = to; return Promise.resolve(to); } } catch { /* not kept */ }
  pending ??= download(tarball, to, fetch, wait).finally(() => { pending = null; });
  return pending;
}

/** The library's files ({ path: text }, core/uvm-lib.js's uvmFiles), of the tarball kept. */
export async function uvmLibraryFiles(opts) {
  return uvmFiles(new Uint8Array(await fs.promises.readFile(await uvmTarballPath(opts))));
}

// the tarball downloaded, checked, and written whole (then renamed: a download stopped half way leaves nothing)
async function download(t, to, fetch, wait) {
  let data;
  try { data = await fetchBytes(t.url, { fetch, wait }); } catch (e) { throw new Error(`${t.what} could not be downloaded from ${t.url} (${e.message}): a UVM test bench needs it once`); }
  const sha = sha256(data);
  if (sha !== t.sha256) throw new Error(`${t.what} downloaded from ${t.url} is not the one Silinx expects (its SHA-256 ${sha}, not ${t.sha256}): not used`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, to);
  verified = to;
  return to;
}
