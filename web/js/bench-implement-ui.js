// A System's FPGA node implemented on its own board, from the interface (#5446, roadmap #4695's phase 3): its node's row's
// Synthesize, Implement Design and Generate Programming File, and the System's row's Implement Bench (every FPGA node,
// one after another): the local server's job (server/bench-implement.js, POST /projects/:p/implement with { node }),
// its lines in the console as a run of its own; the browser edition's in the page, the same call (web/js/api-local-device.js, #7984).
import { S } from './app.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { ownBuildLines } from '/core/bench-plan.js';
import { shownSystem } from './design-bench.js';
import { stepTracker } from './implement.js';
import { rowId } from './tool-descriptors.js';
import { deviceRan, deviceRunning } from './bench-implement-tree.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

/** The node `node` (its id, or '*' every FPGA node) implemented up to `steps`, its process named `name`; whether it ended
 *  well. One run at a time, as the project's own implementation. */
export async function runNodeImpl(node, steps, name) {
  if (procState.busy) { logError('An implementation is already running (use Stop to cancel it)'); return false; }
  procState.busy = true;
  const what = node === '*' ? name : `${name} (${node})`;
  const R = startRun({ process: what, source: 'impl' });
  // (its steps' marks as a device alone's, #11281; of every device, one after another, the plan's and the reports' once done)
  let track = null, ok = false;
  try {
    const { job } = await api.implement(S.project.name, { steps, node });
    runState.currentJob = job;
    runState.stopRequested = false;
    // (Silinx's own lines in the interface's language, the toolchain's as it wrote them, #10298)
    const own = ownBuildLines(node === '*' ? (shownSystem()?.system?.nodes ?? []).map(n => n.id) : [node]);
    const said = line => R.log(line, cls(line), own(line) ? { draw: appText } : {});
    if (node !== '*') { deviceRunning(node); track = stepTracker(steps, said, { at: id => rowId(id, node) }); }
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
    deviceRan(node, ok, runState.stopRequested);
    // (its Design Summary, when open, read again, #5632)
    if (node !== '*') (await import('./app.js')).findDoc(`summary:${node}`)?.refresh?.();
  }
}
