// Silinx - The bench's change (#6906, core/bench-shape.js), in the Circuit editor: the bench saved with a device placed,
// no file moved (#7925 A3: a first FPGA's folder named on its part, its constraints file there, no top), the project read
// again, the bench left open (#7925: no type of project, one way to place a device); a device taken off, nothing deleted (its sources
// out of the project, its folder kept, #7570: web/js/device-remove-ui.js). Each line in the console, as the MCP's
// edit_circuit says it.
import { benchChange, benchChangeText, benchDevices } from '/core/bench-shape.js';
import { systemOnBench } from '/core/project-devices.js';
import { BENCH_PATH } from '/core/bench-doc.js';
import { api } from './api.js';
import { S, app } from './app.js';
import { appLog } from './console.js';
import { runAction } from './ui.js';
import { filesState } from './state-files.js';

/** The bench's change of its model `m` against the bench saved, or null; { refused } when its plan cannot be (said in
 *  the console); { placed } (to run once it is saved) when a single device's empty bench gets a device again (#7570). */
export async function benchBeforeSave(m) {
  const pj = S.project;
  if (!pj) return null;
  const before = await api.readFile(pj.name, BENCH_PATH).catch(() => null);
  const files = ((await api.project(pj.name).catch(() => null))?.fileTree ?? filesState.fileTree ?? []).filter((f) => !/^build\//.test(f));
  const r = before == null ? null : benchChange(pj, before, m, { files });
  if (!r) return before == null ? null : placedAgain(pj, before, m);
  if (r.plan?.error) { appLog(`ERROR: ${BENCH_PATH}: ${r.plan.error}`, 'err'); return { refused: true }; }
  return r;
}

// a single device's empty bench given a device (its sources taken out with it, #7570): { placed }, its folder's sources back
function placedAgain(pj, before, m) {
  const now = benchDevices(m);
  if (systemOnBench(pj) || benchDevices(before).length || now.length !== 1 || now[0].kind === 'instrument') return null;
  return { placed: async () => (await import('./device-remove-ui.js')).placedSingle(now[0]) };
}

/** The plan done on the project (`name`): its bench written (a first FPGA's folder and constraints file named on its part),
 *  the project read again, not opened again: the bench and the other documents stay open (#7925), the bench's opened
 *  again from it. */
async function apply(name, plan) {
  if (!plan.write) return app.reloadProject();
  await api.writeFile(name, plan.write.path, plan.write.text);
  await app.reopenFiles([plan.write.path], () => app.reloadProject());
}

/** The command of the bench's change `r` (#7536: its Undo's name): its devices placed (no type of project, #7925). */
const benchChangeLabel = (r) => (r.added.length > 1 ? 'Place Devices' : 'Place Device');

/** The bench's change `r` made one command (#7536: one Undo, a version kept before it): the bench written by `write`
 *  (whether it was), then its plan; run once the save calling it is done (web/js/state-docs.js afterSave: the project read
 *  again closes the bench's document, which waits for its save, #6906). The save's own (`own`): leaving the project waits
 *  for it, so it does not wait for the next one's opening (#9934). */
export function benchChangeCommand(r, write) {
  return runAction(benchChangeLabel(r), async () => { if (await write()) await benchAfterSave(r); }, { own: true });
}

/** The change `r` done once the bench is written: its plan applied, the project opened again; its lines in the console. */
async function benchAfterSave(r) {
  const name = S.project.name;
  await apply(name, r.plan);
  for (const line of benchChangeText(name, r).split('\n')) appLog(line.trim(), line.startsWith('WARNING') ? 'warn' : 'info');
  // (one device placed on a bench that held none: its folder's sources back in the project if it holds them, #7570)
  if (r.devices?.length === 1 && r.devices[0].kind !== 'instrument') await (await import('./device-remove-ui.js')).placedSingle({ ...r.devices[0], given: true });
  // (a device placed again beside another, the bench several devices now: its folder's sources back, its top its node's, as
  // a multi-device bench's save does, web/js/circuit-device-rename.js, #7570, #7925)
  const again = r.to === 'multi' ? (r.added ?? []).filter((d) => d.kind !== 'instrument' && d.label).map((d) => d.label) : [];
  if (again.length) await (await import('./device-remove-ui.js')).addedBack(again, async (id, mod) => (await import('./bench-top-ui.js')).makeNodeTop(mod, (await import('./app.js')).moduleInfo(mod)?.file));
}
