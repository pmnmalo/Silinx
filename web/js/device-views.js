// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What the rows of an FPGA of a bench of several devices run on the Implementation tab (#11281; the rows:
// web/js/bench-device-reports.js deviceProcesses, a device alone's too), loaded with the first of them: its module's RTL
// schematic, Check Syntax and C model from its own sources; its steps, its Technology Schematic, its timing, its power and its
// implemented design from its own build, build/nodes/<id>/build/ (web/js/bench-implement-ui.js runs it). Each has the
// device `n` ({ id, module, … }: its System's node), found again by its name of then after each wait (`h.id`, web/js/device-follow.js).
import { S } from './app.js';
import { api } from './api.js';
import { EXTRA_STEPS, OPEN_SYNTH, rowId } from './tool-descriptors.js';
import { logError, uiLog } from './console.js';
import { checkSyntax, saveAll, setStatus } from './processes.js';
import { deviceGone, withDevice } from './device-follow.js';
import { projectNodes } from './design-bench.js';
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
// `run(h)` for the device `n`, the files saved first (its bench too, which may rename it); `what`: the process's name, said when the
// device is no longer there
const saved = (n, what, run) => withDevice(n.id, async (h) => { if (await saveAll() && there(h, n, what)) return run(h); });
function there(h, n, what) {
  if (h.id !== null) return true;
  uiLog(deviceGone(`${what} (${n.id})`, n.id), 'err');
  return false;
}
/** The device's build run up to `steps`, named `name`; whether it ended well. */
const build = (h, steps, name = runName(steps)) => runNodeImpl(h.id, steps, name);
// a process of its own, the mark of the device's row `row` its run's (none when it was stopped, or another was running)
async function marked(row, h, run) {
  if (procState.busy) return run();
  setStatus(rowId(row, h.id), 'running');
  let ok = false;
  try { ok = await run(); } finally { if (h.id !== null) setStatus(rowId(row, h.id), ok ? 'ok' : runState.stopRequested ? null : 'err'); }
  return ok;
}
const reportsOf = (h) => api.reports(S.project.name, h.id).catch((e) => ({ available: false, error: e.message }));

/** The runner of the device's flow rows. */
export const flow = async (n) => (steps) => runNodeImpl(n.id, steps, runName(steps));
export const check = (n) => saved(n, 'Check Syntax', (h) => checkSyntax(n.module, false, { device: h.id }));
export const rtl = (n) => saved(n, 'View RTL Schematic', async (h) => (await import('./viewers.js')).openSchematic(n.module, { device: h.id }));
export const cmodel = async (n) => (await import('./c-model.js')).openCModel(n.module, n.id);

/** View Technology Schematic: its own synthesis's netlist, Synthesize run first when there is none up to date. */
export const tech = (n) => saved(n, 'View Technology Schematic', async (h) => {
  let rep = ['ok', 'warn'].includes(deviceStatus({ ...n, id: h.id }, 'synth')) ? await reportsOf(h) : null;
  if (!rep?.files?.netlist) {
    if (!await build(h, FLOW_UP_TO.synth) || !there(h, n, 'View Technology Schematic')) return;
    rep = await reportsOf(h);
  }
  if (rep.error) { logError(`View Technology Schematic: ${rep.error}`); return; }
  await (await import('./netlist-sources.js')).showTechNetlist(rep.module, `${rep.dir}/open/${rep.module}.json`, { device: h.id });
});

/** Generate Post-Place & Route Static Timing: its timing in its Design Summary, an open one following the run (#8929). */
export const timing = (n) => saved(n, EXTRA_STEPS.trce, (h) => marked('trce', h, () => build(h, FLOW_UP_TO.par, EXTRA_STEPS.trce)));

/** Generate Text Power Report: the estimate made, its text opened. */
export const power = (n) => saved(n, EXTRA_STEPS.xpwr, async (h) => {
  if (!await marked('xpwr', h, () => build(h, [...FLOW_UP_TO.par, 'xpwr'])) || !there(h, n, EXTRA_STEPS.xpwr)) return;
  const rep = await reportsOf(h), rel = `${rep.dir}/${rep.module}.pwr`;
  const titled = id => `${rep.module}.pwr (${id})`;
  try { await showTextDoc(titled(h.id), await readBuildFile(rel), { device: h.id, titled }); } catch (e) { logError(`Generate Text Power Report: cannot read ${rel}: ${e.message}`); }
});

/** Back-annotate Pin Locations: the pads its placement chose added to its own constraints file, made when it has none (the bench
 *  told it), for its ports with no LOC. */
export const pins = (n) => saved(n, EXTRA_STEPS.pin2ucf, async (h) => {
  const what = EXTRA_STEPS.pin2ucf;
  if (!await marked('pin2ucf', h, () => build(h, [...FLOW_UP_TO.par, 'pin2ucf'])) || !there(h, n, what)) return;
  // (its file as the bench names it now, where its folder is now)
  const at = () => (there(h, n, what) ? nodeConstraintsIn(projectNodes().find((x) => x.id === h.id) ?? { ...n, id: h.id }, filesState.fileTree || []) : null);
  const rep = await reportsOf(h), file = at();
  if (file === null) return;
  const had = (filesState.fileTree || []).includes(file) ? await api.readFile(S.project.name, file) : '';
  await addPins({ file, had, at, pins: `${rep.dir}/${rep.module}_pins.ucf`, ports: portsOf(n.module, placeLib(h.id)) ?? undefined, tool: 'Silinx toolchain',
    written: (_, to) => recordConstraints(h.id, to, what) });
});

/** View Implemented Design (FPGA): its own routed design, implemented first when there is none. */
export const fpga = (n) => saved(n, 'View Implemented Design (FPGA)', async (h) => {
  const run = (steps) => marked('fpgaview', h, () => build(h, steps));
  await (await import('./impl-views.js')).openFpgaView(n.module, { device: h.id, now: () => (there(h, n, 'View Implemented Design (FPGA)') ? h.id : null), run, par: deviceStatus({ ...n, id: h.id }, 'par') });
});
