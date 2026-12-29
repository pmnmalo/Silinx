// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The test benches of a project whose places (its devices, the bench, the Library) have some of one name (#11308): a library
// keeps one module a name, so Run Regression ran one of them and said nothing of the others. Each place's is its own
// here, run on its place's modules (core/device-sources.js placeSources), and a verification plan's item or escape says
// whose its test bench and its module are (`node`), or its module's place says it. For core/regression.js, the interface's
// and the MCP's. Isomorphic module.
import { compile } from './compile.js';
import { inLibrary, nodeOfPath } from './bench-layout.js';
import { declaredNames, placeSources, sourcesOfTop } from './device-sources.js';
import { benchesOf } from './regression.js';

const lc = (s) => String(s ?? '').toLowerCase();
const isHdl = (s) => s.lang === 'vhdl' || s.lang === 'verilog';

/** The places of a project's modules, of its sources `srcs` ([{ path, lang, text, role }]) on a bench of the devices `ids`:
 *  { benches: benchesOf's of `isSim(file)`, one a place that has one of its name ({ module, file, node }, `node` null for a
 *  name one place alone has), placesOf(module): the places that have it, srcsOf(module, node): the sources it is run from }. */
export function regressionPlaces(srcs, isSim, ids) {
  const placeIn = (f) => nodeOfPath(f, ids) ?? (inLibrary(f) ? 'lib' : 'bench'), places = new Map();
  if (ids.length) for (const s of srcs) if (isHdl(s) && s.role !== 'library') for (const n of declaredNames(s)) places.set(n, (places.get(n) ?? new Set()).add(placeIn(s.path)));
  const placesOf = (m) => [...(places.get(lc(m)) ?? [])], twin = (m) => placesOf(m).length > 1;
  const srcsOf = (m, node = null) => (node != null && ids.length ? placeSources(srcs, node, ids) : sourcesOfTop(srcs, m, ids));
  const benches = benchesOf(compile(srcs), isSim).filter((b) => !twin(b.module)).map((b) => ({ ...b, node: null }));
  // (the places with a simulation file of a name two of them have: each one's own, compiled with its modules)
  const at = new Set(srcs.filter((s) => isHdl(s) && isSim(s.path) && [...declaredNames(s)].some(twin)).map((s) => placeIn(s.path)));
  for (const node of [...ids, 'bench', 'lib'].filter((p) => at.has(p))) {
    for (const b of benchesOf(compile(srcsOf(null, node)), isSim)) if (twin(b.module) && placeIn(b.file) === node) benches.push({ ...b, node });
  }
  return { benches, placesOf, srcsOf };
}
