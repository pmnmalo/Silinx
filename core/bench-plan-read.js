// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A bench's build plan read from a project's texts (#7787, #7988): core/bench-plan.js systemBuildPlan with its sources'
// hashes, the records of its devices' last builds and the images there, for the browser edition (the Implementation tab's
// marks, Build Plan, Build All, Program); the local server's reads them from the disk (server/bench-plan.js), the same way.
//
//   const plan = await readPlan(sys, { files, read, built });
//
// Isomorphic ES module, no DOM.
import { buildRecordPath, listsLibrary, systemBuildPlan } from './bench-plan.js';
import { benchFileOf } from './bench-doc.js';
import { deviceParts } from './device-identity.js';
import { constraintsPaths, withNodePins } from './bench-constraints.js';

/** A text's hash as the local server's (server/bench-plan.js fileHashes: the first 16 hex digits of its SHA-256). */
async function textHash(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

/** The files' hashes ({ path: hash, or null when `read(path)` gives no text of it }). */
export async function textHashes(files, read) {
  const out = {};
  for (const f of files) Object.defineProperty(out, f, { value: await Promise.resolve().then(() => read(f)).then((t) => (typeof t === 'string' ? textHash(t) : null)).catch(() => null), enumerable: true });
  return out;
}

/** The plan of the System `given` (its FPGA devices' pins their constraints files'): `files` the project's paths, `read(path)`
 *  a file's text (a throw: none), `built(path)` whether a build's file that is none of the project's is there (a bitstream), `modules()` the
 *  project's modules, asked for only when an FPGA device lists Library modules (#9572). */
export async function readPlan(given, { files, read, built = async () => false, modules = async () => [] }) {
  const text = (f) => Promise.resolve().then(() => read(f)).catch(() => null);
  const cons = {};
  for (const f of constraintsPaths(given).filter((x) => files.includes(x))) cons[f] = await text(f) ?? '';
  const sys = withNodePins(given, cons).system;
  const mods = listsLibrary(sys) ? await modules() : [];
  const first = systemBuildPlan(sys, { files, modules: mods });
  const records = {}, there = [];
  for (const e of first.nodes.filter((x) => x.build)) {
    const t = await text(buildRecordPath(sys.nodes.find((n) => n.id === e.id)));
    try { records[e.id] = t == null ? null : JSON.parse(t); } catch { records[e.id] = null; }
    if (e.image && !files.includes(e.image) && await built(e.image)) there.push(e.image);
  }
  // (each device's part, its build's own, #11362)
  const doc = benchFileOf(files), circuits = {};
  for (const f of files.filter((x) => /\.circ\.json$/i.test(x) && !x.startsWith('build/'))) circuits[f] = await text(f) ?? '';
  const parts = doc && Object.values(records).some((r) => r?.part) ? deviceParts(await text(doc), circuits) : {};
  return systemBuildPlan(sys, { files, parts, modules: mods, records, exists: [...files, ...there], hashes: await textHashes([...new Set(first.nodes.flatMap((e) => e.sources))], read) });
}
