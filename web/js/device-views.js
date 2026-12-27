// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the rows of an FPGA of a bench of several devices run on the Implementation tab (#11281; the rows:
// web/js/bench-device-reports.js deviceProcesses, a device alone's too), loaded with the first of them: its module's RTL
// schematic, Check Syntax and C model from its own sources; its steps, its Technology Schematic, its timing, its power and its
// implemented design from its own build, build/nodes/<id>/build/ (web/js/bench-implement-ui.js runs it). Each has the
// device `n` ({ id, module, … }: its System's node).
import { S } from './app.js';
import { api } from './api.js';
import { EXTRA_STEPS, OPEN_SYNTH, rowId } from './tool-descriptors.js';
import { logError } from './console.js';
import { checkSyntax, saveAll, setStatus } from './processes.js';
import { FLOW_UP_TO, addPins, readBuildFile, showTextDoc } from './implement.js';
import { deviceStatus } from './bench-implement-tree.js';
import { runNodeImpl } from './bench-implement-ui.js';
import { procState } from './state-proc.js';
import { runState } from './state-run.js';
import { filesState } from './state-files.js';
import { placeLib } from './place-modules.js';
import { portsOf, recordConstraints } from './bench-constraints-ui.js';
import { nodeConstraintsIn } from '/core/bench-constraints.js';

/** The process a run of `steps` is said as in the console, as a device alone's. */
const runName = (steps) => { const extra = [...steps].reverse().find((s) => EXTRA_STEPS[s] && s !== 'trce'); return extra ? EXTRA_STEPS[extra] : steps.includes('bitgen') ? 'Generate Programming File' : steps.includes('translate') ? 'Implement Design' : OPEN_SYNTH; };
/** The device's build run up to `steps` (its files saved first), named `name`; whether it ended well. */
async function build(n, steps, name = runName(steps)) { return await saveAll() ? runNodeImpl(n.id, steps, name) : false; }
// a process of its own, its row's mark `id` its run's (none when it was stopped, or another was running)
async function marked(id, run) {
  if (procState.busy) return run();
  setStatus(id, 'running');
  let ok = false;
  try { ok = await run(); } finally { setStatus(id, ok ? 'ok' : runState.stopRequested ? null : 'err'); }
  return ok;
}
const reportsOf = (n) => api.reports(S.project.name, n.id).catch((e) => ({ available: false, error: e.message }));

/** The runner of the device's flow rows. */
export const flow = async (n) => (steps) => build(n, steps);
export const check = (n) => checkSyntax(n.module, false, { device: n.id });
export const rtl = async (n) => (await import('./viewers.js')).openSchematic(n.module, { device: n.id });
export const cmodel = async (n) => (await import('./c-model.js')).openCModel(n.module, n.id);

/** View Technology Schematic: its own synthesis's netlist, Synthesize run first when there is none up to date. */
export async function tech(n) {
  let rep = ['ok', 'warn'].includes(deviceStatus(n, 'synth')) ? await reportsOf(n) : null;
  if (!rep?.files?.netlist) {
    if (!await build(n, FLOW_UP_TO.synth)) return;
    rep = await reportsOf(n);
  }
  if (rep.error) { logError(`View Technology Schematic: ${rep.error}`); return; }
  await (await import('./netlist-sources.js')).showTechNetlist(rep.module, `${rep.dir}/open/${rep.module}.json`, { device: n.id });
}

/** Generate Post-Place & Route Static Timing: its timing in its Design Summary, an open one following the run (#8929). */
export async function timing(n) {
  await marked(rowId('trce', n.id), () => build(n, FLOW_UP_TO.par, EXTRA_STEPS.trce));
}

/** Generate Text Power Report: the estimate made, its text opened. */
export async function power(n) {
  if (!await marked(rowId('xpwr', n.id), () => build(n, [...FLOW_UP_TO.par, 'xpwr']))) return;
  const rep = await reportsOf(n), rel = `${rep.dir}/${rep.module}.pwr`;
  try { await showTextDoc(`${rep.module}.pwr (${n.id})`, await readBuildFile(rel)); } catch (e) { logError(`Generate Text Power Report: cannot read ${rel}: ${e.message}`); }
}

/** Back-annotate Pin Locations: the pads its placement chose added to its own constraints file, made when it has none (the bench
 *  told it), for its ports with no LOC. */
export async function pins(n) {
  if (!await marked(rowId('pin2ucf', n.id), () => build(n, [...FLOW_UP_TO.par, 'pin2ucf']))) return;
  const rep = await reportsOf(n), file = nodeConstraintsIn(n, filesState.fileTree || []);
  const had = (filesState.fileTree || []).includes(file) ? await api.readFile(S.project.name, file) : '';
  await addPins({ file, had, pins: `${rep.dir}/${rep.module}_pins.ucf`, ports: portsOf(n.module, placeLib(n.id)) ?? undefined, tool: 'Silinx toolchain',
    written: () => recordConstraints(n.id, file, EXTRA_STEPS.pin2ucf) });
}

/** View Implemented Design (FPGA): its own routed design, implemented first when there is none. */
export async function fpga(n) {
  const run = (steps) => marked(rowId('fpgaview', n.id), () => build(n, steps));
  await (await import('./impl-views.js')).openFpgaView(n.module, { device: n.id, run, par: deviceStatus(n, 'par') });
}
