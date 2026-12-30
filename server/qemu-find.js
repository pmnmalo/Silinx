// Silinx - the QEMU the user installed, found on this computer (#5501): a separate program with a licence of its own
// (GPL-2.0), never shipped nor downloaded by Silinx. Looked for where config.json says (paths['qemu-system-arm'], a
// setting the API cannot change), then where it is usually installed and on PATH; Espressif's (the ESP32's) where its
// idf_tools.py puts it (IDF_TOOLS_PATH, else ~/.espressif), and known by its version's text: the upstream program of the
// same name has none of its machines.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { capture } from './jobs.js';
import { loadConfig, which } from './toolchain.js';

// (where Homebrew and the packages put it, besides PATH: a server started from the Dock has a short PATH)
const DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
// Espressif's tool of each program (its tools.json: qemu-xtensa, qemu-riscv32; the program in <version>/qemu/bin)
const IDF_TOOLS = { 'qemu-system-xtensa': 'qemu-xtensa', 'qemu-system-riscv32': 'qemu-riscv32' };
// (the release that corrected its interrupt matrix, espressif/qemu#184: in those before it a byte that an ESP32 receives
// while its firmware boots can crash it, #11695; the ESP32-C3's QEMU, another program, never had it. A release is its version's text's date: esp_develop_9.2.2_20261109)
const ESP_SOUND = '20261109';

// the folders of Espressif's installed versions of `program`, the newest first
function idfDirs(program, env) {
  const root = path.join(env.IDF_TOOLS_PATH || path.join(os.homedir(), '.espressif'), 'tools', IDF_TOOLS[program] ?? '');
  if (!IDF_TOOLS[program] || !path.isAbsolute(root)) return [];
  let versions = [];
  try { versions = fs.readdirSync(root); } catch { /* not installed */ }
  return versions.sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map(v => path.join(root, v, 'qemu', 'bin'));
}

/**
 * The QEMU of a machine (server/qemu-machines.js: its `program`, `espressif`) on this computer:
 * { available, path, version, reason }, its reason what was found or what to install; and `old`, its release, when it is an
 * Espressif's from before ESP_SOUND (qemuOldText, core/bench-real.js). cfg: config.json's, read when not given.
 */
export async function findQemu({ program, espressif = false }, { cfg = null, env = process.env } = {}) {
  const missing = { path: null, version: null }, tool = IDF_TOOLS[program];
  const named = (cfg ?? await loadConfig()).paths?.[program];
  if (named && !(path.isAbsolute(String(named)) && which(String(named))))
    return { ...missing, available: false, reason: `${program}: config.json's path (paths["${program}"]) is no program's absolute path` };
  const bin = named ? String(named) : which(program, [...idfDirs(program, env), ...DIRS]);
  if (!bin || !path.isAbsolute(bin))
    return { ...missing, available: false, reason: espressif ? `${program} not found (install Espressif's QEMU: idf_tools.py install ${tool})` : `${program} not found (install QEMU from qemu.org/download)` };
  const r = await capture(bin, ['--version'], { timeoutMs: 10000 });
  const m = /QEMU emulator version (\d+(?:\.\d+)+)(?: \(([^)]*)\))?/.exec(r.out || '');
  if (r.code !== 0 || !m) return { ...missing, available: false, reason: `${program} found (${bin}), but it does not say its version (${r.error || `exit code ${r.code}`})` };
  if (espressif && !/esp[_-]develop/.test(m[2] ?? ''))
    return { ...missing, available: false, reason: `${program} ${m[1]} found (${bin}) is not Espressif's: it has no ESP32 (install Espressif's QEMU: idf_tools.py install ${tool})` };
  const release = espressif && program === 'qemu-system-xtensa' ? /_(\d{8})\b/.exec(m[2])?.[1] : null;
  return { available: true, path: bin, version: m[1], ...(release && release < ESP_SOUND ? { old: release } : {}), reason: espressif ? `${program} ${m[1]}, Espressif's` : `${program} ${m[1]} installed here` };
}
