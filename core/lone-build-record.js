// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// What a Zynq device alone on its project's bench was last built from (#4692): the record a device of several has in its build
// folder (core/bench-plan.js buildRecord), here build/built-from.json, so its boot image takes only a bitstream made from the sources
// of now (core/zynq-ps-boot.js bootBitstream). A run from the synthesis on takes the record away as it starts, with the boot image of before,
// and writes it once it succeeded, its sources' hashes taken before; a run from a later step leaves it: its netlist's sources
// are still that record's. The local server's (server/lone-zynq.js) and the browser edition's (web/js/api-local-lone.js).
//
// Isomorphic ES module, no DOM.
import { benchFileOf } from './bench-doc.js';
import { buildRecord, fpgaSources, staleness } from './bench-plan.js';
import { withBenchDevices } from './bench-shape.js';
import { projectBenchModel } from './project-bench-model.js';
import { builtTop } from './project-devices.js';
import { psOfBoard } from './zynq-ps.js';

/** Where the record is, in its project. */
export const LONE_RECORD = 'build/built-from.json';

/** The Zynq device alone on the bench of the project `pj` (its paths `files`, its bench's text `benchText`), its node; null for any
 *  other project. */
export function loneZynq(pj, files, benchText) {
  const bench = benchFileOf(files);
  const r = projectBenchModel(withBenchDevices(pj, bench ? benchText : null), { files, texts: bench ? { [bench]: benchText ?? '' } : {} });
  const n = r.implicit ? r.model?.nodes[0] : null;
  return n && psOfBoard(n.board, n.variant) ? n : null;
}

/** The files `node` (loneZynq's) is built from: its folder's and the project's own, but its test benches' and its PS's program. */
export function loneSources(pj, node, files) {
  const sim = new Set((pj.files || []).filter((f) => f.role === 'sim').map((f) => f.path));
  const own = [...(pj.files || []).map((f) => f.path), node.constraints, node.psMap, node.psFn].filter((f) => f && files.includes(f));
  return [...new Set([...fpgaSources(files, node.id), ...own])].filter((f) => !sim.has(f)).sort();
}

/** The record of a build of now: `hash(paths)` their hashes ({ path: hash }). */
export async function loneRecord(pj, node, { files, hash }) {
  const sources = loneSources(pj, node, files);
  return buildRecord(node, sources, await hash(sources));
}

/** The device's entry, as its build plan's would be (core/bench-plan.js): { image, state, reason }. `was`: the last build's record
 *  (its text, or null), `now`: loneRecord's, `there(path)`: whether the build has that file. */
export async function loneEntry(pj, node, { was, now, there }) {
  const top = builtTop(pj), image = top ? `build/${top}.bit` : null;
  if (!image || !await there(image)) return { image, state: 'not built', reason: null };
  let record = null;
  try { record = JSON.parse(was); } catch { /* not a record */ }
  const reason = staleness(node, record, Object.keys(now.sources), now.sources);
  return { image, state: reason ? 'out of date' : 'up to date', reason };
}
