// Silinx - a compiler package pinned on npm, never shipped (@silinx/avr-gcc, #5934; @silinx/msp430-gcc, #6648): its tarball
// downloaded by the first use from npm's registry, its SHA-512 checked, its dist/ kept in a folder of its own and checked
// again by each process (its files against its manifest's sums, and the manifest against the tarball kept beside them,
// whose SHA-512 is the pinned one, #6922), as ngspice is (server/ngspice.js). Moved from server/avr-gcc.js, its messages
// the same, the tool's names given. A package with no manifest (@silinx/clang-arm's gen/, #7817): its folder's sums made
// from the tarball checked, and checked against it as a manifest is.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { untgz, checkIntegrity } from '../core/tgz.js';

const SUMS = 'SHA256SUMS';
const TGZ = 'package.tgz';   // (the tarball as downloaded, the pin's anchor for the files kept, #6922)
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** Is a version kept in `dir` (no download needed)? `folder`: the package's folder kept. */
export const pinnedPresent = (dir, folder = 'dist') => fs.existsSync(path.join(dir, folder, SUMS));

// the sums of the files of the tarball's `folder` (its manifest's, or made of its files: `made`)
const sumsOf = (files, folder, made) => {
  if (!made) return files[`${folder}/${SUMS}`];
  const lines = Object.keys(files).filter((f) => f.startsWith(`${folder}/`)).sort().map((f) => `${sha256(files[f])}  ${f.slice(folder.length + 1)}`);
  return lines.length ? new TextEncoder().encode(`${lines.join('\n')}\n`) : undefined;
};

// the files kept, each against its SHA256SUMS line, and those sums the pinned tarball's (#6922: a file changed or missing,
// the sums or the tarball changed: not whole)
async function whole(dir, pin, folder, made) {
  try {
    const sums = fs.readFileSync(path.join(dir, folder, SUMS)), lines = sums.toString('utf8').trim().split('\n');
    if (!(lines.length > (made ? 0 : 10) && lines.every((l) => { const [sum, f] = l.split(/\s+/); return sha256(fs.readFileSync(path.join(dir, folder, f))) === sum; }))) return false;
    const tgz = fs.readFileSync(path.join(dir, TGZ));
    await checkIntegrity(tgz, pin.integrity);
    return Buffer.from(sumsOf(await untgz(tgz), folder, made) || []).equals(sums);
  } catch { return false; }
}

/**
 * A package's dist/ folder (in `dir`): the one kept (checked once a process), else downloaded, checked and kept. log(line) says the
 * download (`tool`: its messages' prefix, `what`: what it is for, `name`: what it is; `verified`: the folders this
 * process has checked, its caller's set); offline or a wrong file, an error that says what to do. `folder`: the package's
 * folder kept, its SHA256SUMS its manifest; `made`: none in the package, its sums made of the tarball checked (#7817).
 */
export async function pinnedFolder({ dir, pin, tool, what, name, verified, log = () => {}, fetchFn = fetch, folder = 'dist', made = false }) {
  const SUMS_KEPT = `${folder}/${SUMS}`;
  if (verified.has(dir)) return path.join(dir, folder);
  if (fs.existsSync(path.join(dir, SUMS_KEPT)) && !(await whole(dir, pin, folder, made))) {
    log(`${tool}: the files kept in ${dir} are not those of ${pin.package} ${pin.version}: downloaded again`);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (!fs.existsSync(path.join(dir, SUMS_KEPT))) {
    log(`${tool}: downloading ${pin.package} ${pin.version} (about ${pin.mb} MB, once: ${what}) from npm's registry…`);
    let bytes;
    try {
      const response = await fetchFn(pin.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      bytes = new Uint8Array(await response.arrayBuffer());
    } catch (e) {
      throw new Error(`${name} (${pin.package}) is not in this installation and could not be downloaded from ${pin.url} (${e.message}): connect to the Internet once`);
    }
    try { await checkIntegrity(bytes, pin.integrity); } catch { throw new Error(`${pin.package} downloaded from ${pin.url}: its SHA-512 is not the one pinned: not used`); }
    const files = await untgz(bytes), sums = sumsOf(files, folder, made);
    if (!sums) throw new Error(`${pin.package} downloaded from ${pin.url}: no ${SUMS_KEPT}`);
    files[SUMS_KEPT] = sums;
    // (written whole, then renamed: a run stopped half way leaves nothing that looks kept)
    const tmp = `${dir}.${process.pid}.tmp`;
    fs.rmSync(tmp, { recursive: true, force: true });
    for (const [f, b] of Object.entries(files)) {
      if (!f.startsWith(`${folder}/`)) continue;
      fs.mkdirSync(path.join(tmp, path.dirname(f)), { recursive: true });
      fs.writeFileSync(path.join(tmp, f), b);
    }
    fs.writeFileSync(path.join(tmp, TGZ), bytes);
    // (another process may have kept it meanwhile, the tests' shared folder on a cold cache, #6287: its folder used,
    // never deleted under a process compiling from it; a rename refused for a folder kept whole, the same)
    if (await whole(dir, pin, folder, made)) fs.rmSync(tmp, { recursive: true, force: true });
    else {
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(dir), { recursive: true });
      try { fs.renameSync(tmp, dir); } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); if (!(await whole(dir, pin, folder, made))) throw e; }
    }
    if (!(await whole(dir, pin, folder, made))) { fs.rmSync(dir, { recursive: true, force: true }); throw new Error(`${pin.package} downloaded from ${pin.url}: its files are not its SHA256SUMS'`); }
    log(`${tool}: ${pin.package} ${pin.version} kept in ${dir}.`);
  }
  verified.add(dir);
  return path.join(dir, folder);
}
