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
import { nodeConstraints, nodeProject, nodeRefusal, listedFiles } from '../core/bench-fpga-project.js';
import { ucfPort } from '../core/board-constraints.js';
import { relInNode } from '../core/bench-layout.js';
import { fpgaBuildSources } from '../core/bench-plan.js';
import { nodeConstraintsPath } from '../core/bench-constraints.js';
import { constraintsTexts } from './bench-constraints.js';
import { takeBuildRecord, writeBuildRecord } from './bench-plan.js';
import { readRegmap } from '../core/regmap.js';
import { zynqPlTop } from '../core/zynq-pl-top.js';
import { baseLang } from '../core/bench-layout.js';
import { readOwn } from './own-files.js';
import { benchTexts } from './bench-texts.js';
import { deviceLibraryFiles, withLibraryFiles } from '../core/library-hdl.js';

const running = new Map();   // project -> job id
/** The implementation of the project `name` running, its job, or null (one build of a project at a time, #5489). */
export const runningImplementation = name => { const j = getJob(running.get(name.toLowerCase())); return j?.status === 'running' ? j : null; };

/** The folder a node is built in (its own build/ inside). */
// (a second guard, #5446: its id an identifier already, nodeRefusal; the folder inside build/nodes/, never build/nodes/ itself)
function nodeDir(name, id) {
  const root = path.join(P.projectDir(name), 'build', 'nodes'), dir = P.safeJoin(root, String(id));
  if (path.resolve(dir) === path.resolve(root)) throw new P.HttpError(400, 'path escapes project');
  return dir;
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

/**
 * The FPGA node `id`'s reports (#5632): its build folder's (build/nodes/<id>/build/reports.json, the Silinx toolchain's),
 * with { node, module, dir (its build folder, the project's path) }; { available: false, node, module, dir } before its
 * first run. A node that is no FPGA node of the System refused.
 */
export async function nodeReports(name, id) {
  const { nodes } = await systemOf(name);
  const node = nodes.find(n => n.id === id);
  if (!node) throw new P.HttpError(400, `no FPGA '${id}' on the bench of '${name}' (${nodes.map(n => n.id).join(', ') || 'none'})`);
  const at = { node: node.id, module: node.module, dir: `build/nodes/${node.id}/build` };
  // (no link on its way from the project's folder, #6931)
  const root = P.projectDir(name), file = path.relative(root, path.join(nodeDir(name, node.id), 'build', 'reports.json'));
  try { return { ...JSON.parse(await readOwn(root, file, 'utf8')), ...at }; }
  catch { return { available: false, ...at }; }
}

// the node's module's ports, as the constraints read them (its folder's sources only, #5488)
async function portsOf(name, pj, node) {
  const mod = node.module;
  const { compile, elaborate } = await import('../core/compile.js');
  const { primitiveSources } = await import('../core/unisim.js');
  const { viewSourcesOf } = await import('./mcp-util.js');
  const design = (await viewSourcesOf(name, pj, false)).filter(x => (x.role || 'design') === 'design' && relInNode(x.path, node.id) != null);
  const d = elaborate(compile([...primitiveSources(design), ...design]), mod);
  if (!d.top) throw new Error(`the module '${mod}' does not elaborate: ${(d.diags || []).find(x => x.severity === 'error')?.message || 'it has errors'}`);
  return d.top.ports.map(ucfPort);
}

// a Zynq node's PL top with its PS–PL register map (#4688, core/zynq-ps-map.js): the top Silinx writes (the PS7, its M_AXI_GP0 on
// the map's AXI4-Lite slave, the module; its PS's fixed IO left out, the Silinx toolchain's), written into the node's build
// folder and built in place of its module: { file, top, lang }; null with no map; an error the map's or the wiring's
async function psMapTop(name, pj, node, dir) {
  if (!node.psMap) return null;
  const r = readRegmap(await P.readFile(name, node.psMap).catch(() => ''));
  if (r.error) throw new Error(`${node.psMap}: ${r.error}`);
  const lang = baseLang(node) === 'verilog' ? 'verilog' : 'vhdl';
  const t = zynqPlTop({ module: { name: node.module, ports: await portsOf(name, pj, node) }, map: r.regmap, pins: node.pins || {}, lang, fixedIo: false });
  if (t.errors.length) throw new Error(`${node.id}: ${t.errors.join('; ')}`);
  const file = `${node.id}/${t.file}`;
  await fs.writeFile(P.safeJoin(dir, file), t.code);
  return { file, top: t.top, lang };
}

// one node made ready in its folder (the project's files copied, its constraints written) and implemented
export async function implementOne(job, name, pj, node, steps) {
  const why = nodeRefusal(node);
  if (why) throw new Error(why);
  // (its constraints file as it is, #5581; a document of before, its pins in it: a file made from them, as before)
  const file = nodeConstraintsPath(node), has = await fs.stat(P.safeJoin(P.projectDir(name), file)).then(st => st.isFile(), () => false);
  const c = has ? { path: file, own: true } : nodeConstraints(node, await portsOf(name, pj, node));
  // (the Library's modules it lists, #7197: their files with it, at their paths)
  const modules = node.modules?.length ? await (await import('../core/rename-module.js')).projectModules(P, name) : [], listed = listedFiles(node, modules);
  // (what its bitstream is built from, for the System's build plan, #5489: its sources as they are now, the Library's too, #9572)
  const record = !steps?.length || steps.includes('bitgen') ? await takeBuildRecord(name, node, fpgaBuildSources(await P.fileTree(name), node, modules)) : null;
  const dir = nodeDir(name, node.id), src = P.projectDir(name);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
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
  const plain = withLibraryFiles(nodeProject(pj, node, c.path, listed.files), lib.made), ps = await psMapTop(name, pj, node, dir);
  const project = ps ? { ...plain, top: ps.top, files: [...plain.files, { path: ps.file, lang: ps.lang, role: 'design' }] } : plain;
  job.log(`${node.id}: its module ${node.module} on ${node.board}${node.variant ? ` (${node.variant})` : ''}, its constraints ${c.path}${c.own ? '' : ' from its pins'}, built in build/nodes/${node.id}/.`);
  if (ps) job.log(`${node.id}: its PL's top ${ps.top} (${ps.file}), written by Silinx: the PS7, its M_AXI_GP0 on the registers of ${node.psMap}, and ${node.module}.`);
  const out = await runOpenImplementation(job, { project, projectDir: dir, steps: openSteps(steps, { family: openFamilyOf(deviceFamily(project.device)) }) });
  if (record) await writeBuildRecord(name, node, record);
  return out;
}

/**
 * A job implementing the FPGA node `node` of the project `name` (its id), or every one of them (`node` '*': Implement
 * System), one after another, by the Silinx toolchain: its steps `steps` (the implement route's). A node that fails
 * is said and the next one goes on; the job fails when one did.
 */
export async function startNodeImplementation(name, { node, steps, toolchain } = {}) {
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
      try { await implementOne(j, name, pj, n, steps); j.log(`${n.id}: done.`); }
      catch (e) { failed.push(n.id); j.log(`ERROR: ${n.id}: ${e.message}`); }
    }
    if (failed.length) throw new Error(`the device(s) ${failed.join(', ')} failed`);
    return { nodes: chosen.map(n => n.id) };
  }, { meta: { project: name, node, steps, toolchain: 'silinx' } });
  running.set(key, job.id);
  return job;
}
