// Silinx - a LaunchPad's C program built on the local server and the MCP server by TI's msp430-elf-gcc in WebAssembly
// (#6648): the package @silinx/msp430-gcc pinned (core/msp430-gcc-pin.js), its tarball downloaded by the first use from
// npm's registry, its SHA-512 checked, its dist/ kept in ~/.silinx/msp430-gcc/<version>/ (SILINX_CONFIG_DIR overrides
// ~/.silinx; SILINX_MSP430_GCC_DIR a folder of its own, the tests' shared one) and checked again by each process, as
// @silinx/avr-gcc is (server/avr-gcc.js, server/pinned-package.js). Its driver is the repository's
// (packages/silinx-msp430-gcc/src).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pinnedFolder, pinnedPresent } from './pinned-package.js';
import { MSP430_GCC } from '../core/msp430-gcc-pin.js';
import { createMsp430Gcc } from '../packages/silinx-msp430-gcc/src/index.js';

const verified = new Set();   // (the folders checked by this process)

/** The folder a version's files are kept in. */
export const msp430GccDir = (pin = MSP430_GCC) => process.env.SILINX_MSP430_GCC_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'msp430-gcc', `msp430-gcc-${pin.version}`);
/** Is it there without a download (kept by an earlier run)? */
export const msp430GccPresent = (pin = MSP430_GCC) => pinnedPresent(msp430GccDir(pin));

/**
 * The package's dist/ folder: the one kept (checked once a process), else downloaded, checked and kept
 * (server/pinned-package.js). log(line) says the download; offline or a wrong file, an error that says what to do.
 */
export const msp430GccFolder = ({ log, fetchFn, pin = MSP430_GCC } = {}) =>
  pinnedFolder({ dir: msp430GccDir(pin), pin, tool: 'msp430-gcc', what: 'TI\'s compiler for the LaunchPads\' C programs', name: 'TI\'s MSP430 compiler', verified, log, fetchFn });

let shared = null;
/** The process's toolchain (createMsp430Gcc's, over the folder kept), made by its first use; a failed start tried again. */
export function serverMsp430Gcc(o = {}) {
  shared ??= msp430GccFolder(o).then((dist) => createMsp430Gcc({ read: (p) => fs.readFileSync(path.join(dist, p)) }));
  shared.catch(() => { shared = null; });
  return shared;
}
