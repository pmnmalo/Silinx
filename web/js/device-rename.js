// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A single device renamed (#7529, the maintainer's decision: its name its folder's, as a multi-device project's node's,
// #6683): its Properties' Id (the Circuit editor's side panel on the bench, #7522) renames its folder, as the MCP's
// edit_circuit set label does: the name checked (core/device-folder.js deviceRename: a device's name, not a reserved one,
// not one taken at the project's root), the bench's part renamed with its settings' paths (renamedDevicePart), the folder
// moved (web/js/files-page.js moveFolder: its documents reopened, its drawings' links following), the console saying it.
// A processor board's too (#9254), its folder its part's name.
import { S, flushDoc, closeDoc, findDoc } from './app.js';
import { api } from './api.js';
import { appLog, commandError } from './console.js';
import { filesState } from './state-files.js';
import { systemOnBench } from '/core/project-devices.js';

/** The single device's part `part` (its label its folder's) renamed `to`, its folder with it; the bench opened again on it. */
export async function renameSingleDevice(part, to) {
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
  await api.writeFile(name, BENCH_PATH, JSON.stringify(m, null, 2));
  const { moveFolder } = await import('./files-page.js');
  // (a processor board's with no file yet: it may have no folder to move; an FPGA's, empty too, has one)
  if (systemOnBench(S.project) && !(filesState.fileTree || []).some((f) => f.startsWith(`${r.from}/`))) await (await import('./project.js')).reloadProject();
  else if (!await moveFolder(r.from, r.to)) { await api.writeFile(name, BENCH_PATH, had); return; }
  appLog(`The device ${r.from} renamed ${r.to}, its folder with it.`, 'ok');
  const { openCircuit } = await import('./drawings.js');
  await openCircuit(BENCH_PATH);
  findDoc(`circ:${BENCH_PATH}`)?.circuitEditor?.select({ id: part.id });
}
