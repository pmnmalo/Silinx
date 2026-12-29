// A System built by its plan, from the interface (#5489, roadmap #5479's phase 2): the System row's Build Plan (each
// node's build, image, programmer and state, one line a node, the FPGA nodes first: GET /projects/:p/build-plan) and
// Build All (the nodes not up to date built in that order: POST /projects/:p/build with { node: '*' },
// server/bench-build-all.js), and Connected Boards (the boards matched to the nodes by their USB id, #5489's part 2),
// their lines in the console as a run of their own, Silinx's own in the interface's language, the toolchains' as they
// wrote them (#9265). The browser edition plans and builds them in the page, by the same calls (#7988: web/js/api-local-build.js).
import { S } from './app.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { saveAll } from './processes.js';
import { refreshSystem } from './bench-firmware-ui.js';
import { ownBuildLines, planLines } from '/core/bench-plan.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

/** The System's build plan said in the console. */
export async function runBuildPlan() {
  const name = 'Build Plan';
  // (the sources as the editors show them: saved first, so that the plan reads them)
  if (!await saveAll()) return false;
  const R = startRun({ process: name, source: 'impl' });
  try {
    const plan = await api.buildPlan(S.project.name);
    const lines = planLines(plan);
    for (const l of lines.length ? lines : ['The bench has no FPGA or microcontroller to build.']) R.log(l, '', { draw: appText });
    R.log(`\nProcess "${name}" completed successfully`, 'ok');
    return true;
  } catch (e) {
    R.log(`Process "${name}" failed: ${e.message}`, 'err');
    return false;
  }
}

/** The connected boards matched to the System's nodes by their USB id, said in the console (#5489's part 2: GET
 *  /projects/:p/boards, server/usb-devices.js): each device, then each node's board, or why it has none. */
export async function runConnectedBoards() {
  const name = 'Connected Boards';
  if (api.standalone) { logError(`${name}: the local server lists the boards connected to its computer (the browser edition sees only a board it was given, when it programs it)`); return false; }
  if (!await saveAll()) return false;
  const R = startRun({ process: name, source: 'impl' });
  try {
    const r = await api.connectedBoards(S.project.name);
    for (const l of r.lines) R.log(l, cls(l), { draw: appText });   // (Silinx's own, every one, #10298)
    const missing = r.nodes.filter(n => !n.device).length;
    R.log(`\nProcess "${name}" completed successfully${missing ? ` with ${missing} warning(s)` : ''}`, 'ok');
    return true;
  } catch (e) {
    R.log(`Process "${name}" failed: ${e.message}`, 'err');
    return false;
  }
}

/** Every node of the System not up to date built (`node`: one node's id, built whatever its state), its document `file`;
 *  whether it ended well. One run at a time, as an implementation. */
export async function runBuildAll(file, node = '*') {
  const name = node === '*' ? 'Build All' : `Build (${node})`;
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (!await saveAll()) return false;
  procState.busy = true;
  await (await import('./library-used-ui.js')).listUsedLibrary(node === '*' ? null : [node]);   // (#11288)
  const R = startRun({ process: name, source: 'impl' });
  let ok = false;
  try {
    const { job } = await api.buildSystem(S.project.name, node);
    runState.currentJob = job;
    runState.stopRequested = false;
    const own = ownBuildLines();
    const res = await followJob(job, line => R.log(line, cls(line), own(line) ? { draw: appText } : {}));
    if (runState.stopRequested) { R.stopped(); return false; }
    ok = res.status === 'ok';
    if (ok) R.log(`\nProcess "${name}" completed successfully`, 'ok');
    else R.failed(res.error);
    return ok;
  } catch (e) {
    R.log(`Process "${name}" failed: ${e.message}`, 'err');
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    // (the devices' marks of before: their builds' reports' now, #11281)
    (await import('./bench-implement-tree.js')).deviceRan(node, ok);
    // (a firmware made: a file of the project, the System's firmware set when it had none)
    await refreshSystem(file);
  }
}
