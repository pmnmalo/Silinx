// A Zynq board's PS program compiled from the interface (#4687, part 2): Compile PS Program, a process of a System's Zynq
// node's row, of its PS row and of a single device project's on a Zynq board (its PS row, its ps/ files), the local server's job
// (server/zynq-ps-compile.js, arm-none-eabi-gcc: POST /projects/:p/ps with { node }, none in a single device project), its errors
// and warnings in the console as a run of its own, by file and line; its ELF in the build folder, which #4687's next part
// loads over JTAG: Run PS Program, the local server's OpenOCD (server/zynq-ps-run.js, POST /projects/:p/ps-run), loaded
// and started on CPU 0. The browser edition compiles it with clang and lld in WebAssembly (#5904, web/js/api-local-ps.js);
// it does not load it: Run PS Program says a server is needed. There, Download BOOT.bin gives the boot image the compile
// made (#4692: core/zynq-ps-boot.js), which the local server leaves in the project's build folder.
import { S } from './app.js';
import { api, followJob } from './api.js';
import { logError, startRun, uiLog } from './console.js';
import { runState } from './state-run.js';
import { procState } from './state-proc.js';
import { filesState } from './state-files.js';
import { saveAll, setStatus } from './processes.js';
import { rowId } from './tool-descriptors.js';
import { isPsPath, psOfBoard, psNodeRoot } from '/core/zynq-ps.js';
import { deviceDir } from '/core/import-source.js';
import { relInNode } from '/core/bench-layout.js';
import { downloadBlob, downloadUrl } from './download.js';
import { deviceGone, withDevice } from './device-follow.js';

const RUNS = {
  // (the browser edition's: clang and lld in this browser, web/js/api-local-ps.js, #5904)
  compile: { name: 'Compile PS Program', call: (p, n) => api.psProgram(p, n), browser: null },
  run: { name: 'Run PS Program', call: (p, n) => api.psRun(p, n),
    browser: 'a Zynq\'s PS program is loaded and started by the local server\'s OpenOCD for now (the browser edition compiles it, it does not load it): run Silinx\'s server' },
  // (its PL as a PYNQ overlay, #9247: core/pynq-overlay.js; the browser edition's downloaded, a zip of its files)
  pynq: { name: 'Write PYNQ Overlay', call: (p, n) => api.pynqOverlay(p, n), browser: null },
};
const cls = line => (/^ERROR/.test(line) ? 'err' : /^WARNING/.test(line) ? 'warn' : '');

// a single device project's PS program's file: in its device's folder's ps/, a project of before's in its root's
function psFileOfProject(file) {
  const dev = deviceDir(S.project), root = dev ? psNodeRoot({ id: dev }, filesState.fileTree || []) : null;
  return isPsPath(root ? relInNode(file, root) : file);
}

/** The PS program a selection of the Design pane compiles: { node } (a System's Zynq node's id, or null: a Board
 *  project's), or null: its PS row, a Zynq node's row, a single device project's ps/ file on a Zynq board. */
function psTarget(sel) {
  if (sel?.type === 'ps') return { node: sel.node ?? null };
  if (sel?.type === 'node' && sel.kind === 'fpga' && psOfBoard(sel.board, sel.variant)) return { node: sel.node };
  // (a single device project's ps/ file: its device's folder's, a project of before's at its root, #7200's step 3)
  if (sel?.type === 'file' && !S.project?.kind && psOfBoard(S.project?.board) && psFileOfProject(sel.file)) return { node: null };
  return null;
}

/** Its processes (Compile PS Program…), or none. */
export const psProcesses = sel => { const t = psTarget(sel); return t ? rowsOf(t.node) : []; };
/** The Implementation tab's PS row (#11281: the same alone on the bench and beside others), its processes under it, each with its
 *  state: of the bench's Zynq device `n` (its System's node), null a device alone's; [] on another board, or with no PS program. */
export function psTreeRows(n = null) {
  if (!psOfBoard(n ? n.board : S.project?.board, n?.variant)) return [];
  const of = n ? f => isPsPath(relInNode(f, n.id)) : psFileOfProject;
  if (!(n ?? S.project).ps && !(filesState.fileTree || []).some(of)) return [];
  const id = n?.id ?? null;
  return [{ id: rowId('ps', id), label: 'PS', meta: '(Cortex-A9)', ico: 'mBoard', raw: true, children: rowsOf(id).map(p => ({ ...p, id: rowId(p.id, id) })) }];
}
const rowsOf = node => [{ id: 'ps-compile', label: RUNS.compile.name, ico: 'process', run: () => runPs(node, 'compile') },
    { id: 'ps-run', label: RUNS.run.name, ico: 'board', run: () => runPs(node, 'run') },
    ...(api.standalone ? [{ id: 'ps-boot', label: 'Download BOOT.bin', ico: 'process', run: () => downloadBoot(node) }] : []),
    { id: 'ps-pynq', label: RUNS.pynq.name, ico: 'process', run: () => runPs(node, 'pynq') }];

// the boot image of the last Compile PS Program downloaded (the browser edition's: its build is in the page)
async function downloadBoot(node) {
  const { lastBootImage } = await import('./api-local-ps.js'), name = S.project.name;
  const { bytes, error } = await lastBootImage(node ?? deviceDir(S.project) ?? 'fpga', { files: filesState.fileTree || [], read: (f) => api.readFile(name, f), buildFile: (f) => api.buildFile(name, f) });
  if (error) { logError(error); return; }
  downloadBlob('BOOT.bin', new Blob([bytes], { type: 'application/octet-stream' }));
}

/** The PS program of the node `node` (a System's Zynq node's id; null: a single device project's) compiled ('compile'),
 *  loaded and started ('run'), or its PL written as a PYNQ overlay ('pynq'); whether it ended well. One run at a time, as an implementation. A device
 *  renamed by the save it starts with is run under its new name (#11511). */
const runPs = (node = null, kind = 'compile') => (node === null ? runOn({ id: null }, kind) : withDevice(node, h => runOn(h, kind)));

// `h`: the device ({ id }: its name now, web/js/device-follow.js withDevice; null a single device project's)
async function runOn(h, kind) {
  const { name: NAME, call, browser } = RUNS[kind], asked = h.id;
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return false; }
  if (api.standalone && browser) {
    logError(`${NAME}: ${browser}`);
    return false;
  }
  // (the program as the editor shows it: saved first)
  if (!await saveAll()) return false;
  const node = h.id;
  if (node === null && asked !== null) { uiLog(deviceGone(`${NAME} (${asked})`, asked), 'err'); return false; }
  procState.busy = true;
  const what = node ? `${NAME} (${node})` : NAME;
  const R = startRun({ process: what, source: 'impl' });
  const mine = state => { if (h.id !== null || node === null) setStatus(rowId(`ps-${kind}`, h.id), state); };
  let mark = 'err', warned = false;
  mine('running');
  try {
    const { job } = await call(S.project.name, node);
    runState.currentJob = job;
    runState.stopRequested = false;
    const res = await followJob(job, line => { warned ||= /^WARNING/.test(line); R.log(line, cls(line)); });
    if (runState.stopRequested) { mark = null; R.stopped(); return false; }
    const ok = res.status === 'ok';
    if (ok && res.download) downloadUrl(res.download.url, res.download.filename);
    if (ok) R.log(`\nProcess "${what}" completed successfully`, 'ok');
    else R.failed(res.error);
    if (ok) mark = warned ? 'warn' : 'ok';
    return ok;
  } catch (e) {
    R.log(`Process "${what}" failed: ${e.message}`, 'err');
    return false;
  } finally {
    procState.busy = false; runState.currentJob = null;
    mine(mark);
  }
}
