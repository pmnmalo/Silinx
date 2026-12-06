// Silinx - The bench decides what the project is (#6906, its phase 1: core/bench-shape.js), in the Circuit editor: the
// bench saved with a device placed makes a circuit a single device, a second device a multi-device project, by Change
// Mode's plans (core/mode-change.js, applied below); a device taken off changes not what the project is, nothing deleted
// (Pedro's correction; its sources out of the project, its folder kept, #7570: web/js/device-remove-ui.js). Each line in the console, as the MCP's edit_circuit says it.
import { benchChange, benchChangeText, benchDevices } from '/core/bench-shape.js';
import { isSystemProject } from '/core/project-kind.js';
import { relinked } from '/core/mode-change.js';
import { VIEW_RE } from '/core/view-hdl.js';
import { BENCH_PATH } from '/core/system-doc.js';
import { api } from './api.js';
import { S, app } from './app.js';
import { appLog } from './console.js';
import { runAction } from './ui.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';
import { docsState } from './state-docs.js';

/** The bench's change of its model `m` against the bench saved, or null; { refused } when its plan cannot be (said in
 *  the console); { placed } (to run once it is saved) when a single device's empty bench gets a device again (#7570). */
export async function benchBeforeSave(m) {
  const pj = S.project;
  if (!pj) return null;
  const before = await api.readFile(pj.name, BENCH_PATH).catch(() => null);
  const files = ((await api.project(pj.name).catch(() => null))?.fileTree ?? filesState.fileTree ?? []).filter((f) => !/^build\//.test(f));
  const r = before == null ? null : benchChange(pj, before, m, { files, generated: Object.keys(designState.hdlToSch || {}), deviceFolders: globalThis.SILINX_DEVICE_FOLDERS !== false });   // (#7316: as the store's, web/js/api-local.js)
  if (!r) return before == null ? null : placedAgain(pj, before, m);
  if (r.plan?.error) { appLog(`ERROR: ${BENCH_PATH}: ${r.plan.error}`, 'err'); return { refused: true }; }
  return r;
}

// a single device's empty bench given a device (its sources taken out with it, #7570): { placed }, its folder's sources back
function placedAgain(pj, before, m) {
  const now = benchDevices(m);
  if (isSystemProject(pj) || benchDevices(before).length || now.length !== 1 || now[0].kind === 'instrument') return null;
  return { placed: async () => (await import('./device-remove-ui.js')).placedSingle(now[0]) };
}

/** The plan done on the project (`name`): its files moved, its drawings' HDL paths followed, its bench written, its
 *  silinx.json saved; the project opened again, the documents of the files moved opened again at their new places (#7539:
 *  its tabs follow them, the one in front kept). */
async function apply(name, plan) {
  const open = new Set(docsState.docs.map((d) => d.path).filter(Boolean)), front = docsState.active?.path ?? null;
  for (const m of plan.moves) await api.renameFile(name, m.from, m.to);
  if (plan.relink) {
    for (const f of ((await api.project(name)).fileTree || []).filter(x => VIEW_RE.test(x))) {
      const text = relinked(f, await api.readFile(name, f).catch(() => ''), plan.moves);
      if (text != null) await api.writeFile(name, f, text);
    }
  }
  if (plan.write) await api.writeFile(name, plan.write.path, plan.write.text);
  await api.saveProject(name, plan.project);
  await app.openProject(name);
  // (a file moved, or its folder: src/ into the device's)
  const at = (p) => { const m = plan.moves.find((x) => p === x.from || p.startsWith(`${x.from}/`)); return m ? m.to + p.slice(m.from.length) : null; };
  for (const p of open) { const to = at(p); if (to && !docsState.docs.some((d) => d.path === to)) await app.openFile(to).catch(() => {}); }
  const d = front && at(front) && docsState.docs.find((x) => x.path === at(front));
  if (d) app.activateDoc(d);
}

/** The command of the bench's change `r` (#7536: its Undo's name): a device placed making the project a single device, or
 *  a multi-device project. */
const benchChangeLabel = (r) => (r.to === 'multi' ? 'Make Multi-Device Project' : 'Make Single Device');

/** The bench's change `r` made one command (#7536: one Undo, a version kept before it): the bench written by `write`
 *  (whether it was), then its plan; started once the save calling it is done (the project opened again closes the bench's
 *  document, which waits for its save, #6906). */
export function benchChangeCommand(r, write) {
  setTimeout(() => Promise.resolve(runAction(benchChangeLabel(r), async () => { if (await write()) await benchAfterSave(r); }))
    .catch(e => appLog(`ERROR: ${BENCH_PATH}: ${e.message}`, 'err')));
}

/** The change `r` done once the bench is written: its plan applied, the project opened again; its lines in the console. */
async function benchAfterSave(r) {
  const name = S.project.name;
  await apply(name, r.plan);
  // (a circuit's first board: its constraints from the board's pins, as Design Properties writes them)
  const board = r.from === 'circuit' && r.plan.project.board ? app.projectBoard() : null;
  if (board && r.plan.project.top) await app.regenerateUcf(board);
  for (const line of benchChangeText(name, r).split('\n')) appLog(line.trim(), line.startsWith('WARNING') ? 'warn' : 'info');
}
