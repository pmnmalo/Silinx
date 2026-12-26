// Silinx - a PIC24's or a dsPIC33's C built on the local server and the MCP server by Silinx's XC16, Microchip's XC16 v2.10 in
// WebAssembly (#7813): the package @silinx/xc16 pinned (core/xc16-pin.js), its tarball downloaded by the first use from
// npm's registry, its SHA-512 checked, its dist/ kept in ~/.silinx/xc16/<version>/ (SILINX_CONFIG_DIR overrides ~/.silinx;
// SILINX_XC16_DIR a folder of its own, the tests' shared one) and checked again by each process (server/pinned-package.js),
// as @silinx/avr-gcc's (server/avr-gcc.js). Its driver is the repository's (packages/silinx-xc16/src).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pinnedFolder, pinnedPresent } from './pinned-package.js';
import { XC16_OPEN } from '../core/xc16-pin.js';
import { openXc16Steps, runOpenXc16Steps } from '../core/xc16-open-build.js';
import { createXc16 } from '../packages/silinx-xc16/src/index.js';

const verified = new Set();   // (the folders checked by this process)

/** The folder a version's files are kept in. */
export const xc16OpenDir = (pin = XC16_OPEN) => process.env.SILINX_XC16_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'xc16', `xc16-${pin.version}`);
/** Is it there without a download (kept by an earlier run)? */
export const xc16OpenPresent = (pin = XC16_OPEN) => pinnedPresent(xc16OpenDir(pin));

/**
 * The package's dist/ folder: the one kept (checked once a process), else downloaded, checked and kept
 * (server/pinned-package.js). log(line) says the download; offline or a wrong file, an error that says what to do.
 */
export const xc16OpenFolder = ({ log, fetchFn, pin = XC16_OPEN } = {}) =>
  pinnedFolder({ dir: xc16OpenDir(pin), pin, tool: 'xc16', what: 'the PIC24\'s and dsPIC33\'s C compiler', name: 'Silinx\'s XC16', verified, log, fetchFn });

let shared = null;
/** The process's toolchain (createXc16's, over the folder kept), made by its first use; a failed start tried again. */
export function serverXc16(o = {}) {
  shared ??= xc16OpenFolder(o).then((dist) => createXc16({ read: (p) => fs.readFileSync(path.join(dist, p)) }));
  shared.catch(() => { shared = null; });
  return shared;
}

// the files of a build folder's `sub` (its src/), path (relative to the folder) → bytes
async function folderFiles(root, sub, into = {}) {
  for (const e of await fs.promises.readdir(path.join(root, sub), { withFileTypes: true })) {
    const rel = `${sub}/${e.name}`;
    if (e.isDirectory()) await folderFiles(root, rel, into);
    else into[rel] = new Uint8Array(await fs.promises.readFile(path.join(root, rel)));
  }
  return into;
}

/**
 * The node's program built in its build folder `root` by Silinx's XC16 (#7813), as xc16Commands' (or, with a `harness`,
 * xc16TryCommands') would by Microchip's (core/xc16-open-build.js openXc16Steps): its `units` (src/…) compiled in their
 * order, linked with the package's runtime; out/<id>.elf, .map and .hex written in the folder. The tools' messages to
 * `quiet`'s log (each line); its exit code (0, or 1 at the first step that failed). `xc16`: createXc16's (serverXc16's by
 * default).
 */
export async function runOpenXc16(quiet, { root, id, device, units, harness, xc16 = null }) {
  xc16 ??= await serverXc16({ log: (l) => quiet.log(l) });
  const work = await folderFiles(root, 'src');
  if (harness) work[harness] = new Uint8Array(await fs.promises.readFile(path.join(root, harness)));
  const { code, out } = await runOpenXc16Steps(xc16, openXc16Steps({ id, mcpu: device.mcpu, units, harness }), work,
    { log: (l) => quiet.log(l), cancelled: () => quiet.cancelled });
  for (const [p, b] of Object.entries(out)) {
    await fs.promises.mkdir(path.dirname(path.join(root, p)), { recursive: true });
    await fs.promises.writeFile(path.join(root, p), b);
  }
  return code;
}
