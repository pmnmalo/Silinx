// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The bench has no target language (#8219, the maintainer's decision of 2026-12-12): a drawing of the bench (a module of
// its src/: a schematic, a state diagram, an ASM chart, a truth table, a Petri net, a circuit, a register map) has no HDL
// file. It runs by its own engine (core/circuit-live-model.js withDrawingModels, core/sch-chip.js), its HDL made in memory
// where a flow needs it (core/drawn-sources.js, core/view-hdl.js); its HDL file is made when it moves to an FPGA or the
// Library. The bench's own document (bench.circ.json) is no module (#6834). A hand-written HDL file of the bench stays
// HDL (the maintainer's D3). Isomorphic module.
import { placeOfPath } from './source-guard.js';
import { VIEW_RE } from './view-hdl.js';
import { BENCH_PATH, FOLDER_BENCH_PATH, systemFileOf } from './bench-doc.js';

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
  for (const f of [systemFileOf(files)].filter(Boolean)) { try { out[f] = await read(f); } catch { /* unreadable: no System */ } }
  return out;
}

/** isBenchDrawing's predicate of the project `name` of the store `P` (server/projects.js's functions), read once. */
export async function benchDrawingsOf(P, name) {
  const pj = await P.readProject(name), files = await P.fileTree(name);
  const texts = await placeTexts(files, (f) => P.readFile(name, f));
  return (path) => isBenchDrawing(pj, path, { files, texts });
}

