// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The Simulation tab's marks (#11307): each test bench's last run, by its place and its name, and Simulate Device's and
// Simulate Bench's (core/sim-status.js: what a run is, when it is out of date), in state-proc.js's `sims`, drawn by
// web/js/bench-simulate-ui.js's rows. A run marks its row running, then done or failed; one the user stops (Break, Pause, a
// breakpoint, its window closed) leaves the mark there was before, unless it had already reported an error. Kept in
// build/simulation.json, which the MCP's simulate writes too; the design changed: each run's files compared again. Loaded
// once a project is open.
import { api } from './api.js';
import { S } from './app.js';
import { procState } from './state-proc.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { renderProcesses } from './processes.js';
import { moduleAt, placeLib } from './place-modules.js';
import { simOwner } from './bench-simulate-ui.js';
import { projectNodes, shownSystem } from './design-bench.js';
import { isCircuit } from '/core/circuit.js';
import { runnableNodes } from '/core/bench-doc.js';
import { simulateSettingsOf } from '/core/bench-alone.js';
import { BENCH_RUN, simKey } from '/core/sim-hierarchy.js';
import { runFailures } from '/core/bench-verdict.js';
import { SIM_STATUS_FILE, benchModules, changedSince, dpiFiles, hashes, madeRun, nodeFiles, readSimStatus, runState, simStatusText, simTip, systemFiles, usedSources, watchReads } from '/core/sim-status.js';

let runs = {}, project = null, seq = 0;   // the project's kept runs, by key; its name; the last comparison asked
const active = new Map();   // key -> the run going on (or its window open): the last one begun of its row

const isHdl = s => s.lang === 'vhdl' || s.lang === 'verilog';
const show = (key, mark) => { if (mark) procState.sims[key] = mark; else delete procState.sims[key]; };

// the texts of `paths` as the project has them now (its HDL as the design reads it, any other file read, a circuit's document too, not the
// HDL made of it): textOf(path)
async function textsOf(paths) {
  const name = S.project.name, texts = new Map(designState.sources.filter(s => isHdl(s) && !isCircuit(s.path)).map(s => [s.path, s.text]));
  await Promise.all([...new Set(paths)].filter(p => !texts.has(p)).map(async p => {
    try { const t = await api.readFile(name, p, { ifAny: true }); if (t !== null) texts.set(p, t); } catch { /* not read */ }
  }));
  return p => texts.get(p);
}
// the sources the test bench `name` of the file `file` uses, its place's
const benchSources = (name, file) => usedSources(placeLib(simOwner(file) || null), name, designState.sources.filter(isHdl), file);
// the files a run of the bench's devices `ids` uses
function deviceFiles(ids) {
  const s = shownSystem(), hdl = designState.sources.filter(isHdl);
  const all = projectNodes().filter(n => runnableNodes({ nodes: [n] }).length);
  return systemFiles({ nodes: all.filter(n => ids.includes(n.id)), all, chips: benchModules(designState.viewTexts?.[s?.file]), files: filesState.fileTree || [], extra: [s?.file, s?.system && simulateSettingsOf(S.project, s.system).stimulus].filter(Boolean),
    used: (place, module) => usedSources(placeLib(place), module, hdl) });
}

// each kept run's mark again: its files compared with the project's now
async function compare() {
  const mine = ++seq, name = S.project?.name;
  if (!name || name !== project || !designState.lib) return;
  const benches = new Map(designState.sources.filter(s => s.role === 'sim').map(s => [s.path, s]));
  const now = Object.entries(runs).map(([key, run]) => {
    if (run.nodes) return { key, run, used: deviceFiles(run.nodes) };
    const [place, module] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)], m = moduleAt(module, place || null);
    return m && benches.has(m.file) && simOwner(m.file) === place ? { key, run, used: benchSources(m.name, m.file) } : null;   // (its test bench gone: no row)
  }).filter(Boolean);
  const textOf = await textsOf(now.flatMap(({ run, used }) => [...used, ...Object.keys(run.sources ?? {}), ...Object.keys(run.data ?? {})]));
  if (mine !== seq || S.project?.name !== name) return;
  const before = JSON.stringify(procState.sims);
  for (const { key, run, used } of now) {
    if (runs[key] !== run || active.get(key)?.running) continue;
    const changed = changedSince(run, { used, textOf });
    show(key, { state: runState(run, changed), tip: simTip(run, changed) });
  }
  if (JSON.stringify(procState.sims) !== before) renderProcesses();
}

// the runs kept in the project's file: none before its first (#11496: asked as a file that may not be there)
const keptRuns = async name => readSimStatus(await api.readFile(name, SIM_STATUS_FILE, { ifAny: true }).catch(() => null));
/** The open project's runs read from build/simulation.json, their marks drawn. */
export async function loadSimStatus() {
  const name = S.project?.name;
  if (!name) return;
  if (name !== project) { project = name; runs = {}; active.clear(); }
  const kept = await keptRuns(name);
  if (S.project?.name !== name || project !== name) return;
  runs = kept;
  await compare();
}
addEventListener('silinx:design-changed', () => { compare().catch(() => {}); });

// the run `run` of `key` kept, in the file too (as it is now: the MCP server's own runs stay); a project followed, or read only: here alone
let writing = Promise.resolve();
function keep(key, run) {
  const name = project;
  runs = { ...runs, [key]: run };
  return (writing = writing.then(async () => {
    try {
      const kept = await keptRuns(name);
      await api.writeFile(name, SIM_STATUS_FILE, simStatusText({ ...kept, [key]: run }));
    } catch { /* best effort, as the processes' marks */ }
  }));
}

// a run of the row `key` begun, its mark running: its next one's until another is begun
function begin(key) {
  if (S.project.name !== project) { project = S.project.name; runs = {}; active.clear(); }
  const name = project;
  const run = { running: false, taken: false,
    current: () => active.get(key) === run && S.project?.name === name,
    start() { if (run.current()) { run.running = true; show(key, { state: 'running', tip: null }); renderProcesses(); } },
    /** Ended by the user: the mark there was before. */
    left() { if (!run.running) return; run.running = false; if (run.current()) { show(key, null); renderProcesses(); compare().catch(() => {}); } },
    /** Ended: `r` madeRun's. */
    async made(r) {
      run.running = false;
      if (!run.current()) return;
      const kept = madeRun(r);
      show(key, { state: runState(kept), tip: simTip(kept) });
      renderProcesses();
      await keep(key, kept);
      await compare();
    } };
  active.set(key, run);
  run.start();
  return run;
}

/**
 * A run of the test bench `mod` of the place `device` (null: its name says which) begun by Simulate Behavioral Model, or null (a
 * design module: it has no row). read(): its sources as they are now; failed(): it does not compile, or did not start; files(map): the
 * simulator's files, those it reads noted; opened(sim): its window's, whose runs mark it: { onRunStart, onRunEnd, closed }; left():
 * given up before its window opened.
 */
export function beginBench(mod, device = null) {
  const m = moduleAt(mod, device), src = m && designState.sources.find(s => s.path === m.file);
  if (!m || src?.role !== 'sim') return null;
  const run = begin(simKey(simOwner(m.file), m.name));
  let sources = null, reads = new Set(), dpi = [], texts = () => undefined;
  const read = async () => {
    const used = benchSources(m.name, m.file);
    dpi = dpiFiles(designState.sources.filter(s => used.includes(s.path)).map(s => s.text), filesState.fileTree || []);
    const textOf = await textsOf(used);
    sources = hashes(used, textOf);
  };
  return { read, left: () => { if (!run.taken) run.left(); },
    async failed() { run.taken = true; await read(); await run.made({ failed: true, sources }); },
    files(map) { const w = watchReads(map); reads = w.reads; texts = p => map.get(p); return w.files; },
    opened(sim) {
      run.taken = true;
      // (its failures as they come: the simulator's log keeps the last lines alone; a new log: started again)
      let log = sim.log, failures = 0;
      const said = sim.onLog;
      sim.onLog = e => { if (sim.log !== log) { log = sim.log; failures = 0; } failures += runFailures([e]).length; said?.(e); };
      return { onRunStart: () => run.start(), closed: () => run.left(),
        onRunEnd({ broke, threw } = {}) {
          if (!run.running) return;
          if (sim.log !== log) { log = sim.log; failures = 0; }
          const failed = threw || failures > 0 || sim.finished === 'error' || sim.finished === 'failure';
          if (broke && !failed && !sim.finished) { run.left(); return; }
          run.made({ failed, at: sim.now, finished: sim.finished || (sim.nextEventTime() == null && !sim.active.length && !sim.nbaQ.length), sources, data: hashes([...reads, ...dpi].filter(p => !(p in sources)), texts) }).catch(() => {});
        } };
    } };
}

/** A run of Simulate Device (`key` the device's id) or Simulate Bench (BENCH_RUN) of the devices `ids` begun: read(), failed(), left() as
 *  beginBench's; opened(): its view's onRunStart, onRunEnd({ errors, at, ended, finished, threw }) and closed. */
export function beginSystem(key, ids) {
  const run = begin(key);
  let sources = {};
  const read = async () => { const used = deviceFiles(ids); sources = hashes(used, await textsOf(used)); };
  return { read, left: () => { if (!run.taken) run.left(); },
    async failed() { run.taken = true; await read(); await run.made({ failed: true, sources, nodes: ids }); },
    opened() {
      run.taken = true;
      return { onRunStart: () => run.start(), closed: () => run.left(),
        onRunEnd({ errors, at, ended, finished, threw }) {
          if (!run.running) return;
          const failed = threw || errors > 0;
          if (!ended && !failed) { run.left(); return; }
          run.made({ failed, at, finished, sources, nodes: ids }).catch(() => {});
        } };
    } };
}
export { BENCH_RUN };
