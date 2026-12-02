// Silinx - an Arduino sketch built on the local server and the MCP server by Arduino's avr-gcc in WebAssembly (#5934): the
// package @silinx/avr-gcc pinned (core/avr-gcc-pin.js), its tarball downloaded by the first use from npm's registry, its
// SHA-512 checked, its dist/ kept in ~/.silinx/avr-gcc/<version>/ (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_AVR_GCC_DIR
// a folder of its own, the tests' shared one) and checked again by each process (its files against its manifest's sums,
// and the manifest against the tarball kept beside them, whose SHA-512 is the pinned one, #6922), as ngspice is
// (server/ngspice.js). Its driver is the repository's (packages/silinx-avr-gcc/src). No arduino-cli.
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { untgz, checkIntegrity } from '../core/tgz.js';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { createAvrGcc } from '../packages/silinx-avr-gcc/src/index.js';

const SUMS = 'dist/SHA256SUMS';
const TGZ = 'package.tgz';   // (the tarball as downloaded, the pin's anchor for the files kept, #6922)
const verified = new Set();   // (the folders checked by this process)
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** The folder a version's files are kept in. */
export const avrGccDir = (pin = AVR_GCC) => process.env.SILINX_AVR_GCC_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'avr-gcc', `avr-gcc-${pin.version}`);
/** Is it there without a download (kept by an earlier run)? */
export const avrGccPresent = (pin = AVR_GCC) => fs.existsSync(path.join(avrGccDir(pin), SUMS));

// the files kept, each against its SHA256SUMS line, and those sums the pinned tarball's (#6922: a file changed or missing,
// the sums or the tarball changed: not whole)
async function whole(dir, pin) {
  try {
    const sums = fs.readFileSync(path.join(dir, SUMS)), lines = sums.toString('utf8').trim().split('\n');
    if (!(lines.length > 10 && lines.every((l) => { const [sum, f] = l.split(/\s+/); return sha256(fs.readFileSync(path.join(dir, 'dist', f))) === sum; }))) return false;
    const tgz = fs.readFileSync(path.join(dir, TGZ));
    await checkIntegrity(tgz, pin.integrity);
    return Buffer.from((await untgz(tgz))[SUMS] || []).equals(sums);
  } catch { return false; }
}

/**
 * The package's dist/ folder: the one kept (checked once a process), else downloaded, checked and kept. log(line) says the
 * download; offline or a wrong file, an error that says what to do.
 */
export async function avrGccFolder({ log = () => {}, fetchFn = fetch, pin = AVR_GCC } = {}) {
  const dir = avrGccDir(pin);
  if (verified.has(dir)) return path.join(dir, 'dist');
  if (fs.existsSync(path.join(dir, SUMS)) && !(await whole(dir, pin))) {
    log(`avr-gcc: the files kept in ${dir} are not those of ${pin.package} ${pin.version}: downloaded again`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(dir, SUMS))) {
    log(`avr-gcc: downloading ${pin.package} ${pin.version} (about ${pin.mb} MB, once: Arduino's compiler for the sketches) from npm's registry…`);
    let bytes;
    try {
      const response = await fetchFn(pin.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (e) {
      throw new Error(`Arduino's compiler (${pin.package}) is not in this installation and could not be downloaded from ${pin.url} (${e.message}): connect to the Internet once`);
    }
    try { await checkIntegrity(bytes, pin.integrity); } catch { throw new Error(`${pin.package} downloaded from ${pin.url}: its SHA-512 is not the one pinned: not used`); }
    const files = await untgz(bytes);
    if (!files[SUMS]) throw new Error(`${pin.package} downloaded from ${pin.url}: no ${SUMS}`);
    // (written whole, then renamed: a run stopped half way leaves nothing that looks kept)
    const tmp = `${dir}.${process.pid}.tmp`;
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const [f, b] of Object.entries(files)) {
      if (!f.startsWith('dist/')) continue;
      fs.mkdirSync(path.join(tmp, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(tmp, f), b);
    }
    fs.writeFileSync(path.join(tmp, TGZ), bytes);
    // (another process may have kept it meanwhile, the tests' shared folder on a cold cache, #6287: its folder used,
    // never deleted under a process compiling from it; a rename refused for a folder kept whole, the same)
    if (await whole(dir, pin)) fs.rmSync(tmp, { recursive: true, force: true });
    else {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      try { fs.renameSync(tmp, dir); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); if (!(await whole(dir, pin))) throw e; }
    }
    if (!(await whole(dir, pin))) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error(`${pin.package} downloaded from ${pin.url}: its files are not its SHA256SUMS'`); }
    log(`avr-gcc: ${pin.package} ${pin.version} kept in ${dir}.`);
  }
  verified.add(dir);
  return path.join(dir, 'dist');
}

let shared = null;
/** The process's toolchain (createAvrGcc's, over the folder kept), made by its first use; a failed start tried again. */
export function serverAvrGcc(o = {}) {
  shared ??= avrGccFolder(o).then((dist) => createAvrGcc({ read: (p) => fs.readFileSync(path.join(dist, p)) }));
  shared.catch(() => { shared = null; });
  return shared;
}
