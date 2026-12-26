// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A PIC24 board's node programmed on the local server (#8492; server/bench-program.js's step, core/pic24-program.js's
// command lines), and Identify's sign on it (server/board-identify-mcu.js): by the user's MPLAB IPE, its command line
// ipecmd, over the board's PKOB4, picked by its serial number. config.json's paths.ipecmd first, then the PATH's, then
// MPLAB X's install folders (the newest version). Silinx installs none of it. Its own lines in the log, its errors said.
import fss from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { runCommand } from './jobs.js';
import { loadConfig, which } from './toolchain.js';
import { pic24ProgramArgs, pic24IdentifyArgs, ipecmdLines, IPECMD_NAME } from '../core/pic24-program.js';

/** Where MPLAB X's installers put it: <folder>/<version>/mplab_platform/<place>/ipecmd(.sh|.exe), its place with MPLAB IPE
 *  (6.35's, #10951) or among MPLAB X's own commands. */
const PLACES = ['mplab_ipe', 'bin'];
const MPLABX_DIRS = ['/Applications/microchip/mplabx', '/opt/microchip/mplabx', 'C:\\Program Files\\Microchip\\MPLABX'];
const NAMES = process.platform === 'win32' ? ['ipecmd.exe', 'ipecmd.bat'] : ['ipecmd.sh', 'ipecmd'];
const verKey = v => (/(\d+)\.(\d+)/.exec(v) || [0, 0, 0]).slice(1).map(Number);
const newer = (a, b) => { const [x, y] = [verKey(a), verKey(b)]; return y[0] - x[0] || y[1] - x[1]; };
const NONE = 'MPLAB IPE\'s ipecmd not found (install MPLAB X IDE with MPLAB IPE: its ipecmd on the PATH, in MPLAB X\'s folder, or in config.json\'s paths.ipecmd; Silinx does not install it)';

/** Whether MPLAB IPE's ipecmd programs a PIC24 board here: { available, path, reason }; the one config.json's
 *  paths.ipecmd names, else the PATH's, else the newest of MPLAB X's install folders (`dirs`). */
export async function detectIpecmd(cfg = null, dirs = MPLABX_DIRS) {
  const given = (cfg ?? await loadConfig())?.paths?.ipecmd;
  if (given) {
    const bin = which(String(given));
    return bin ? { available: true, path: bin, reason: 'ipecmd found (config.json\'s paths.ipecmd)' }
      : { available: false, path: null, reason: `config.json's paths.ipecmd (${given}) is not MPLAB IPE's ipecmd` };
  }
  for (const n of NAMES) { const bin = which(n.replace(/\.(exe|bat)$/, '')); if (bin) return { available: true, path: bin, reason: 'ipecmd found' }; }
  for (const d of dirs) {
    let vs = [];
    try { vs = fss.readdirSync(d).sort(newer); } catch { continue; }
    for (const v of vs) for (const p of PLACES) for (const n of NAMES) {
      const f = path.join(d, v, 'mplab_platform', p, n), bin = process.platform === 'win32' ? (fss.existsSync(f) ? f : null) : which(f);
      if (bin) return { available: true, path: bin, reason: `ipecmd found (MPLAB X ${v})` };
    }
  }
  return { available: false, path: null, reason: NONE };
}

// ipecmd run with `args` for the job `j`, in `cwd`: its lines in the log, its errors said; throws `what` when it failed
async function run(j, tool, args, cwd, what) {
  const text = [];
  const quiet = { get cancelled() { return j.cancelled; }, procs: j.procs, log: () => {} };
  const code = await runCommand(quiet, tool.path, args, { cwd, echo: false, onLine: l => text.push(l) });
  j.checkCancelled();
  const out = ipecmdLines(text.join('\n'), code);
  for (const l of out.lines) j.log(l);
  for (const e of out.errors) j.log(`ERROR (ipecmd): ${e}`);
  if (!out.ok) throw new Error(`ipecmd did not ${what} (exit code ${code})${out.errors.length ? `: ${out.errors[0]}` : ''}`);
}

/** The node `n`'s .hex (its step `s`'s image) programmed on its PIC24 board by the job `j`, its PKOB4 picked by its
 *  serial number: the programmer's name; throws with why when it did not program it. */
export async function programPic24(j, name, n, s) {
  const tool = await detectIpecmd();
  if (!tool.available) throw new Error(`its programming needs MPLAB IPE on the local server: ${tool.reason}; or load its ${s.image} with MPLAB IPE`);
  const serial = s.device?.serial ?? null;
  if (!serial) j.log(`NOTE: ${n.id}: its PKOB4 gives no serial number: ipecmd programs the first one it finds.`);
  await run(j, tool, pic24ProgramArgs({ board: n.board, image: P.safeJoin(P.projectDir(name), s.image), serial }), P.projectDir(name), 'program it');
  return IPECMD_NAME;
}

/** Identify's sign of the PIC24 node `n`'s board whose PKOB4's serial number is `serial`, by the job `j`: its part held
 *  in reset, then released (its program starts again); its flash untouched. */
export async function identifyPic24(j, n, serial, cwd) {
  const tool = await detectIpecmd();
  if (!tool.available) throw new Error(`its sign needs MPLAB IPE on the local server: ${tool.reason}`);
  await run(j, tool, pic24IdentifyArgs({ board: n.board, serial }), cwd, 'make it signal');
}
