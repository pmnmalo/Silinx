// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device renamed (#7529, the maintainer's decision: its name its folder's, as a multi-device project's node's,
// #6683): its Properties' Id (the Circuit editor's side panel on the bench, #7522) renames its folder, as the MCP's
// edit_circuit set label does: the name checked (core/device-folder.js deviceRename: a device's name, not a reserved one,
// not one taken at the project's root), the bench's part renamed with its settings' paths (renamedDevicePart), the folder
// with it, one change (web/js/bench-folders-ui.js renameOnPage: its documents reopened, its drawings' links following), the console saying it.
// A processor board's too (#9254), its folder its part's name.
import { S, flushDoc, closeDoc, findDoc } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { filesState } from './state-files.js';

/** The single device's part `part` (its label its folder's) renamed `to`, its folder with it; the bench opened again on it
 *  (`show` false, Rename Folder's, #11666: only where it was open). */
export async function renameSingleDevice(part, to, { show = true } = {}) {
  const { deviceRename, renamedDevicePart } = await import('/core/device-folder.js');
  const { BENCH_PATH } = await import('/core/bench-doc.js');
  const r = deviceRename(S.project, to, filesState.fileTree || [], part.label || part.id);
  if (!r) return;
  if (r.error) { commandError('Rename', r.error); return; }
  const name = S.project.name, doc = findDoc(`circ:${BENCH_PATH}`);
  // (the bench saved and closed first: written here, then opened again)
  if (doc) { if (!await flushDoc(doc)) return; doc.dirty = false; await closeDoc(doc); }
  const had = await api.readFile(name, BENCH_PATH), m = JSON.parse(had);
  m.parts = m.parts.map((p) => (p.id === part.id ? renamedDevicePart(p, r.from, r.to) : p));
  try {
    // (whole or not at all, #9369, one change, #11712; its folder, the drawings' links, what the project keeps by its name, #9826, the bench)
    await (await import('./bench-folders-ui.js')).renameOnPage([r], (change) => change(JSON.stringify(m, null, 2)));
    if (S.project?.name === name) await (await import('./project.js')).reloadProject();
    appLog(`The device ${r.from} renamed ${r.to}, its folder with it.`, 'ok');
  } catch (e) {
    commandError('Rename', e.message);
    if (S.project?.name === name) await (await import('./project.js')).reloadProject();
  }
  if (S.project?.name !== name || (!show && !doc)) return;
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  findDoc(`circ:${BENCH_PATH}`)?.circuitEditor?.select({ id: part.id });
}
