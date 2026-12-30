// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Devices deleted from the bench (core/device-remove.js) written in a project store as one noted change (core/whole-change.js, #11717): the bench
// without them and their folders' sources out of the project; the MCP's edit_circuit's too, whose delete_folders puts their folders
// in the trash, last. In a store with no `commitChange`, step by step, all or none. Isomorphic module.
import { BENCH_PATH, partNodeKind } from './bench-doc.js';
import { partDefOf } from './circuit-parts.js';
import { removeDeviceSources } from './device-remove.js';
import { allOrNothing } from './take-back.js';
import { changedMeanwhile, textTag } from './text-tag.js';
import { asOneChange } from './whole-change.js';

/** What a change that deletes the devices `ids` from the bench is, for its note, or null: none. */
export const deletionNote = (ids) => (ids.length ? { op: 'off', from: ids.join(', '), to: 'bench' } : null);

/** The names of the devices of the bench's model `was` that `now` has no more. */
export function devicesGone(was, now) {
  const device = (p) => { const k = partNodeKind(p, partDefOf(p)); return !!k && k !== 'circuit'; }, ids = new Set((now?.parts ?? []).map((p) => p.id));
  return (was?.parts ?? []).filter((p) => !ids.has(p.id) && device(p)).map((p) => String(p.label || p.id));
}

/** The bench of the project `name` of the store `P` written as `text`, without the devices of the folders `devices`, whose sources leave the project
 *  (`single`: a single device's, its top and test bench unset too). `ifMatch`: the tag of the bench it was made from: another
 *  now, nothing is changed, an Error. -> [{ id, files }] those that had sources. */
export async function deleteFromBench(P, name, { devices, text, single = false, ifMatch = null }) {
  const run = async (W) => {
    const had = ifMatch === null ? null : await W.readFile(name, BENCH_PATH), changed = changedMeanwhile(BENCH_PATH, had, ifMatch);
    if (changed) throw Object.assign(new Error(changed), { status: 412, tag: textTag(had) });
    const { pj, removed } = removeDeviceSources(await W.readProject(name), await W.fileTree(name), devices, { single });
    await W.writeFile(name, BENCH_PATH, text);
    if (removed.length) await W.updateProject(name, (now) => ({ ...now, files: pj.files, excluded: pj.excluded, ...(single ? { top: '', simTop: '' } : {}) }));   // (its constraints: none, by the bench's write, core/device-settings.js leftSettings)
    return removed;
  };
  return P.commitChange ? asOneChange(P, name, () => deletionNote(devices), run) : allOrNothing(P, name, run);
}
