// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// clang and ld.lld for the RISC-V in WebAssembly on the local server and the MCP server (#9232: an ESP32-C3's C programs):
// @silinx/clang-riscv, had as @silinx/clang-arm is (server/clang-arm.js): installed, else its tarball downloaded by the
// first use at package-lock.json's version and SHA-512, kept in ~/.silinx/clang-riscv/<version>/ and checked again by each
// process (SILINX_CONFIG_DIR overrides ~/.silinx, SILINX_CLANG_RISCV_DIR a folder of its own).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pinnedFolder } from './pinned-package.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const NAME = '@silinx/clang-riscv';
const verified = new Set();   // (the folders checked by this process)

/** The package pinned by package-lock.json: { package, version, url, integrity, mb (its download's size, MB) }. */
export function clangRiscvPin(lock = path.join(ROOT, 'package-lock.json')) {
  const p = JSON.parse(fs.readFileSync(lock, 'utf8')).packages?.[`node_modules/${NAME}`];
  if (!p?.resolved || !p.integrity) throw new Error(`${NAME} is not in package-lock.json`);
  return { package: NAME, version: p.version, url: p.resolved, integrity: p.integrity, mb: 24 };
}

const dirOf = (pin) => process.env.SILINX_CLANG_RISCV_DIR
  || path.join(process.env.SILINX_CONFIG_DIR || path.join(os.homedir(), '.silinx'), 'clang-riscv', `clang-riscv-${pin.version}`);

// the package's gen/ folder: the one kept, else downloaded, checked and kept; log(line) says the download
const keptFolder = ({ log, fetchFn, pin = clangRiscvPin() } = {}) =>
  pinnedFolder({ dir: dirOf(pin), pin, tool: 'clang-riscv', what: 'clang and lld for the ESP32-C3\'s C programs', name: 'clang and lld in WebAssembly', verified, log, fetchFn, folder: 'gen', made: true });

/** The package's folder, for the local server to serve (its /vendor/clang-riscv), its gen/bundle.js in it: the one
 *  installed (`installed`), else the one kept. */
export async function clangRiscvPackage({ installed = path.join(ROOT, 'node_modules', NAME), ...o } = {}) {
  return fs.existsSync(path.join(installed, 'gen/bundle.js')) ? installed : path.dirname(await keptFolder(o));
}

let shared = null;
/** The package's module (clangRiscvPackage's folder's; `o` its options, a test's); a failed start tried again. */
export function clangRiscv(o = {}) {
  const load = () => clangRiscvPackage(o).then((dir) => import(pathToFileURL(path.join(dir, 'gen/bundle.js')).href));
  if (Object.keys(o).some((k) => k !== 'log')) return load();
  shared ??= load();
  shared.catch(() => { shared = null; });
  return shared;
}
