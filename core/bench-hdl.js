// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench has no target language (#8219, the maintainer's decision of 2026-12-12): a drawing of the bench (a module of
// its src/: a schematic, a state diagram, an ASM chart, a truth table, a Petri net, a circuit, a register map) has no HDL
// file. It runs by its own engine (core/circuit-live-model.js withDrawingModels, core/sch-chip.js), its HDL made in memory
// where a flow needs it (core/drawn-sources.js, core/view-hdl.js); its HDL file is made when it moves to an FPGA or the
// Library. The bench's own document (bench.circ.json) is no module (#6834). A hand-written HDL file of the bench stays
// HDL (the maintainer's D3). Isomorphic module.
import { placeOfPath } from './source-guard.js';
import { VIEW_RE } from './view-hdl.js';
import { BENCH_PATH, FOLDER_BENCH_PATH, benchFileOf } from './bench-doc.js';
import { cacheState } from './hdl-cache.js';
import { loneFolderFile } from './bench-devices.js';

/** Whether `path` is a drawing of the bench of the project `pj` (`files` its paths, `texts` their texts: its bench's or its
 *  System document's), which has no HDL file (#8219): not the bench's own document. */
export function isBenchDrawing(pj, path, { files = [], texts = {} } = {}) {
  const p = String(path ?? '');
  if (!VIEW_RE.test(p) || p === BENCH_PATH || p === FOLDER_BENCH_PATH) return false;
  return placeOfPath(pj, p, { files, texts })?.id === 'bench';
}

/** Why a test bench of the module `module`, a drawing of the bench, is refused (the maintainer's D2 of #8219): a bench has
 *  no HDL test bench, its simulation is Try it's (a hand-written HDL file of the bench, D3, has its own). */
export const benchTestBenchRefusal = (module) => `${module} is a module of the bench, which has no HDL test bench: it is simulated by Try it (#8219).`;

/** The texts placeOfPath reads of a project (`files` its paths, `read(path)` → its text): its System document's or
 *  bench's. */
export async function placeTexts(files, read) {
  const out = {};
  for (const f of [benchFileOf(files)].filter(Boolean)) { try { out[f] = await read(f); } catch { /* unreadable: no System */ } }
  return out;
}

/** isBenchDrawing's predicate of the project `name` of the store `P` (server/projects.js's functions), read once. */
export async function benchDrawingsOf(P, name) {
  const pj = await P.readProject(name), files = await P.fileTree(name);
  const texts = await placeTexts(files, (f) => P.readFile(name, f));
  return (path) => isBenchDrawing(pj, path, { files, texts });
}


/** Before a drawing is made on the bench of the project `name` (store `P`; New Source's and the MCP's new_source, #8939):
 *  its lone FPGA's folder, still empty, made with that FPGA's empty constraints file (loneFolderFile), so the root's src/
 *  is the bench's from then on, the drawing given no HDL file now nor when the project opens again (#8219). Returns the
 *  line that says it, or null (nothing made). */
export async function giveLoneFolder(P, name) {
  const files = await P.fileTree(name);
  const at = loneFolderFile(await P.readProject(name), { files, texts: await placeTexts(files, (f) => P.readFile(name, f)) });
  if (!at || files.includes(at)) return null;
  await P.writeFile(name, at, '');
  return `${at.split('/')[0]}/: the FPGA's folder made, its constraints file ${at} empty, so the root's src/ is the bench's (#8939)`;
}

/**
 * A drawing at `at` that goes onto the bench (Move to ▸, the MCP's move_module and copy_module, #8219 phase 4): its HDL file
 * removed and its link to it (generatedFile) with it; one changed outside Silinx, or with no silinx-sync line, kept in a
 * version first (the maintainer's D4, 'before-bench'), a WARNING. Returns { lines, warnings } (what was done, said), none
 * for a drawing with no HDL file or one made from its HDL (a view of it, not its base). `copy`: a copy's (copy_module's),
 * its HDL the copy's own, its original's kept where it is: removed, nothing said.
 */
export async function dropBenchHdl(P, name, at, { copy = false } = {}) {
  let d;
  try { d = JSON.parse(await P.readFile(name, at)); } catch { return { lines: [], warnings: [] }; }
  const g = d?.generatedFile;
  if (!g || d.base === 'hdl') return { lines: [], warnings: [] };
  const { generatedFile, ...rest } = d;   // eslint-disable-line no-unused-vars
  const there = (await P.fileTree(name)).includes(g);
  const edited = there && !copy && !['fresh', 'drawing'].includes(await cacheState(await P.readFile(name, g).catch(() => ''), d));
  let kept = null;
  if (edited) {
    try { kept = P.saveVersion ? { id: (await P.saveVersion(name, { reason: 'before-bench', label: `${g} changed outside Silinx`, author: 'Silinx' })).version.id } : { error: 'no versions here' }; } catch (e) { kept = { error: e.message }; }
  }
  await P.writeFile(name, at, JSON.stringify(rest, null, /\.sch\.json$/i.test(at) ? 1 : 2));
  if (there) await P.deleteFile(name, g);
  if (copy) return { lines: [], warnings: [] };
  if (!edited) return { lines: [`${g} removed: the bench has no HDL`], warnings: [] };
  const where = kept.id ? `its text is kept in version ${kept.id} ("${g} changed outside Silinx")` : `it could not be kept in a version: ${kept.error}`;
  return { lines: [`${g} removed: the bench has no HDL`], warnings: [`WARNING: ${g} was changed outside Silinx or has no silinx-sync line: removed, the bench having no HDL (#8219); ${where}.`] };
}
