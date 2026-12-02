// Silinx - The bench decides what the project is (#6906, its phase 1: core/bench-shape.js), in the Circuit editor: the
// bench saved with a device placed or taken off makes the project a circuit, a single device or a multi-device project, by
// Change Mode's plans (web/js/mode-change-ui.js apply); a device taken off takes its sources, deleted (to the trash) once
// the user says yes (Pedro: ask the user if they really want that), else the device put back (the editor's Undo). Each
// line in the console, as the MCP's edit_circuit says it.
import { benchChange, benchChangeText } from '/core/bench-shape.js';
import { BENCH_PATH } from '/core/system-doc.js';
import { api } from './api.js';
import { S, app } from './app.js';
import { confirmDlg } from './ui.js';
import { appLog } from './console.js';
import { filesState } from './state-files.js';
import { designState } from './state-design.js';

/** The bench's change of its model `m` against the bench saved, or null; { refused } when the user said no or its plan
 *  cannot be (said in the console). */
export async function benchBeforeSave(m) {
  const pj = S.project;
  if (!pj) return null;
  const before = await api.readFile(pj.name, BENCH_PATH).catch(() => null);
  const files = ((await api.project(pj.name).catch(() => null))?.fileTree ?? filesState.fileTree ?? []).filter((f) => !/^build\//.test(f));
  const r = before == null ? null : benchChange(pj, before, m, { files, generated: Object.keys(designState.hdlToSch || {}) });
  if (!r) return null;
  if (r.plan?.error) { appLog(`ERROR: ${BENCH_PATH}: ${r.plan.error}`, 'err'); return { refused: true }; }
  if (r.remove.length) {
    const who = r.removed.map((d) => d.label ?? d.id).join(', ');
    const yes = await confirmDlg('Take Device Off the Bench', `Take ${who} off the bench?\n\nIts sources are deleted (to the trash):\n${r.remove.join('\n')}`, { yes: 'Delete', no: 'Keep It' });
    if (!yes) return { refused: true, undo: true };
  }
  return r;
}

/** The change `r` done once the bench is written: its sources deleted, its plan applied, the project opened again; its
 *  lines in the console. */
export async function benchAfterSave(r) {
  const name = S.project.name;
  for (const f of r.remove) await api.deleteFile(name, f, { trash: true }).catch(() => {});
  if (r.plan) {
    const { apply } = await import('./mode-change-ui.js');
    await apply(name, r.plan);
    // (a circuit's first board: its constraints from the board's pins, as Design Properties writes them)
    const board = r.from === 'circuit' && r.plan.project.board ? app.projectBoard() : null;
    if (board && r.plan.project.top) await app.regenerateUcf(board);
  } else await (await import('./project.js')).reloadProject();
  for (const line of benchChangeText(name, r).split('\n')) appLog(line.trim(), line.startsWith('WARNING') ? 'warn' : 'info');
}
