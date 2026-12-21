// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An MSP430 LaunchPad's node programmed on the local server (#6648, phase 4c; server/bench-program.js's step,
// core/msp430-program.js's command lines): by the user's mspdebug (its tilib driver), else TI's MSP430Flasher, over the
// board's eZ-FET; config.json's paths.mspdebug or paths.msp430flasher first, then the PATH's and the usual folders'.
// Silinx installs neither. Their own lines in the log, their errors said; the first LaunchPad they find is programmed, several connected
// refused before (server/bench-program.js, #9287).
import * as P from './projects.js';
import { runCommand } from './jobs.js';
import { loadConfig, which } from './toolchain.js';
import { msp430ProgramArgs, msp430ProgramLines, MSP430_PROGRAMMERS } from '../core/msp430-program.js';

const DIRS = ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin'];
const TOOLS = [['mspdebug', 'mspdebug'], ['MSP430Flasher', 'msp430flasher']];

/** Which of mspdebug and MSP430Flasher programs an MSP430 LaunchPad here: { available, name, path, reason }; one named
 *  in config.json's paths first (either), else either on the PATH. */
export async function detectMsp430Programmer(cfg = null) {
  const paths = (cfg ?? await loadConfig())?.paths ?? {};
  for (const [name, key] of TOOLS) {
    if (!paths[key]) continue;
    const bin = which(String(paths[key]));
    if (bin) return { available: true, name, path: bin, reason: `${name} found (config.json's paths.${key})` };
  }
  for (const [name] of TOOLS) {
    const bin = which(name, DIRS);
    if (bin) return { available: true, name, path: bin, reason: `${name} found` };
  }
  return { available: false, name: null, path: null, reason: 'neither mspdebug nor MSP430Flasher found (install one: on the PATH or in config.json\'s paths.mspdebug or paths.msp430flasher; Silinx installs neither)' };
}

/** The node `n`'s .hex (its step `s`'s image) programmed on its LaunchPad by the job `j`: the programmer's name; throws
 *  with why when it did not program it. */
export async function programMsp430(j, name, n, s) {
  const tool = await detectMsp430Programmer();
  if (!tool.available) throw new Error(`its programming needs mspdebug or MSP430Flasher on the local server: ${tool.reason}; or load its ${s.image} with UniFlash`);
  // (a damaged .hex never written, #9288)
  const { parseHex } = await import('../packages/silinx-msp430/src/index.js');
  try { parseHex(await P.readFile(name, s.image)); } catch (e) { throw new Error(`${s.image}: ${e.message}`); }
  j.log(`NOTE: ${n.id}: ${tool.name} cannot pick a LaunchPad by its serial number: it programs the first one it finds.`);
  const args = msp430ProgramArgs(tool.name, { board: n.board, image: P.safeJoin(P.projectDir(name), s.image) });
  const text = [];
  const quiet = { get cancelled() { return j.cancelled; }, procs: j.procs, log: () => {} };
  const code = await runCommand(quiet, tool.path, args, { cwd: P.projectDir(name), echo: false, onLine: l => text.push(l) });
  j.checkCancelled();
  const out = msp430ProgramLines(tool.name, text.join('\n'), code);
  for (const l of out.lines) j.log(l);
  for (const e of out.errors) j.log(`ERROR (${tool.name}): ${e}`);
  if (!out.ok) throw new Error(`${tool.name} did not program it (exit code ${code})${out.errors.length ? `: ${out.errors[0]}` : ''}`);
  return MSP430_PROGRAMMERS[tool.name];
}

