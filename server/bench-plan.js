// Silinx - a System's build plan on the local server (#5489, roadmap #5479's phase 2, docs/SPECIFICATION.md): the plan of
// core/bench-plan.js from the project's files (their hashes, the images there, each node's record of its last build),
// for the System row's Build Plan (GET /projects/:p/build-plan), the MCP's check_drawing on the bench (plan) and Build All. A node's
// record, `built-from.json`, is written by its build (server/bench-implement.js: build/nodes/<id>/; server/avr-compile.js:
// build/nodes/<id>/firmware/) once it succeeded, its sources' hashes taken before it started.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import * as P from './projects.js';
import { projectBenchModel } from '../core/project-bench-model.js';
import { benchFileOf, isNodePart } from '../core/bench-doc.js';
import { flattenBench } from '../core/bench-flatten.js';
import { buildRecord, buildRecordPath, listsLibrary, systemBuildPlan } from '../core/bench-plan.js';
import { withNodePins } from '../core/bench-constraints.js';
import { constraintsTexts } from './bench-constraints.js';
import { benchTexts } from './bench-texts.js';

// where a node's record is (core/bench-plan.js buildRecordPath: an FPGA node's build/nodes/<id>/, a microcontroller's firmware/ in it)
const recordPath = buildRecordPath;
const RECORD = 'built-from.json';   // (its file's name, as buildRecordPath's)

/** The files' hashes (the project `name`'s paths `files`): { path: the first 16 hex digits of its SHA-256 }. */
export async function fileHashes(name, files) {
  const out = {};
  for (const f of files) {
    const data = await fs.readFile(P.safeJoin(P.projectDir(name), f)).catch(() => null);
    Object.defineProperty(out, f, { value: data ? crypto.createHash('sha256').update(data).digest('hex').slice(0, 16) : null, enumerable: true });
  }
  return out;
}

/** The record of the node's build (its sources `sources`, hashed now): written by writeBuildRecord once it succeeded. */
export async function takeBuildRecord(name, node, sources) {
  const { projectDeviceParts } = await import('./device-identity.js');
  return buildRecord(node, sources, await fileHashes(name, sources), (await projectDeviceParts(name))[node.id] ?? null);
}

/** The node's record written (`record`: takeBuildRecord's), in its build's folder. */
export async function writeBuildRecord(name, node, record) {
  await fs.writeFile(P.safeJoin(P.projectDir(name), recordPath(node)), JSON.stringify(record, null, 2) + '\n');
}

/**
 * A build folder `root` emptied before a build, but for the record of its last build (#7947): a build that fails leaves
 * it, so the node's image stays the last good build's, out of date once a source changed since, and the next run builds
 * it again (its image with no record would run as one written by hand, never rebuilt).
 */
export async function emptyBuildFolder(root) {
  const keep = path.join(root, RECORD);
  const record = await fs.readFile(keep).catch(() => null);
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(root, { recursive: true });
  if (record) await fs.writeFile(keep, record);
}

async function readRecord(name, node) {
  const text = await fs.readFile(P.safeJoin(P.projectDir(name), recordPath(node)), 'utf8').catch(() => null);
  try { return text == null ? null : JSON.parse(text); } catch { return null; }
}

/** The project `name`'s System: { pj, files, file (its document's path), text, model }; the error when it has none. */
export async function projectSystemOf(name) {
  const pj = await P.readProject(name);
  const files = await P.fileTree(name);
  const file = benchFileOf(files);
  const texts = await benchTexts(name, files, file), text = file ? texts[file] : '';
  const r = projectBenchModel(pj, { files, texts });
  if (r.error) throw new P.HttpError(400, `${r.system}: ${r.error}`);
  if (!r.model || r.implicit) throw new P.HttpError(400, `the project '${name}' has no device on its bench: a build plan is a bench's`);
  // (each FPGA node's pins its constraints file's, #5581)
  const pinned = withNodePins(r.model, await constraintsTexts(name, r.model, files)).system;
  // (a bench-only project's: its bench's cables among its links, as it runs, #6477)
  let model = pinned;
  if (file) {
    const [{ withCableLinks }, { normalizeCircuit }, { partDef }] = await Promise.all([import('../core/circuit-cables.js'), import('../core/circuit.js'), import('../core/circuit-parts.js')]);
    const bench = pinned.nodes.find(n => n.circuit === file);
    // (its sub-circuits' cables too, #7716)
    if (bench) model = withCableLinks(pinned, { [bench.id]: flattenBench(normalizeCircuit(JSON.parse(text)), texts).model }, { isBoard: t => isNodePart(partDef(t)) });
  }
  return { pj, files, file, text, model };
}

/** The plan of the System `model` of the project `name` (its files `files`): core/bench-plan.js systemBuildPlan's, its
 *  sketches' compiler server/avr-compile.js sketchCompiler's, as the build's. */
export async function planOf(name, model, files) {
  // (an Arduino's sketch: the compiler that builds it here, Silinx's avr-gcc or arduino-cli, #6123)
  const sketch = (await (await import('./avr-compile.js')).sketchCompiler()).kind;
  // (the Library's modules an FPGA device lists: their files among its sources, #9572)
  const modules = listsLibrary(model) ? await (await import('../core/rename-module.js')).projectModules(P, name, { all: true }) : [];
  const first = systemBuildPlan(model, { files, exists: new Set(files), sketch, modules });
  const sources = [...new Set(first.nodes.flatMap(e => e.sources))];
  const hashes = await fileHashes(name, sources);
  const records = {}, exists = new Set(files);
  for (const n of model.nodes.filter(x => first.nodes.some(e => e.id === x.id))) {
    records[n.id] = await readRecord(name, n);
    const img = first.nodes.find(e => e.id === n.id).image;
    if (img && /^build\//.test(img) && await fs.stat(P.safeJoin(P.projectDir(name), img)).then(s => s.isFile(), () => false)) exists.add(img);
  }
  const parts = await (await import('./device-identity.js')).projectDeviceParts(name);
  return systemBuildPlan(model, { files, hashes, records, exists, sketch, modules, parts });
}

/** The project `name`'s System's build plan. */
export async function readBuildPlan(name) {
  const { model, files } = await projectSystemOf(name);
  return planOf(name, model, files);
}
