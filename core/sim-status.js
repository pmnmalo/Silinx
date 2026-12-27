// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The state of each test bench's last run, and of Simulate Device's and Simulate Bench's (#11307, the maintainer's): what the
// Simulation tab marks after a row's name (web/js/sim-status.js) and the MCP's project_info tells (server/mcp-sim-status.js).
// Kept in build/simulation.json, which both write: { runs: { key: run } }, a run { state: 'ok' | 'err', at (the time it
// reached, ps; null: it did not start), finished (it ended by itself), sources: { path: hash }, data: { path: hash, null: no
// such file }, nodes (a device's or the bench's: the devices that ran) }. Done or failed is the run's own result, by the regression's judgement (core/bench-verdict.js); out of date
// when a file it used has changed since, or it would use another one now. Isomorphic (browser + Node).
//
//   (the keys: core/sim-hierarchy.js simKey)
//   usedSources(lib, top, sources)   the files of `sources` the test bench `top` uses
//   watchReads(files)                the simulation's data files, those the run reads noted
//   systemFiles(…)                   the files a Simulate Device or Simulate Bench run uses
//   madeRun(…), runState(run, now), simTip(run, now)
import { topFiles } from './top-hierarchy.js';

export const SIM_STATUS_FILE = 'build/simulation.json';
/** The runs kept in build/simulation.json's text (none: not one, or not read). */
export function readSimStatus(text) {
  try {
    const runs = JSON.parse(text)?.runs;
    return runs && typeof runs === 'object' && !Array.isArray(runs) ? Object.fromEntries(Object.entries(runs).filter(([, r]) => r && (r.state === 'ok' || r.state === 'err'))) : {};
  } catch { return {}; }
}
export const simStatusText = runs => `${JSON.stringify({ runs }, null, 2)}\n`;

/** A text's fingerprint (FNV-1a, with its length): enough to tell that it changed; null for no text. */
export function textHash(text) {
  if (text == null) return null;
  const s = String(text);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return `${h.toString(16)}-${s.length}`;
}

const base = p => String(p).split(/[\\/]/).pop();

/** The files of `sources` ([{ path, text }]) the test bench `top` uses, in the compiled library `lib`: its hierarchy's and those
 *  they `include; its own file `file` always (one that does not compile is in no library). */
export function usedSources(lib, top, sources, file = null) {
  const byPath = new Map(sources.map(s => [s.path, s])), byName = new Map(sources.map(s => [base(s.path), s.path]));
  const out = new Set(), queue = [...topFiles(lib, top).files, ...(file ? [file] : [])];
  while (queue.length) {
    const p = queue.pop(), s = byPath.get(p);
    if (!s || out.has(p)) continue;   // (a primitive's, UVM's: not the project's)
    out.add(p);
    for (const m of String(s.text ?? '').matchAll(/`include\s+"([^"]+)"/g)) { const q = byName.get(base(m[1])); if (q) queue.push(q); }
  }
  return [...out].sort();
}

/** The simulation's files (a Map path -> text) with the ones the run reads noted in `reads`: a name as the simulator finds it (its path,
 *  else the first file so named), or the name itself when there is none. */
export function watchReads(files) {
  const reads = new Set();
  class Read extends Map {
    get(name) {
      reads.add(this.has(name) ? name : [...this.keys()].find(k => base(k) === base(name)) ?? String(name));
      return super.get(name);
    }
  }
  return { files: new Read(files), reads };
}

const HDL = /\.(vhdl?|sv|svh|v|vh)$/i;
const C_FILE = /\.(c|h|hh|hpp)$/i;
/** The C files a test bench's DPI may call: all of the project's, when one of its sources imports a C function (#8852). */
export const dpiFiles = (texts, tree) => (texts.some(t => /\bimport\s+"DPI/.test(t)) ? tree.filter(f => C_FILE.test(f) && !/^build\//.test(f)) : []);

/** The files, but its HDL, that the device `n` ({ id, module, firmware }) of the bench uses when it is simulated, of the project's
 *  `files`: its folder's (its test benches not), a program's Library files too; an FPGA's, its drawings not (its HDL is made
 *  from them). */
export function nodeFiles(n, files) {
  const own = `${n.id}/`;
  return files.filter(f => {
    if (/^build\//.test(f) || HDL.test(f)) return false;
    if (f.startsWith(own)) return !f.startsWith(`${own}sim/`) && !(n.module && /\.json$/i.test(f));
    return (!n.module && f.startsWith('lib/') && !/\.json$/i.test(f)) || f === n.firmware;
  });
}

/** The files a Simulate Device or Simulate Bench run of the devices `nodes` uses, of the project's `files`: each device's own
 *  (nodeFiles), an FPGA's module's hierarchy (`used(node)`, usedSources' in its place's library), and `extra`: the bench's file,
 *  its stimulus file. */
export const systemFiles = ({ nodes, files, used, extra = [] }) =>
  [...new Set([...extra.filter(f => files.includes(f)), ...nodes.flatMap(n => [...nodeFiles(n, files), ...(n.module ? used(n) : [])])])].sort();

/** `paths`' hashes, `textOf(path)` a file's text (null: no such file). */
export const hashes = (paths, textOf) => Object.fromEntries([...paths].sort().map(p => [p, textHash(textOf(p))]));

/** A run as it is kept: `failed`, `at` (ps, null: it did not start), `finished`, `sources` and `data` their hashes. */
export const madeRun = ({ failed, at = null, finished = false, sources = {}, data = {}, nodes = null }) =>
  ({ state: failed ? 'err' : 'ok', at, finished: !!finished, sources, ...(nodes ? { nodes } : { data }) });

/** The first file the run `run` used that changed since, or that it would use now and did not (null: none): `now` { used (the
 *  sources it would use now), textOf(path) }. */
export function changedSince(run, { used, textOf }) {
  const was = run.sources ?? {}, data = run.data ?? {};
  return Object.keys(was).find(p => !used.includes(p) || textHash(textOf(p)) !== was[p]) ?? used.find(p => !(p in was))
    ?? Object.keys(data).find(p => textHash(textOf(p)) !== data[p]) ?? null;
}

const timeText = ps => { const [d, u] = [[1e12, 's'], [1e9, 'ms'], [1e6, 'us'], [1e3, 'ns'], [1, 'ps']].find(([x]) => ps >= x) ?? [1e3, 'ns']; return `${+(ps / d).toFixed(3)} ${u}`; };
/** The run's state as its row shows it: 'ok', 'err', or 'stale' when `changed` (changedSince's). */
export const runState = (run, changed = null) => (changed ? 'stale' : run.state);
/** What the mark's tip says of the run. */
export function simTip(run, changed = null) {
  if (changed) return `Out of date: ${changed} changed since its last run`;
  if (run.state === 'err') return run.at == null ? 'Failed: it did not start' : `Failed (run to ${timeText(run.at)})`;
  return run.finished ? `Done: finished at ${timeText(run.at)}, no errors` : `Done: no errors up to ${timeText(run.at)}, not finished`;
}
/** The state in the MCP's words. */
export const STATE_WORD = { ok: 'done', err: 'failed', stale: 'out of date' };
