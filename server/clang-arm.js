// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// clang and ld.lld in WebAssembly on the local server and the MCP server (#7817): @silinx/clang-arm where it is installed
// (a development checkout's: a devDependency, which the release zip leaves out), else its tarball downloaded by the first
// use from npm's registry at package-lock.json's version and SHA-512 (as the browser editions download it,
// web/js/clang-browser.js), its gen/ kept in ~/.silinx/clang-arm/<version>/ and checked again by each process
// (server/pinned-package.js; SILINX_CONFIG_DIR overrides ~/.silinx, SILINX_CLANG_ARM_DIR a folder of its own).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pinnedFolder } from './pinned-package.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const verified = new Set();   // (the folders checked by this process)

/** The package pinned by package-lock.json: { package, version, url, integrity, mb (its download's size, MB) }. */
export function clangArmPin(lock = path.join(ROOT, 'package-lock.json')) {
  const p = JSON.parse(fs.readFileSync(lock, 'utf8')).packages?.['node_modules/@silinx/clang-arm'];
  if (!p?.resolved || !p.integrity) throw new Error('@silinx/clang-arm is not in package-lock.json');
  return { package: '@silinx/clang-arm', version: p.version, url: p.resolved, integrity: p.integrity, mb: 30 };
}

/** The folder a version's files are kept in. */
export const clangArmDir = (pin) => process.env.SILINX_CLANG_ARM_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'clang-arm', `clang-arm-${pin.version}`);

/** The package's gen/ folder: the one kept (checked once a process), else downloaded, checked and kept; log(line) says the download. */
export const clangArmFolder = ({ log, fetchFn, pin = clangArmPin() } = {}) =>
  pinnedFolder({ dir: clangArmDir(pin), pin, tool: 'clang-arm', what: 'clang and lld for the STM32s\' C programs', name: 'clang and lld in WebAssembly', verified, log, fetchFn, folder: 'gen', made: true });

/** The package's folder, for the local server to serve (its /vendor/clang-arm, #9603), its gen/bundle.js in it: the one
 *  installed (`installed`), else the one kept (`o`: clangArmFolder's). */
export async function clangArmPackage({ installed = path.join(ROOT, 'node_modules/@silinx/clang-arm'), ...o } = {}) {
  return fs.existsSync(path.join(installed, 'gen/bundle.js')) ? installed : path.dirname(await clangArmFolder(o));
}

let shared = null;
/**
 * The package's module: the installed one, else the one downloaded and kept (`o`: clangArmFolder's; `installed` false: the
 * download's, a test's); a failed start tried again.
 */
export function clangArm({ installed = true, ...o } = {}) {
  const kept = () => clangArmFolder(o).then((gen) => import(pathToFileURL(path.join(gen, 'bundle.js')).href));
  if (!installed) return kept();
  shared ??= import('@silinx/clang-arm').catch(kept);
  shared.catch(() => { shared = null; });
  return shared;
}
