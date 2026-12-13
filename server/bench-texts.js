// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The texts a project's System is read from (core/project-bench-model.js projectBenchModel's `texts`): its System document's, and
// a bench's sub-circuits' (#7716: their devices the bench's own, core/bench-flatten.js), the project's circuits.
import * as P from './projects.js';

const CIRCUIT = /\.circ\.json$/i;

/** The texts of the project `name`'s System (`files` its paths, `doc` its System document's path, core/bench-doc.js
 *  benchFileOf's): { [doc]: its text }, a bench's with every circuit of the project (not its build's); {} when it has none. */
export async function benchTexts(name, files, doc) {
  if (!doc) return {};
  const out = { [doc]: await P.readFile(name, doc).catch(() => '') };
  if (!CIRCUIT.test(doc)) return out;
  for (const f of files.filter((x) => x !== doc && CIRCUIT.test(x) && !/^build\//.test(x))) out[f] = await P.readFile(name, f).catch(() => '');
  return out;
}
