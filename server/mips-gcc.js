// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PIC32's C program built on the local server and the MCP server by GNU GCC in WebAssembly (#11103): the package
// @silinx/mips-gcc pinned (core/mips-gcc-pin.js), its tarball downloaded by the first use from npm's registry, its SHA-512
// checked, its dist/ kept in ~/.silinx/mips-gcc/<version>/ (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_MIPS_GCC_DIR a
// folder of its own, the tests' shared one) and checked again by each process, as @silinx/msp430-gcc is
// (server/msp430-gcc.js, server/pinned-package.js). Its driver is the repository's (packages/silinx-mips-gcc/src).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pinnedFolder, pinnedPresent } from './pinned-package.js';
import { MIPS_GCC } from '../core/mips-gcc-pin.js';
import { createMipsGcc } from '../packages/silinx-mips-gcc/src/index.js';

const verified = new Set();   // (the folders checked by this process)

/** The folder a version's files are kept in. */
export const mipsGccDir = (pin = MIPS_GCC) => process.env.SILINX_MIPS_GCC_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'mips-gcc', `mips-gcc-${pin.version}`);
/** Is it there without a download (kept by an earlier run)? */
export const mipsGccPresent = (pin = MIPS_GCC) => pinnedPresent(mipsGccDir(pin));

/**
 * The package's dist/ folder: the one kept (checked once a process), else downloaded, checked and kept
 * (server/pinned-package.js). log(line) says the download; offline or a wrong file, an error that says what to do.
 */
export const mipsGccFolder = ({ log, fetchFn, pin = MIPS_GCC } = {}) =>
  pinnedFolder({ dir: mipsGccDir(pin), pin, tool: 'mips-gcc', what: 'GNU GCC for the PIC32s\' C programs', name: 'the PIC32 compiler', verified, log, fetchFn });

let shared = null;
/** The process's toolchain (createMipsGcc's, over the folder kept), made by its first use; a failed start tried again. */
export function serverMipsGcc(o = {}) {
  shared ??= mipsGccFolder(o).then((dist) => createMipsGcc({ read: (p) => fs.readFileSync(path.join(dist, p)) }));
  shared.catch(() => { shared = null; });
  return shared;
}
