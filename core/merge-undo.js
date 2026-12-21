// Undo Merge of a merge that did not finish, or of an undo that did not (#9323, core/merge-apply.js): the user may have
// gone on working since, so the project as it was before the merge (its backup) is not written over it whole. The merge
// records, before it writes, what it is about to do (mergeRecord): each file it writes or renames (its text's tag), each
// it removes, each HDL file made again from a drawing, and its description. The undo (unfinishedUndo) takes back those
// that are still as the merge left them; a file made, changed or deleted since is the user's, left as it is and named.
// Isomorphic.
import { foldName } from './fold-name.js';
import { mergeDescription } from './project-desc-merge.js';
import { textTag } from './text-tag.js';

const generatedOf = text => { try { const g = JSON.parse(text)?.generatedFile; return typeof g === 'string' ? g : null; } catch { return null; } };
const has = (o, p) => Object.hasOwn(o, p);

/** What a merge is about to do: { put: { path: its text's tag }, gone: [path], made: { HDL file: its drawing }, json }.
 *  files: the project's before; at(path): its name once the merge's renames are made; plan: { write, remove };
 *  drawings: those whose HDL is made again; json: the description the merge leaves. */
export function mergeRecord({ files, at, plan, drawings, json }) {
  const put = {}, gone = [...plan.remove], made = {};
  for (const [p, text] of Object.entries(files)) if (at(p) !== p) { gone.push(p); put[at(p)] = textTag(text); }
  for (const [p, text] of Object.entries(plan.write)) put[p] = textTag(text);
  const byName = new Map(Object.entries(files).map(([p, t]) => [at(p), t]));
  for (const d of drawings) for (const g of [generatedOf(plan.write[d]), generatedOf(byName.get(d))]) if (g) made[g] = d;
  return { put, gone, made, json };
}

/** The undo of a merge that did not finish: { write: { path: text }, remove: [path], kept: [path] (the user's since) }.
 *  b: the backup ({ files, record }); now: the project ({ files, bytes }). */
export function unfinishedUndo(b, now) {
  const { put = {}, gone = [], made = {} } = b.record ?? {}, write = {}, remove = [], kept = new Set();
  // (a backup of before #9323 has no record: what differs is taken for the merge's, a file added never removed)
  const merges = (p, text) => (b.record ? put[p] === textTag(text) || has(made, p) : has(b.files, p));
  for (const [p, text] of Object.entries(now.files)) {
    if (has(b.files, p) && b.files[p] === text) continue;
    if (!merges(p, text)) kept.add(p); else if (has(b.files, p)) write[p] = b.files[p]; else remove.push(p);
  }
  const there = new Set([...Object.keys(now.files), ...Object.keys(now.bytes ?? {})]);
  for (const p of Object.keys(now.bytes ?? {})) if (has(b.files, p)) kept.add(p);   // (made a file that is not text since)
  // (a file the project had and has no more: the merge's removal or rename, else the user's; its name taken by a file
  // kept in another case: the same file on most disks, not written)
  const names = new Set([...kept].map(foldName));
  for (const [p, text] of Object.entries(b.files)) {
    if (there.has(p) || names.has(foldName(p))) continue;
    if (!b.record || gone.includes(p) || has(made, p)) write[p] = text; else kept.add(p);
  }
  // (an HDL file made from a drawing kept: that drawing's, kept with it)
  for (const [g, d] of Object.entries(made)) if (kept.has(d) && (has(write, g) || remove.includes(g))) { delete write[g]; if (remove.includes(g)) remove.splice(remove.indexOf(g), 1); kept.add(g); }
  return { write, remove, kept: [...kept].sort() };
}

/** The description once such an undo has put the files back: what the merge changed in it taken back, what was changed
 *  since kept; a file the undo put back has its entry of before, a file kept its own. `current`: silinx.json now. */
export function unfinishedJson(b, current, { restored, kept }) {
  if (!b.record) return b.json;
  const json = mergeDescription(b.record.json ?? b.json, b.json, current), entries = l => new Map((l ?? []).map(f => [f?.path, f]));
  const was = entries(b.json.files), is = entries(current.files);
  // (its trust the one it has now: only the user trusts a project)
  for (const k of ['trusted', 'madeBy']) if (current[k] === undefined) delete json[k]; else json[k] = current[k];
  if (!Array.isArray(json.files) && !was.size) return json;
  const out = entries(json.files);
  for (const p of restored) if (was.has(p)) out.set(p, was.get(p));
  for (const p of kept) if (is.has(p)) out.set(p, is.get(p)); else out.delete(p);
  return { ...json, files: [...out.values()] };
}

/** Undo Merge's lines, for the console and the MCP: what was put back, and what was kept. */
export function undoMergeLines(name, { restored, removed, kept = [] }) {
  return [`Undid the last merge of '${name}': ${restored.length} file(s) put back, ${removed.length} removed.`,
    ...(kept.length ? [`WARNING: Undo Merge: changed since the merge stopped, kept as now: ${kept.join(', ')}.`] : [])];
}
