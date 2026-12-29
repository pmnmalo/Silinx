// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The state of each test bench's last run, and of Simulate Device's and Simulate Bench's (#11307), the MCP server's side: its
// `simulate` keeps its run in build/simulation.json as the interface does (web/js/sim-status.js), project_info tells each
// one's state as the Simulation tab marks it (core/sim-status.js).
import * as P from './projects.js';
import { benchIds, viewSourcesOf } from './mcp-util.js';
import { benchTexts } from './bench-texts.js';
import { compileForList } from '../core/uvm-outline.js';
import { placeSources } from '../core/device-sources.js';
import { projectDeviceInfo } from '../core/project-device-info.js';
import { benchFileOf, runnableNodes } from '../core/bench-doc.js';
import { isCircuit } from '../core/circuit.js';
import { useProjectParts } from '../core/circuit-kicad.js';
import { deviceDir } from '../core/import-source.js';
import { noDevice } from '../core/project-devices.js';
import { simulateSettingsOf } from '../core/bench-alone.js';
import { BENCH_RUN, benchOwner, simKey } from '../core/sim-hierarchy.js';
import { runFailed } from '../core/bench-verdict.js';
import { SIM_STATUS_FILE, STATE_WORD, benchModules, changedSince, dpiFiles, hashes, madeRun, readSimStatus, runState, simStatusText, simTip, systemFiles, usedSources } from '../core/sim-status.js';

const kept = async name => readSimStatus(await P.readFile(name, SIM_STATUS_FILE).catch(() => ''));
async function keep(name, key, run) {
  try { await P.writeFile(name, SIM_STATUS_FILE, simStatusText({ ...await kept(name), [key]: madeRun(run) })); } catch { /* best effort: a mark, not the run's result */ }
}

// the project as the runs' files are asked of it: { owner(file), used(place, module, file), nodes(), system(ids), textOf(paths) }
async function projectOf(name, pj, { sources = null } = {}) {
  const ids = await benchIds(name, pj), files = (await P.fileTree(name)).filter(f => !/^build\//.test(f));
  const srcs = (await viewSourcesOf(name, pj, true, null, { list: true, sources })).filter(s => s.lang === 'vhdl' || s.lang === 'verilog');
  const libs = new Map(), libOf = place => {
    const at = place && ids.length ? place : '';
    if (!libs.has(at)) libs.set(at, compileForList(at ? placeSources(srcs, at, ids) : srcs));
    return libs.get(at);
  };
  const alone = ids.length || noDevice(pj) ? null : deviceDir(pj) ?? '';
  const used = (place, module, file) => usedSources(libOf(place), module, srcs, file);
  let devices = null, parts = null;   // (the bench's, its parts' definitions, read once)
  return { srcs, files, used, owner: file => benchOwner(file, ids.length ? ids : alone ? [alone] : [], { alone: alone === '' ? '' : null }),
    async nodes() { return (devices ??= projectDeviceInfo(pj, { files, texts: await benchTexts(name, files, benchFileOf(files)) }).nodes); },
    async system(nodeIds) {
      const bench = benchFileOf(files), nodes = await this.nodes(), ran = runnableNodes({ nodes }), all = nodes.filter(n => ran.includes(n.id));
      return systemFiles({ nodes: all.filter(n => nodeIds.includes(n.id)), all, chips: bench ? benchModules(await P.readFile(name, bench)) : [], files, extra: [bench, simulateSettingsOf(pj, { nodes }).stimulus].filter(Boolean), used });
    },
    async textOf(paths) {
      // (a circuit's document, not the HDL made of it; its connections are its parts' pins', core/sim-status.js circuitReads)
      if (paths.some(isCircuit)) await (parts ??= useProjectParts(P, name));
      const texts = new Map(srcs.filter(s => !isCircuit(s.path)).map(s => [s.path, s.text]));
      for (const p of new Set(paths)) if (!texts.has(p)) await P.readFile(name, p).then(t => texts.set(p, t), () => {});
      return p => texts.get(p);
    } };
}

/** The run of the test bench `module` (its file `file`) kept: `log` and `finished` the simulator's, `at` the time it reached (ps; null: it did
 *  not start), `reads` and `files` the data files it read and their texts (core/sim-status.js watchReads). A design module's: none. */
export async function noteBenchRun(name, module, { file, log = [], finished = null, failed = null, at = null, ended = !!finished, reads = [], files = new Map() }) {
  const pj = await P.readProject(name);
  if ((pj.files || []).find(f => f.path === file)?.role !== 'sim') return;
  const p = await projectOf(name, pj), place = p.owner(file), used = p.used(place, module, file);
  const dpi = at == null ? [] : dpiFiles(p.srcs.filter(s => used.includes(s.path)).map(s => s.text), p.files);
  await keep(name, simKey(place, module), { failed: failed ?? runFailed(log, finished), at, finished: ended,
    sources: hashes(used, await p.textOf(used)), data: hashes([...reads, ...dpi].filter(f => !used.includes(f)), f => files.get(f)) });
}

/** The run of Simulate Device or Simulate Bench kept: `only` the devices named (null: Simulate Bench's), `sys` the bench run, `alone` a
 *  device alone on its bench. */
export async function noteSystemRun(name, { only, ids, sys, alone = false, errors = 0, at = null, finished = false, failed = errors > 0 }) {
  const ran = ids ?? runnableNodes(sys), key = only || alone ? simKey(ran[0]) : BENCH_RUN;
  const p = await projectOf(name, await P.readProject(name)), used = await p.system(ran);
  await keep(name, key, { failed, at, finished, sources: hashes(used, await p.textOf(used)), nodes: ran });
}

/** Each kept run's state as the Simulation tab marks it, of the rows it has now (a device renamed or taken off the bench, a test bench
 *  gone: its run is not told): { key: { state: 'done' | 'failed' | 'out of date', says } }. */
export async function simStates(name, pj, { sources = null } = {}) {
  const runs = Object.entries(await kept(name));
  if (!runs.length) return {};
  try {
    const p = await projectOf(name, pj, { sources }), out = {};
    const files = new Map((pj.files || []).filter(f => f.role === 'sim').map(f => [f.path, p.owner(f.path)]));
    const onBench = new Set([BENCH_RUN, ...runnableNodes({ nodes: await p.nodes() })]);
    for (const [key, run] of runs) {
      let used;
      if (!key.includes('/')) {
        if (!onBench.has(key) || !run.nodes) continue;
        used = await p.system(run.nodes);
      } else {
        const i = key.indexOf('/'), place = key.slice(0, i), module = key.slice(i + 1), file = benchFile(p, files, place, module);
        if (!file) continue;   // (its test bench gone)
        used = p.used(place, module, file);
      }
      const changed = changedSince(run, { used, textOf: await p.textOf([...used, ...Object.keys(run.sources ?? {}), ...Object.keys(run.data ?? {})]) });
      out[key] = { state: STATE_WORD[runState(run, changed)], says: simTip(run, changed) };
    }
    return out;
  } catch { return {}; }
}
// the file of the test bench `module` of the place `place`, or undefined
const benchFile = (p, files, place, module) => compileForList(p.srcs.filter(s => files.get(s.path) === place)).modules.get(module.toLowerCase())?.file;

/** project_info's: each test bench of `benches` (ownedSimBenches') with its last run's `state`, its place's; the lines of the devices' and the
 *  bench's runs. */
export function withStates(benches, states, whose) {
  return benches.map(b => { const s = states[simKey(whose(b), b.name)]; return s ? { ...b, state: s.state } : b; });
}
export const deviceRunLines = states => Object.entries(states).filter(([k]) => !k.includes('/')).map(([k, s]) => `  ${k === BENCH_RUN ? 'Simulate Bench' : `Simulate Device (${k})`}: ${s.says}`);
