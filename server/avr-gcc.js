// Silinx - an Arduino sketch built on the local server and the MCP server by Arduino's avr-gcc in WebAssembly (#5934): the
// package @silinx/avr-gcc pinned (core/avr-gcc-pin.js), its tarball downloaded by the first use from npm's registry, its
// SHA-512 checked, its dist/ kept in ~/.silinx/avr-gcc/<version>/ (SILINX_CONFIG_DIR overrides ~/.silinx; SILINX_AVR_GCC_DIR
// a folder of its own, the tests' shared one) and checked again by each process (its files against its manifest's sums,
// and the manifest against the tarball kept beside them, whose SHA-512 is the pinned one, #6922), as ngspice is
// (server/ngspice.js). Its driver is the repository's (packages/silinx-avr-gcc/src). No arduino-cli.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pinnedFolder, pinnedPresent } from './pinned-package.js';
import { AVR_GCC } from '../core/avr-gcc-pin.js';
import { createAvrGcc } from '../packages/silinx-avr-gcc/src/index.js';

const verified = new Set();   // (the folders checked by this process)

/** The folder a version's files are kept in. */
export const avrGccDir = (pin = AVR_GCC) => process.env.SILINX_AVR_GCC_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'avr-gcc', `avr-gcc-${pin.version}`);
/** Is it there without a download (kept by an earlier run)? */
export const avrGccPresent = (pin = AVR_GCC) => pinnedPresent(avrGccDir(pin));

/**
 * The package's dist/ folder: the one kept (checked once a process), else downloaded, checked and kept
 * (server/pinned-package.js). log(line) says the download; offline or a wrong file, an error that says what to do.
 */
export const avrGccFolder = ({ log, fetchFn, pin = AVR_GCC } = {}) =>
  pinnedFolder({ dir: avrGccDir(pin), pin, tool: 'avr-gcc', what: 'Arduino\'s compiler for the sketches', name: 'Arduino\'s compiler', verified, log, fetchFn });

let shared = null;
/** The process's toolchain (createAvrGcc's, over the folder kept), made by its first use; a failed start tried again. */
export function serverAvrGcc(o = {}) {
  shared ??= avrGccFolder(o).then((dist) => createAvrGcc({ read: (p) => fs.readFileSync(path.join(dist, p)) }));
  shared.catch(() => { shared = null; });
  return shared;
}
