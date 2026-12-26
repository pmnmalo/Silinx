#!/usr/bin/env node
// Silinx - MPLAB X's simulator as the PIC24 emulator's oracle (#5483): the reference traces made. Each program of
// test/fixtures/pic24-mplab/programs.json (Silinx's own, hex/<name>.hex: scripts/pic24-trace-programs.mjs) run in MPLAB
// X's simulator by its command-line debugger, MDB, one machine instruction a step (Stepi), the PC, W0-W15, SR, RCOUNT and
// the program's watched SFRs read after each; written as traces/<name>.trace (test/pic24-trace-lib.mjs's format), which
// test/pic24-mplab-oracle.test.js compares silinx-pic24 with. Run by the user on a computer with MPLAB X, never in CI;
// it installs nothing and sends nothing anywhere. test/fixtures/pic24-mplab/README.md says how.
//
//   node scripts/pic24-mplab-traces.mjs [--mdb <mdb.sh or mdb.bat>] [--only alu,flow] [--work <folder>]
//   node scripts/pic24-mplab-traces.mjs --commands [--work <folder>]   (MDB's command files written, MDB not run)
//   node scripts/pic24-mplab-traces.mjs --parse <folder>               (the traces made again from a folder's MDB logs)
//   node scripts/pic24-mplab-traces.mjs --known                        (the differences as known.txt's lines, their reasons
//                                                                       left for a person to write; no MDB needed)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mdbCommands, parseMdbLog, formatTrace, parseTrace, differences, sha256 } from '../test/pic24-trace-lib.mjs';
import { candidates } from '../test/pic24-known-lib.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(ROOT, 'test/fixtures/pic24-mplab');

/** MDB where MPLAB X installs it, its newest version: macOS's (mplab_platform in the version's folder, or inside its
 *  mplab_ide.app), Linux's and Windows' folders ({ mdb, version }, or null). */
export function findMdb({ env = process.env, platform = process.platform, exists = fs.existsSync, list = (d) => fs.readdirSync(d) } = {}) {
  const p = platform === 'win32' ? path.win32 : path.posix;
  const roots = platform === 'win32'
    ? [p.join(env.ProgramFiles || 'C:\\Program Files', 'Microchip', 'MPLABX')]
    : ['/Applications/microchip/mplabx', '/opt/microchip/mplabx'];
  const exe = platform === 'win32' ? 'mdb.bat' : 'mdb.sh';
  const places = [[], ...(platform === 'darwin' ? [['mplab_ide.app', 'Contents', 'Resources']] : [])];
  for (const r of roots) {
    if (!exists(r)) continue;
    const versions = list(r).filter((v) => /^v\d/.test(v)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
    for (const v of versions) {
      const f = places.map((at) => p.join(r, v, ...at, 'mplab_platform', 'bin', exe)).find(exists);
      if (f) return { mdb: f, version: v };
    }
  }
  return null;
}

/** The MPLAB X version in an MDB's path, its v<n> folder's; none there, 'unknown'. */
export const mdbVersion = (mdb) => /[\\/](v\d[^\\/]*)[\\/](?:.*[\\/])?mplab_platform[\\/]/.exec(mdb)?.[1] ?? 'unknown';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };

/**
 * The command's work, for a device's programs (this one's, the PIC16F877A's: scripts/pic16-mplab-traces.mjs). dir: their
 * fixtures' folder, its traces/ written; list: [{ name, hex (its text), steps, watch, stale (why its .hex is not to be
 * used) }]; lib: the device's mdbCommands, parseMdbLog and formatTrace, and its parseTrace and differences for --known.
 */
export function makeTraces({ dir, list, lib }) {
  if (process.env.CI) { console.error('MPLAB X\'s traces are made on the user\'s computer, never in CI'); process.exit(2); }
  const only = arg('--only')?.split(',');
  const programs = only ? list.filter((p) => only.includes(p.name)) : list;
  if (only && programs.length !== only.length) { console.error(`no program ${only.filter((n) => !list.some((p) => p.name === n)).join(', ')}`); process.exit(2); }
  if (process.argv.includes('--known')) {
    for (const p of programs) {
      const file = path.join(dir, 'traces', `${p.name}.trace`);
      if (!fs.existsSync(file)) { console.error(`${p.name}: no trace`); continue; }
      for (const l of candidates(p.name, lib.differences(p.hex, lib.parseTrace(fs.readFileSync(file, 'utf8'), `${p.name}.trace`)))) console.log(l);
    }
    return;
  }
  const parse = arg('--parse');
  const work = parse ?? arg('--work') ?? fs.mkdtempSync(path.join(os.tmpdir(), 'silinx-mplab-'));
  fs.mkdirSync(work, { recursive: true });
  let found = null;
  if (!parse && !process.argv.includes('--commands')) {
    found = arg('--mdb') ? { mdb: arg('--mdb'), version: mdbVersion(path.resolve(arg('--mdb'))) } : findMdb();
    if (!found || !fs.existsSync(found.mdb)) { console.error('no MDB found (MPLAB X\'s mplab_platform/bin/mdb.sh, or mdb.bat): --mdb <its path>'); process.exit(2); }
    console.log(`MDB: ${found.mdb}`);
  }
  const version = found?.version ?? (parse && fs.existsSync(path.join(work, 'version.txt')) ? fs.readFileSync(path.join(work, 'version.txt'), 'utf8').trim() : 'unknown');
  if (found) fs.writeFileSync(path.join(work, 'version.txt'), found.version);
  let failed = 0;
  for (const p of programs) {
    if (p.stale) { console.error(`${p.name}: ${p.stale}`); failed++; continue; }
    const hexPath = path.join(work, `${p.name}.hex`), cmds = path.join(work, `${p.name}.mdb.txt`), logFile = path.join(work, `${p.name}.log`);
    if (!parse) {
      fs.writeFileSync(hexPath, p.hex);
      fs.writeFileSync(cmds, lib.mdbCommands({ hexPath: hexPath.replace(/\\/g, '/'), steps: p.steps, watch: p.watch }));
      if (!found) { console.log(`${p.name}: ${cmds}`); continue; }
      const r = spawnSync(found.mdb, [cmds], { encoding: 'utf8', maxBuffer: 1 << 28, shell: process.platform === 'win32' });
      fs.writeFileSync(logFile, `${r.stdout ?? ''}${r.stderr ?? ''}`);
      if (r.error || r.status) { console.error(`${p.name}: MDB failed (${r.error?.message ?? `exit ${r.status}`}): its output in ${logFile}`); failed++; continue; }
    }
    try {
      const rows = lib.parseMdbLog(fs.readFileSync(logFile, 'utf8'), p.watch, p.steps);
      if (rows.length !== p.steps + 1) throw new Error(`${rows.length} rows, not ${p.steps + 1}`);
      const text = lib.formatTrace({ program: p.name, hex: sha256(p.hex), source: `MPLAB X ${version}'s simulator (MDB, Stepi)`, watch: p.watch, rows });
      fs.mkdirSync(path.join(dir, 'traces'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'traces', `${p.name}.trace`), text);
      console.log(`${p.name}: ${rows.length} rows`);
    } catch (e) { console.error(`${p.name}: ${e.message} (MDB's output: ${logFile})`); failed++; }
  }
  console.log(`MDB's command files and logs: ${work}`);
  if (failed) process.exit(1);
}

function main() {
  const list = JSON.parse(fs.readFileSync(path.join(DIR, 'programs.json'), 'utf8')).programs.map((p) => {
    const hex = fs.readFileSync(path.join(DIR, 'hex', `${p.name}.hex`), 'utf8');
    return { ...p, hex, stale: sha256(hex) === p.sha256 ? null : 'its .hex is not programs.json\'s: node scripts/pic24-trace-programs.mjs first' };
  });
  makeTraces({ dir: DIR, list, lib: { mdbCommands, parseMdbLog, formatTrace, parseTrace, differences } });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
