// A System's FPGA node implemented on its own board, from the interface (#5446, roadmap #4695's phase 3): its node's row's
// Synthesize, Implement Design and Generate Programming File, and the System's row's Implement Bench (every FPGA node,
// one after another): the local server's job (server/bench-implement.js, POST /projects/:p/implement with { node }),
// its lines in the console as a run of its own; the browser edition's in the page, the same call (web/js/api-local-device.js, #7984).
import { S } from './app.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun, uiLog } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { ownBuildLines } from '/core/bench-plan.js';
import { shownSystem } from './design-bench.js';
import { stepTracker } from './implement.js';
import { checkSyntax, saveAll, setStatus } from './processes.js';
import { rowId } from './tool-descriptors.js';
import { deviceRan, deviceRunning } from './bench-implement-tree.js';
import { deviceGone, withDevice } from './device-follow.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

// the device `node`'s Check Syntax its run `what` starts with, as a device alone's (#11281): its top's hierarchy, of the files its
// build reads; whether the run goes on, `warned` when it has said the design's warnings, the build's log then not (#11158). (A Zynq
// with no module of its own: its files saved alone, #9657.)
async function checkedFirst(node, what) {
  const mod = shownSystem()?.system?.nodes.find(n => n.id === node)?.module;
  if (!mod) return { on: await saveAll(), warned: false };
  if (await checkSyntax(mod, false, { hierarchy: true, device: node, own: true })) return { on: true, warned: true };
  setStatus(rowId('synth', node), 'err');
  uiLog(`Process "${what}" stopped: Check Syntax found errors (see the Errors tab).`, 'err');
  return { on: false, warned: false };
}

/** The node `node` (its id, or '*' every FPGA node) implemented up to `steps`, its process named `name`; whether it ended
 *  well. One run at a time, as the project's own implementation. A device renamed by the save it starts with is built under its new
 *  name (#11511). */
export async function runNodeImpl(node, steps, name) {
  if (node === '*') return implement({ id: node }, steps, name);
  return withDevice(node, async h => {
    if (!await saveAll()) return false;
    if (h.id !== null) return implement(h, steps, name);
    uiLog(deviceGone(`${name} (${node})`, node), 'err');
    return false;
  });
}

// `h`: the device ({ id }: its name now, web/js/device-follow.js withDevice), or every one ('*')
async function implement(h, steps, name) {
  const node = h.id;
  if (procState.busy) { logError('An implementation is already running (use Stop to cancel it)'); return false; }
  procState.busy = true;
  const what = node === '*' ? name : `${name} (${node})`;
  let first = { on: true, warned: false };
  try {
    if (await saveAll()) await (await import('./library-used-ui.js')).listUsedLibrary(node === '*' ? null : [node]);   // (#11288)
    if (node !== '*') first = await checkedFirst(node, what);
  } catch (e) { procState.busy = false; throw e; }
  if (!first.on) { procState.busy = false; return false; }
  // (renamed or taken off while its syntax was checked, by another program: asked for again)
  if (h.id !== node) { procState.busy = false; if (h.id !== null) return implement(h, steps, name); uiLog(deviceGone(what, node), 'err'); return false; }
  const R = startRun({ process: what, source: 'impl' });
  // (its steps' marks as a device alone's, #11281; of every device, one after another, the plan's and the reports' once done)
  let track = null, ok = false;
  try {
    const { job } = await api.implement(S.project.name, { steps, node, ...(first.warned && { checked: true }) });
    runState.currentJob = job;
    runState.stopRequested = false;
    // (Silinx's own lines in the interface's language, the toolchain's as it wrote them, #10298)
    const own = ownBuildLines(node === '*' ? (shownSystem()?.system?.nodes ?? []).map(n => n.id) : [node]);
    const said = line => R.log(line, cls(line), own(line) ? { draw: appText } : {});
    if (node !== '*') { deviceRunning(node); track = stepTracker(steps, said, { at: id => rowId(id, h.id) }); }
    const res = await followJob(job, track ? track.line : said);
    if (runState.stopRequested) { R.stopped(); return false; }
    track?.end(res.status === 'ok');
    if (res.status === 'ok') { ok = true; R.log(`\nProcess "${what}" completed successfully`, 'ok'); return true; }
    R.failed(res.error);
    return false;
  } catch (e) {
    R.log(`Process "${what}" failed: ${e.message}`, 'err');
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    // (its node's build plan changed: the Implement tree's marks, #5581)
    if (h.id !== null) deviceRan(h.id, ok, runState.stopRequested);
    // (its Design Summary, when open, read again, #5632)
    if (node !== '*') (await import('./app.js')).findDoc(`summary:${h.id}`)?.refresh?.();
  }
}
