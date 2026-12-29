// Silinx - a System's FPGA nodes implemented, each on its own board (#5446, roadmap #4695's phase 3, docs/SPECIFICATION.md):
// a node's Implement and Implement Bench (every FPGA node, one after another), for the interface (POST
// /projects/:p/implement with { node }) and the MCP's run_process (node). Each node is built as a project of its own
// (core/bench-fpga-project.js nodeProject: its module the top, its board's device, its constraints file, #5581: its folder's) in a
// folder of its own, build/nodes/<id>/ (the node's folder, <id>/, copied there, #5488; its own build/ inside), by the Silinx toolchain;
// the project's build/ and silinx.json are not touched.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { createJob, getJob } from './jobs.js';
import { runOpenImplementation, openSteps } from './open-flow.js';
import { openFamilyOf, deviceFamily } from '../packages/silinx-fpga/src/parts.js';
import { benchFpgaModel, benchFpgaNodes } from '../core/bench-fpga-build.js';
import { benchFileOf } from '../core/bench-doc.js';
import { nodeConstraints, nodeProject, nodeRefusal, listedFiles, noConstraints, onWhat } from '../core/bench-fpga-project.js';
import { builtNode } from '../core/library-used.js';
import { benchTopError, topFiles } from '../core/bench-top.js';
import { ucfPort } from '../core/board-constraints.js';
import { relInNode } from '../core/bench-layout.js';
import { fpgaBuildSources } from '../core/bench-plan.js';
import { nodeConstraintsPath } from '../core/bench-constraints.js';
import { constraintsTexts } from './bench-constraints.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { builtTop, psAloneName, psTopName } from '../core/project-devices.js';
import { nodePlTop } from '../core/zynq-pl-build.js';
import { readOwn, writeOwn } from './own-files.js';
import { benchTexts } from './bench-texts.js';
import { buildFolder } from './build-folder.js';
import { deviceLibraryFiles, withLibraryFiles } from '../core/library-hdl.js';

const running = new Map();   // project -> job id
/** The implementation of the project `name` running, its job, or null (one build of a project at a time, #5489). */
export const runningImplementation = name => { const j = getJob(running.get(name.toLowerCase())); return j?.status === 'running' ? j : null; };

/** The folder a node is built in (its own build/ inside), the project's path. */
// (a second guard, #5446: its id an identifier already, nodeRefusal; the folder inside build/nodes/, never build/nodes/ itself)
function nodeDir(id) {
  if (!/^\w+$/.test(String(id))) throw new P.HttpError(400, 'path escapes project');
  return `build/nodes/${id}`;
}

// the project's System (its document read) and its FPGA nodes (core/bench-fpga-build.js, the browser edition's too, #7984);
// the error when its top is no System
async function systemOf(name) {
  const pj = await P.readProject(name);
  const files = await P.fileTree(name);
  const texts = await benchTexts(name, files, benchFileOf(files));
  const m = benchFpgaModel(pj, name, { files, texts });
  if (m.error) throw new P.HttpError(400, m.error);
  // (each FPGA node's pins its constraints file's, #5581)
  return { pj, nodes: benchFpgaNodes(pj, m.model, { files, texts, constraints: await constraintsTexts(name, m.model, files) }) };
}

// the FPGA node `id` of the project's System, or refused
async function nodeOf(name, id) {
  const { pj, nodes } = await systemOf(name), node = nodes.find(n => n.id === id);
  if (!node) throw new P.HttpError(400, `no FPGA '${id}' on the bench of '${name}' (${nodes.map(n => n.id).join(', ') || 'none'})`);
  return { pj, node };
}
const buildDirOf = node => `${nodeDir(node.id)}/build`;
/** The FPGA node `id`'s build (#11281): { project (as it is built: its module the top, its board's device), dir (its build folder, the
 *  project's path), module (its own top, or null) }; refused as nodeReports. */
export async function nodeBuild(name, id) {
  const { pj, node } = await nodeOf(name, id), project = nodeProject(pj, node, nodeConstraintsPath(node, await P.fileTree(name)));
  return { project: node.module ? project : { ...project, top: builtTop(project) || psTopName(psAloneName(node)) }, dir: buildDirOf(node), module: node.module || null, variant: node.variant };
}

/**
 * The FPGA node `id`'s reports (#5632): its build folder's (build/nodes/<id>/build/reports.json, the Silinx toolchain's),
 * with { node, module (the top it was built from), dir (its build folder, the project's path) }; { available: false, node, module, dir } before its
 * first run. A node that is no FPGA node of the System refused.
 */
export async function nodeReports(name, id) {
  const { node } = await nodeOf(name, id);
  const at = { node: node.id, module: node.module, dir: buildDirOf(node) };
  // (no link on its way from the project's folder, #6931)
  const root = P.projectDir(name), file = `${at.dir}/reports.json`;
  // (its reports named by the top it was built from, a Zynq's <module>_zynq, #10043; as the browser edition's localNodeReports)
  try { const r = JSON.parse(await readOwn(root, file, 'utf8')); return { ...r, ...at, module: r.top ?? node.module }; }
  catch { return { available: false, ...at }; }
}

// the node's module's ports, as the constraints read them (its folder's sources only, #5488)
// (a node with no id, a device alone's, #9683: the whole project's sources)
export async function portsOf(name, pj, node) {
  const mod = node.module;
  const { compile, elaborate } = await import('../core/compile.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const { viewSourcesOf } = await import('./mcp-util.js');
  const design = (await viewSourcesOf(name, pj, false)).filter(x => (x.role || 'design') === 'design' && (node.id == null || relInNode(x.path, node.id) != null));
  const d = elaborate(compile([...primitiveSources(design), ...design]), mod);
  if (!d.top) throw new Error(`the module '${mod}' does not elaborate: ${(d.diags || []).find(x => x.severity === 'error')?.message || 'it has errors'}`);
  return d.top.ports.map(ucfPort);
}

// one node made ready in its folder (the project's files copied, its constraints written) and implemented (`checked`: its Check
// Syntax has said its design's warnings, #11158)
export async function implementOne(job, name, pj, node, steps, { checked = false } = {}) {
  const why = nodeRefusal(node, { pins: false });
  if (why) throw new Error(why);
  const off = node.module ? benchTopError(node, topFiles(node.module, await P.readSources(name), await P.fileTree(name))) : null;   // (its top the bench's, #10770)
  if (off) throw new Error(off);
  // (the Library modules its top uses and it does not list: listed, with them, #11288: core/library-used.js)
  node = await builtNode(P, name, node, l => job.log(l));
  // (its constraints file as it is, #5581; a document of before, its pins in it: a file made from them, as before)
  // (no module, a Zynq's EMIO lines alone, #9657: a file of its own, of theirs, one left of a module not read)
  const file = nodeConstraintsPath(node, await P.fileTree(name)), has = !!node.module && await fs.stat(P.safeJoin(P.projectDir(name), file)).then(st => st.isFile(), () => false);
  const c = has ? { path: file, own: true } : noConstraints(node) ? { path: null, own: true } : nodeConstraints(node, node.module ? await portsOf(name, pj, node) : []);
  // (the Library's modules it lists, #7197: their files with it, at their paths)
  const modules = node.modules?.length ? await (await import('../core/rename-module.js')).projectModules(P, name, { all: true }) : [], listed = listedFiles(node, modules);
  // (what it is built from, for the System's build plan, #5489, and its netlist models, #9827: its sources as they are now,
  // the Library's too, #9572)
  const record = await takeBuildRecord(name, node, fpgaBuildSources(await P.fileTree(name), node, modules));
  // (its last capture kept, as a device alone's is, #11281: server/ila-board.js)
  const src = P.projectDir(name), captured = `${nodeDir(node.id)}/capture.json`, capture = await readOwn(src, captured, 'utf8').catch(() => null);
  const dir = await buildFolder(name, nodeDir(node.id));
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  if (capture != null) await writeOwn(src, captured, capture);
  // (the node's folder alone, #5488: its files at their paths, another node's not built with it)
  const own = P.safeJoin(src, node.id);
  if (await fs.stat(own).then(st => st.isDirectory(), () => false)) await fs.cp(own, P.safeJoin(dir, node.id), { recursive: true });
  if (!c.own) await fs.writeFile(P.safeJoin(dir, c.path), c.text);
  // (a Library drawing's HDL in its language and VHDL standard, #7837: core/library-hdl.js)
  const lib = await deviceLibraryFiles(pj, node, listed.files, { paths: await P.fileTree(name), read: f => P.readFile(name, f), modules: async () => (await import('../core/rename-module.js')).projectModules(P, name) });
  const made = new Map(lib.made.map(x => [x.replaces, x]));
  for (const f of listed.files) {
    const m = made.get(f), to = P.safeJoin(dir, m ? m.path : f);
    await fs.mkdir(path.dirname(to), { recursive: true });
    if (m) await fs.writeFile(to, m.text); else await fs.copyFile(P.safeJoin(src, f), to);
  }
  for (const m of listed.missing) job.log(`WARNING: ${node.id}: its module ${m} (its Modules) is no module of the Library (lib/)`);
  if (listed.files.length) job.log(`${node.id}: its Library modules: ${lib.files.join(', ')}`);
  for (const l of lib.lines) job.log(l);
  const plain = withLibraryFiles(nodeProject(pj, node, c.path, listed.files), lib.made);
  // (a Zynq node's PL top, with its register map, its function in the PL or its PS's EMIO lines, #4688, #9245, #9246: written in its build folder, the
  // lines' pins added to the constraints file's copy there)
  const ps = await nodePlTop(node, { ports: () => portsOf(name, pj, node), read: f => P.readFile(name, f).catch(() => '') });
  if (ps) for (const f of [ps, ...ps.extra]) await fs.writeFile(P.safeJoin(dir, f.file), f.text);
  if (ps?.constraints) await fs.appendFile(P.safeJoin(dir, c.path), ps.constraints);
  const project = ps ? { ...plain, top: ps.top, files: [...plain.files, ...[...ps.extra, ps].map(f => ({ path: f.file, lang: f.lang, role: 'design' }))] } : plain;
  job.log(`${node.id}: ${node.module ? `its module ${node.module}` : 'no module of its own'} on ${onWhat(node)}, ${c.path ? `its constraints ${c.path}` : 'no constraints file'}${c.own ? '' : node.module ? ' from its pins' : ' from its EMIO lines'}, built in build/nodes/${node.id}/.`);
  if (ps) job.log(ps.said);
  const out = await runOpenImplementation(job, { project, projectDir: dir, steps: openSteps(steps, { family: openFamilyOf(deviceFamily(project.device)) }), checked });
  await writeBuildRecord(name, node, record);
  return out;
}

/**
 * A job implementing the FPGA node `node` of the project `name` (its id), or every one of them (`node` '*': Implement
 * System), one after another, by the Silinx toolchain: its steps `steps` (the implement route's). A node that fails
 * is said and the next one goes on; the job fails when one did.
 */
export async function startNodeImplementation(name, { node, steps, toolchain, checked = false } = {}) {
  if (toolchain && !['silinx', 'open'].includes(toolchain)) throw new P.HttpError(400, 'an FPGA of a bench of several devices is implemented by the Silinx toolchain, for now');
  const { pj, nodes } = await systemOf(name);
  const chosen = node === '*' ? nodes : nodes.filter(n => n.id === node);
  if (node !== '*' && !chosen.length) throw new P.HttpError(400, `no FPGA '${node}' on the bench of '${name}' (${nodes.map(n => n.id).join(', ') || 'none'})`);
  if (!chosen.length) throw new P.HttpError(400, `the bench of '${name}' has no FPGA`);
  const key = name.toLowerCase();
  const was = running.get(key);
  if (was && getJob(was)?.status === 'running') throw new P.HttpError(409, `an implementation of '${name}' is already running (job ${was}); wait for it or cancel it`);
  const job = createJob('implement', async j => {
    const failed = [];
    for (const n of chosen) {
      try { await implementOne(j, name, pj, n, steps, { checked: !!checked }); j.log(`${n.id}: done.`); }
      catch (e) { failed.push(n.id); j.log(`ERROR: ${n.id}: ${e.message}`); }
    }
    if (failed.length) throw new Error(`the device(s) ${failed.join(', ')} failed`);
    return { nodes: chosen.map(n => n.id) };
  }, { meta: { project: name, node, steps, toolchain: 'silinx' } });
  running.set(key, job.id);
  return job;
}
