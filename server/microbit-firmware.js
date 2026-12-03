// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The micro:bit node's firmware on the local server (#6646's phase 4, core/microbit-firmware.js): MicroPython's .hex for
// the micro:bit v2, which Silinx does not ship, downloaded by its first use from its pinned address, checked against its
// SHA-256 and kept in ~/.silinx/microbit/ (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_MICROBIT_CACHE names the
// folder itself, the tests' shared one), as the Pico's is (server/rp2040-firmware.js). A node's Build reads it here, the
// page at /vendor/microbit/<file>. A file kept is checked against its pin again by each process's first use.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MICROBIT_FIRMWARE } from '../core/microbit-firmware.js';

const microbitDir = () => process.env.SILINX_MICROBIT_CACHE || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'microbit');
const sha256 = b => crypto.createHash('sha256').update(b).digest('hex');
let pending = null, verified = null;

/** The path of the firmware's file `file` (its name, MICROBIT_FIRMWARE's), downloaded (`fetch`) and checked first when it
 *  is not kept yet; throws why not (no such file, the download failed, its SHA-256 not the pinned one). `f`: another
 *  firmware's description (a test's). */
export function microbitFirmwarePath(file = MICROBIT_FIRMWARE.file, { f = MICROBIT_FIRMWARE, fetch = globalThis.fetch } = {}) {
  if (file !== f.file) return Promise.reject(new Error(`no micro:bit firmware file '${file}' (${f.file})`));
  const to = path.join(microbitDir(), f.file);
  if (verified === to) return Promise.resolve(to);
  try { if (sha256(fs.readFileSync(to)) === f.sha256) { verified = to; return Promise.resolve(to); } } catch { /* not kept yet */ }
  pending ??= download(f, to, fetch).finally(() => { pending = null; });
  return pending;
}

/** The firmware's text (its Intel HEX), downloaded first when it is not kept yet. */
export const microbitFirmwareText = async () => fs.promises.readFile(await microbitFirmwarePath(), 'utf8');

// the file downloaded, checked, and written whole (then renamed: a download stopped half way leaves nothing)
async function download(f, to, fetch) {
  let data;
  try {
    const r = await fetch(f.url);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    data = new Uint8Array(await r.arrayBuffer());
  } catch (e) { throw new Error(`${f.what} could not be downloaded from ${f.url} (${e.message}): a micro:bit's .hex needs it once`); }
  const sha = sha256(data);
  if (sha !== f.sha256) throw new Error(`${f.what} downloaded from ${f.url} is not the one Silinx expects (its SHA-256 ${sha}, not ${f.sha256}): not used`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  const tmp = `${to}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, to);
  verified = to;
  return to;
}
