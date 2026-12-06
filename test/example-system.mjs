// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System example's System (#6477: the examples bench-only, their System documents moved onto their benches): its
// System as its bench gives it, and as the System document it had (its FPGA nodes' interfaces on their ports, read
// through their constraints; its bench a circuit node, `bench: true`), for the tests that read or write an example's
// System document.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectSystem } from '../core/project-system.js';
import { withNodePins } from '../core/system-constraints.js';
import { writeSystem, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/system-doc.js';

const EX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');

/** The example `name`'s files (posix paths) and its JSON and constraints files' texts, as its copy has them: its bench at
 *  the root (#7426, the example's of format 3 in bench/). */
export function exampleFiles(name) {
  const dir = path.join(EX, name);
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  const at = (f) => (f === FOLDER_BENCH_PATH ? BENCH_PATH : f);
  const texts = Object.fromEntries(files.filter((f) => /\.(json|ucf|xdc|pcf|lpf|cst)$/.test(f)).map((f) => [at(f), fs.readFileSync(path.join(dir, f), 'utf8')]));
  return { pj: JSON.parse(texts['silinx.json']), files: files.map(at), texts };
}

/** The example `name`'s System as its bench gives it: { file (its bench's path, its copy's), system }. */
export function exampleSystem(name) {
  const { pj, files, texts } = exampleFiles(name);
  const r = projectSystem(pj, { files, texts });
  if (!r.model) throw new Error(`${name}: ${r.error ?? 'no System'}`);
  return { file: r.system, system: r.model };
}

/** The example `name`'s System as a System document's text, as it was before #6477 (its file `<name>.sys.json`). */
export function exampleSystemText(name) {
  const { pj, files, texts } = exampleFiles(name);
  const r = projectSystem(pj, { files, texts });
  const ported = withNodePins(r.model, texts).system;
  // (its bench node's flag kept, as the documents had it; its pins in its constraints files, not in it, #5581, but the
  // ones its bench's part keeps, a document's of before)
  const own = (id) => r.model.nodes.find((n) => n.id === id)?.pins ?? {};
  return writeSystem({ ...r.model, nodes: ported.nodes.map(({ implicit, pins, ...n }) => (Object.keys(own(n.id)).length ? { ...n, pins: own(n.id) } : n)) });
}
