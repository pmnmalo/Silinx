// A System's Arduino node's firmware compiled, from the interface (#5503, roadmap #4695's phase 5), a PIC24's (XC16,
// #5482), a Python node's program checked (#6542): its node's Implement's Build, the local server's job (server/avr-compile.js: Silinx's avr-gcc or the
// arduino-cli config.json names; server/xc16-compile.js, XC16: POST /projects/:p/firmware with
// { node }), its errors and warnings in the console as a run of its own, by file and line; its .hex in the node's folder,
// the node's firmware, which Emulate Bench runs. The browser edition builds an Arduino's program itself: its .asm by
// Silinx's AVR assembler (#5933), its sketch by Arduino's avr-gcc in WebAssembly (#5934), as the server does; an STM32's
// C by clang-arm in WebAssembly (#6647); a PIC24's C by Silinx's XC16 in WebAssembly (#7813); a Python node's it checks itself (core/python-build.js). A build says its memory report
// (core/mcu-memory.js, #6542), in the console and in build/nodes/<id>/memory.txt (View Memory Report's).
import { S } from './app.js';
import { api, followJob } from './api.js';
import { appText, logError, startRun } from './console.js';
import { t } from './i18n.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { saveAll } from './processes.js';
import { reloadProject } from './project.js';
import { readBenchModel } from '/core/bench-doc.js';
import { ownBuildLines } from '/core/bench-plan.js';
import { buildDeviceProgram, nodeProgramOf } from './bench-firmware-build.js';
import { filesState } from './state-files.js';

const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

// the run of the device `id`'s Build named `process` (#9463): Silinx's own lines drawn in the interface's language, a
// compiler's as it wrote them (log); an error of the build's, its reason too (fail)
function buildRun(process, id) {
  const R = startRun({ process, source: 'impl' }), own = ownBuildLines([id]);
  return {
    log: (line, c = cls(line), opts = {}) => R.log(line, c, own(line) ? { draw: appText, ...opts } : opts),
    fail: reason => R.log(`ERROR: ${id}: ${reason}`, 'err', { draw: line => { const said = appText(line); return said === line ? `ERROR: ${id}: ${t(reason)}` : said; } }),
    failed: R.failed, stopped: R.stopped,
  };
}

/** The firmware of the node `node` (its id, its board `board`) compiled, its System document `file`; whether it ended
 *  well. One run at a time, as an implementation. `reopen` false: its open document not opened again (the bench whose Try
 *  it builds it first, #7787: its editor kept, trying it). */
export async function runNodeFirmware(node, file, board = null, { reopen = true } = {}) {
  const name = 'Build';
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  await (await import('./drawing-check.js')).drawingsBeforeFlow();   // (its drawings' missing code made first, #7708)
  if (api.standalone) {
    // (an Arduino's assembly program assembled here, #5933: Silinx's AVR assembler, as the local server does)
    // (and its sketch built here, #5934: Arduino's avr-gcc in WebAssembly, web/js/avr-gcc-browser.js)
    // (a PIC24's assembly program here too, #5932: silinx-pic24's assembler; its C Silinx's XC16's, #7813)
    const own = await browserProgram(node, file);
    if (own?.error) { logError(`${name}: ${own.error}`); return false; }
    if (own) return buildHere(own.node, file, { reopen });
    logError(`${name}: the device has no sketch (an .ino) nor assembly program (an .asm) in its folder ${node}/: write one, or give the device a .hex made elsewhere`);
    return false;
  }
  // (the sketch as the editor shows it: saved first)
  if (!await saveAll()) return false;
  procState.busy = true;
  const what = `${name} (${node})`;   // (Implement's Build, #6542: Compile Firmware before)
  const R = buildRun(what, node);
  let ok = false;
  try {
    const { job } = await api.firmware(S.project.name, node);
    runState.currentJob = job;
    runState.stopRequested = false;
    const res = await followJob(job, line => R.log(line));
    if (runState.stopRequested) { R.stopped(); return false; }
    ok = res.status === 'ok';
    if (ok) R.log(`\nProcess "${what}" completed successfully`, 'ok');
    else R.failed(res.error);
    return ok;
  } catch (e) {
    failedRun(R, what, e);
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    // (its .hex a file of the project now, and the System's firmware set when it had none: the open System read again)
    if (ok) await refreshSystem(file, { reopen });
  }
}

// a Build that could not run (its request refused, its tools not found): why, an ERROR line of the run and an entry of its
// Errors tab (#7946: a run's result, "Process … failed: …", is none, and a run before Try it or Emulate said only that
// the firmware did not build), then its result
function failedRun(R, what, e) {
  R.fail(e.message);
  R.log(`\nProcess "${what}" failed`, 'err');
}

// the node `id` of the System `file` and its program in the browser edition (web/js/bench-firmware-build.js nodeProgramOf's):
// { node }, { error }, or null (none)
async function browserProgram(id, file) {
  const sys = readBenchModel(await api.readFile(S.project.name, file).catch(() => ''), { path: file, project: S.project.name }).system;
  const node = sys?.nodes?.find(n => n.id === id);
  const p = node && nodeProgramOf(node, filesState.diskTree || []);
  return p ? { node, error: p.error } : null;
}

// the program built in the page (web/js/bench-firmware-build.js: Build All's too, #7988), a run of the console
async function buildHere(node, file, { reopen = true } = {}) {
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (!await saveAll()) return false;
  const what = `Build (${node.id})`, name = S.project.name;
  const R = buildRun(what, node.id);
  procState.busy = true;
  try {
    const r = await buildDeviceProgram({ project: name, file, node, files: filesState.diskTree || [], read: f => api.readFile(name, f), write: (...a) => api.writeFile(name, ...a),
      log: l => R.log(l), preferred: S.project?.preferredLanguage });
    if (!r.ok) { if (!r.said) R.fail(r.error); R.failed(`the device(s) ${node.id} failed`); return false; }
    R.log(`\nProcess "${what}" completed successfully`, 'ok');
    // (a Python device's: nothing of the bench changed, its .hex alone, a micro:bit's)
    if (r.hex) await refreshSystem(file, { reopen: reopen && nodeProgramOf(node, filesState.diskTree || [])?.kind !== 'python' });
    return true;
  } catch (e) {
    failedRun(R, what, e);
    return false;
  } finally { procState.busy = false; }
}

/** The project read again after a build (its .hex a file of it now, the System's firmware set when it had none): the open
 *  bench `file` opened again unless it has unsaved edits (#6678). */
export async function refreshSystem(file, { reopen = true } = {}) {
  await reloadProject();
  if (reopen) await (await import('./bench-doc-open.js')).reopenSystemDoc(file);
  // (its build plan asked again: a node built, its Program's state, a micro:bit's .hex, #6646)
  (await import('./bench-implement-tree.js')).planChanged({ draw: true });
}
