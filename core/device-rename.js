// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Devices of the bench renamed (#7529, #6683), over a project store `P` (the page's, the MCP server's): each one's folder
// with it, the drawings' links to its HDL files, what the project keeps by its name (its ticks, its model, its triggers, the
// stimulus files, #9826, #10016), then the bench. In a store with `commitChange`, one noted change (core/whole-change.js,
// #11712): one that a stop leaves halfway is settled at the project's next opening, never the folder under one name and
// the bench under the other. In another, step by step, all or nothing (core/take-back.js). Isomorphic.
import { BENCH_PATH } from './bench-doc.js';
import { relinked } from './file-moves.js';
import { renameEntries, renameSettingsIn } from './project-entries.js';
import { VIEW_RE } from './drawing-kinds.js';
import { allOrNothing } from './take-back.js';
import { changedMeanwhile, textTag } from './text-tag.js';
import { asOneChange } from './whole-change.js';

/** The folders of the devices renamed (`renames`: [{ from, to }]) in the project `name` of the store `P`, the drawings' links and what the
 *  project keeps by their names with them, not the bench (`bench`: its model as it will be): { folders: [[from, to]] moved, written:
 *  [paths] rewritten }. */
export async function renameFolders(P, name, renames, bench) {
  const folders = [], written = [];
  for (const { from, to } of renames) {
    const dir = (await P.fileTree(name)).find((f) => f.toLowerCase().startsWith(`${from.toLowerCase()}/`))?.split('/')[0];
    // (no file yet: no folder; a lone device's paths only named)
    if (!dir) { await P.updateProject(name, (pj) => renameEntries(pj, from, to)); continue; }
    await P.renameFile(name, dir, to);
    folders.push([dir, to]);
  }
  const moves = folders.map(([from, to]) => ({ from, to }));
  for (const f of moves.length ? (await P.fileTree(name)).filter((x) => VIEW_RE.test(x)) : []) {
    const t = relinked(f, await P.readFile(name, f).catch(() => ''), moves);
    if (t !== null) { await P.writeFile(name, f, t); written.push(f); }
  }
  written.push(...await renameSettingsIn(P, name, renames, bench));
  return { folders, written: [...new Set(written)] };
}

/** What a change that renames the devices `renames` is, for its note (core/whole-change.js). */
export const renameNote = (renames) => ({ op: 'device', from: renames.map((r) => r.from).join(', '), to: renames.map((r) => r.to).join(', ') });

/** The devices of the project `name` renamed, `text` its bench's with their new names: renameFolders's result. `ifMatch`: the tag of
 *  the bench it was made from: another now, nothing is changed, an Error with status 412 and `tag`. */
export async function renameDevices(P, name, renames, text, { ifMatch = null } = {}) {
  const run = async (W) => {
    const had = ifMatch === null ? null : await W.readFile(name, BENCH_PATH), changed = changedMeanwhile(BENCH_PATH, had, ifMatch);
    if (changed) throw Object.assign(new Error(changed), { status: 412, tag: textTag(had) });
    const r = await renameFolders(W, name, renames, JSON.parse(text));
    await W.writeFile(name, BENCH_PATH, text);
    return r;
  };
  return P.commitChange ? asOneChange(P, name, () => renameNote(renames), run) : allOrNothing(P, name, run);
}

/** The folder of the lone device renamed (`renames`: it alone) that holds no file yet, which no file's path says: renamed when it is there. */
export async function emptyFolder(P, name, renames) {
  if (renames.length === 1) await P.renameFile(name, renames[0].from, renames[0].to).catch(() => {});
}
