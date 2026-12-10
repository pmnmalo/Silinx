// Silinx - The bench's change (#6906, core/bench-shape.js), in the Circuit editor: the bench saved with a device placed,
// its files moved into the devices' folders by core/mode-change.js's plans (applied below), the project read again, the
// bench left open (#7925: no type of project, one way to place a device); a device taken off, nothing deleted (its sources
// out of the project, its folder kept, #7570: web/js/device-remove-ui.js). Each line in the console, as the MCP's
// edit_circuit says it.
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
  const r = before == null ? null : benchChange(pj, before, m, { files, generated: Object.keys(designState.hdlToSch || {})});   // (#7316: as the store's, web/js/api-local.js)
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
  // (a file moved, or its folder: src/ into the device's)
  const at = (p) => { const m = plan.moves.find((x) => p === x.from || p.startsWith(`${x.from}/`)); return m ? m.to + p.slice(m.from.length) : null; };
  // (the project read again, not opened again: the bench and the other documents stay open, #7925 (one way to place a
  // device, whatever the project began as); those of a file moved closed, opened where it is now, one rewritten (its
  // bench, a device's label) opened again from it)
  await app.reopenFiles([...open].filter((p) => at(p) || p === plan.write?.path), () => app.reloadProject());
  for (const p of open) { const to = at(p); if (to && !docsState.docs.some((d) => d.path === to)) await app.openFile(to).catch(() => {}); }
  const d = front && (at(front) ?? front) && docsState.docs.find((x) => x.path === (at(front) ?? front));
  if (d) app.activateDoc(d);
}

/** The command of the bench's change `r` (#7536: its Undo's name): its devices placed (no type of project, #7925). */
const benchChangeLabel = (r) => (r.added.length > 1 ? 'Place Devices' : 'Place Device');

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
  // (one device placed on a bench that held none, nothing moved: its folder's sources back in the project if it holds them,
  // #7570; format 6, #7925: the bench having held none, its project no single device's any more)
  if (r.devices?.length === 1 && !r.plan.moves.length && r.devices[0].kind !== 'instrument') await (await import('./device-remove-ui.js')).placedSingle(r.devices[0]);
  // (a device placed again beside another, the bench several devices now: its folder's sources back, its top its node's, as
  // a multi-device bench's save does, web/js/circuit-node-rename.js, #7570, #7925)
  const again = r.to === 'multi' ? (r.added ?? []).filter((d) => d.kind !== 'instrument' && d.label).map((d) => d.label) : [];
  if (again.length) await (await import('./device-remove-ui.js')).addedBack(again, async (id, mod) => (await import('./system-top-ui.js')).makeNodeTop(mod, (await import('./app.js')).moduleInfo(mod)?.file));
}
