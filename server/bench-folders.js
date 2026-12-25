// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A multi-device project's nodes' folders as its System is saved (#5488, core/bench-layout.js layoutPlan): a renamed node's
// folder renamed with it (its files' entries in silinx.json with them, server/projects.js renameFile), a removed node's
// moved to the workspace's trash when the user says so (deleteFile's trash, as Delete Folder), else kept and said. The
// MCP server's edit_circuit's on a bench-only project's bench (the interface's System editor did it through its store until
// #6678; the bench's, #6683; edit_system's, gone, #6590). `P`: the store of the command they are part of (#9369,
// server/command-store.js), else the server's.
import * as projects from './projects.js';
import { nodeDir } from '../core/bench-layout.js';
import { VIEW_RE } from '../core/view-hdl.js';
import { drawingIndent } from '../core/drawing-kinds.js';

/** The drawings linked to an HDL file of the renamed folder `a` (now `b`) follow it (as rename_file's, server/mcp-sources.js;
 *  a device's folder renamed with its board's, #7410). */
export async function followLinks(name, a, b, P = projects) {
  for (const f of (await P.fileTree(name)).filter(x => VIEW_RE.test(x))) {
    let d;
    try { d = JSON.parse(await P.readFile(name, f)); } catch { continue; }
    if (!d?.generatedFile?.startsWith(`${a}/`)) continue;
    d.generatedFile = b + d.generatedFile.slice(a.length);
    await P.writeFile(name, f, JSON.stringify(d, null, drawingIndent(f)));
  }
}

/** The folders of `plan` ({ renames, removed }) applied to the project `name`: the lines that say what was done. Every
 *  folder named by a node's id (an identifier, nodeDir), joined by the project's safe join (renameFile, deleteFile). */
// a removed node's folder's sources out of silinx.json (#7570: core/device-remove.js, the interface's): its line, or null
async function leaveProject(P, name, tree, id) {
  const { removeDeviceSources, removedText } = await import('../core/device-remove.js');
  const r = removeDeviceSources(await P.readProject(name), tree, [id]);
  if (!r.removed.length) return null;
  await P.updateProject(name, pj => ({ ...pj, files: r.pj.files, excluded: r.pj.excluded, constraints: r.pj.constraints }));
  return `${removedText(r.removed[0])} (delete_folders moves it to the trash)`;
}

export async function applyNodeFolders(name, plan, { deleteFolders = false, P = projects } = {}) {
  const tree = await P.fileTree(name), lines = [];
  const has = id => tree.some(f => f.toLowerCase().startsWith(`${nodeDir(id).toLowerCase()}/`));
  for (const { from, to } of plan.renames) {
    if (!has(from)) continue;   // (no file yet: no folder)
    await P.renameFile(name, nodeDir(from), nodeDir(to));
    await followLinks(name, nodeDir(from), nodeDir(to), P);
    lines.push(`folder ${from}/ renamed ${to}/`);
  }
  for (const id of plan.removed) {
    if (!has(id)) continue;
    // (kept, #7570: its sources out of the project, its folder on the disk to add back)
    if (!deleteFolders) { lines.push(await leaveProject(P, name, tree, id) ?? `folder ${id}/ of the removed node ${id} kept (delete_folders moves it to the trash)`); continue; }
    const { trashed } = await P.deleteFile(name, nodeDir(id), { trash: true });
    lines.push(`folder ${id}/ moved to the trash${trashed ? ` (${trashed})` : ''}`);
  }
  return lines;
}
