// The pinned files the tests download, kept in one folder for CI (#10693; .github/actions/setup, `firmwares`): the
// Pico's and the Pico 2's firmware and boot ROM, the micro:bit's MicroPython and the UVM library, each taken by the
// server's own function, which checks a file kept against its pinned SHA-256 as a downloaded one, and downloads it again
// when it differs. In a GitHub job the steps after it are told the folders (GITHUB_ENV), and `complete` says whether every
// file is there (GITHUB_OUTPUT: only then is the folder saved). A download that fails is a warning, never the job's
// failure: a test that needs the file tries by itself.
//   node scripts/fetch-firmwares.mjs [folder]      (.cache/firmwares)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Each kind of file: the variable that names its folder, which the server and the tests read, and the folder's name. */
export const FOLDERS = Object.freeze({ SILINX_RP2040_CACHE: 'rp2040', SILINX_MICROBIT_CACHE: 'microbit', SILINX_UVM_CACHE: 'uvm' });

/** The files, each { file, get() -> its path, downloaded and checked first when it is not kept }. */
export async function firmwares() {
  const [{ RP2040_FILES, RP2350_FILES }, { rp2040Path }, { MICROBIT_FIRMWARE }, { microbitFirmwarePath }, { UVM_TARBALL }, { uvmTarballPath }] = await Promise.all([
    import('../core/rp2040-firmware.js'), import('../server/rp2040-firmware.js'), import('../core/microbit-firmware.js'),
    import('../server/microbit-firmware.js'), import('../core/uvm-lib.js'), import('../server/uvm-lib.js')]);
  return [...[...RP2040_FILES, ...RP2350_FILES].map(({ file }) => ({ file, get: () => rp2040Path(file) })),
    { file: MICROBIT_FIRMWARE.file, get: () => microbitFirmwarePath() }, { file: UVM_TARBALL.file, get: () => uvmTarballPath() }];
}

/** Every file of `files` in `dir`, one at a time: the messages of those that could not be had, [] when all are there. */
export async function fetchFirmwares(dir, { files, env = process.env, log = console.log } = {}) {
  const vars = Object.entries(FOLDERS).map(([name, folder]) => [name, path.join(dir, folder)]);
  Object.assign(env, Object.fromEntries(vars));
  if (env.GITHUB_ENV) fs.appendFileSync(env.GITHUB_ENV, vars.map(([name, to]) => `${name}=${to}\n`).join(''));
  const failed = [];
  for (const { file, get } of files ?? await firmwares()) {
    try { log(`${file}: ${path.relative(dir, await get())}`); } catch (e) { failed.push(e.message); log(`::warning::${e.message}`); }
  }
  if (env.GITHUB_OUTPUT) fs.appendFileSync(env.GITHUB_OUTPUT, `complete=${!failed.length}\n`);
  return failed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await fetchFirmwares(path.resolve(process.argv[2] ?? path.join(ROOT, '.cache/firmwares')));
