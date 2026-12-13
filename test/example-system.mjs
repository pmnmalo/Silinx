// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A System example's System (#6477: the examples bench-only, their System documents moved onto their benches): its
// System as its bench gives it, and as the System document it had (its FPGA nodes' interfaces on their ports, read
// through their constraints; its bench a circuit node, `bench: true`), for the tests that read or write an example's
// System document.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectBenchModel } from '../core/project-bench-model.js';
import { devicesOnBench } from '../core/project-devices.js';
import { withNodePins } from '../core/bench-constraints.js';
import { writeSystem, readBenchModel, BENCH_PATH, FOLDER_BENCH_PATH } from '../core/bench-doc.js';
import { withBenchDevices } from '../core/bench-shape.js';

const EX = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'examples');

/** The example `name`'s files (posix paths) and its JSON and constraints files' texts, as its copy has them: its bench at
 *  the root (#7426, the example's of format 3 in bench/); its silinx.json read with its bench's devices, as the stores read
 *  it (#7925: one read without its bench is one FPGA's). */
export function exampleFiles(name) {
  const dir = path.join(EX, name);
  const files = fs.readdirSync(dir, { recursive: true }).map((f) => String(f).split(path.sep).join('/')).filter((f) => fs.statSync(path.join(dir, f)).isFile());
  const at = (f) => (f === FOLDER_BENCH_PATH ? BENCH_PATH : f);
  const texts = Object.fromEntries(files.filter((f) => /\.(json|ucf|xdc|pcf|lpf|cst)$/.test(f)).map((f) => [at(f), fs.readFileSync(path.join(dir, f), 'utf8')]));
  return { pj: withBenchDevices(JSON.parse(texts['silinx.json']), texts[BENCH_PATH] ?? null), files: files.map(at), texts };
}

// the project's System as projectBenchModel gives it; a bench of one FPGA and the parts around it (adc-pmod's, #7925: a single
// device's, what its bench holds), its bench's System, as its Try it runs it (#7785)
function systemOf(pj, files, texts) {
  const r = projectBenchModel(pj, { files, texts });
  if (!r.implicit || !devicesOnBench(pj)?.length || texts[BENCH_PATH] == null) return r;
  const circuits = Object.fromEntries(Object.entries(texts).filter(([f]) => /\.circ\.json$/.test(f) && f !== BENCH_PATH));
  const b = readBenchModel(texts[BENCH_PATH], { path: BENCH_PATH, project: pj.name, circuits });
  return b.error ? { model: null, implicit: false, system: BENCH_PATH, error: b.error } : { model: b.system, implicit: false, system: BENCH_PATH, error: null };
}

/** The example `name`'s System as its bench gives it: { file (its bench's path, its copy's), system }. */
export function exampleSystem(name) {
  const { pj, files, texts } = exampleFiles(name);
  const r = systemOf(pj, files, texts);
  if (!r.model) throw new Error(`${name}: ${r.error ?? 'no System'}`);
  return { file: r.system, system: r.model };
}

/** The example `name`'s System as a System document's text, as it was before #6477 (its file `<name>.sys.json`). */
export function exampleSystemText(name) {
  const { pj, files, texts } = exampleFiles(name);
  const r = systemOf(pj, files, texts);
  const ported = withNodePins(r.model, texts).system;
  // (its bench node's flag kept, as the documents had it; its pins in its constraints files, not in it, #5581, but the
  // ones its bench's part keeps, a document's of before)
  const own = (id) => r.model.nodes.find((n) => n.id === id)?.pins ?? {};
  return writeSystem({ ...r.model, nodes: ported.nodes.map(({ implicit, pins, ...n }) => (Object.keys(own(n.id)).length ? { ...n, pins: own(n.id) } : n)) });
}
