// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// An FPGA device of the bench implemented in the browser edition (#7984): the job of web/js/api-local.js's implement
// with a `node`, as the local server's (server/bench-implement.js startNodeImplementation): the same devices and
// refusals (core/bench-fpga-build.js), the same lines; each device built as a project of its own (core/bench-fpga-project.js
// nodeProject: its module the top, its board's device, its constraints file, its folder's files and its Library
// modules', #5488, #7197) by the Silinx toolchain in this browser, its outputs in build/nodes/<id>/ (its bitstream
// build/nodes/<id>/build/<module>.bit, Program's), kept with the browser's build (in a workspace folder, written there
// too), and the record of what it was built from (core/bench-plan.js buildRecord) written as the local server writes it.
import { benchFileOf } from '../../core/bench-doc.js';
import { benchConstraintsPaths, benchFpgaModel, benchFpgaNodes } from '../../core/bench-fpga-build.js';
import { builtNode } from '../../core/library-used.js';
import { listedFiles, nodeConstraints, nodeDevice, nodeProject, nodeRefusal, noConstraints, onWhat } from '../../core/bench-fpga-project.js';
import { deviceLibraryFiles, withLibraryFiles } from '../../core/library-hdl.js';
import { nodeConstraintsPath } from '../../core/bench-constraints.js';
import { benchTopError, topFiles } from '../../core/bench-top.js';
import { relInNode } from '../../core/bench-layout.js';
import { buildRecord, buildRecordPath, fpgaBuildSources } from '../../core/bench-plan.js';
import { textHashes } from '../../core/bench-plan-read.js';
import { iseOnlyDevice, iseOnlyMessage } from '../../core/family-profile.js';
import { MODEL_VERSION, experimentalDevice, noFlowMessage, noOpenFlowMessage, openFlowDevice, vivadoDevice } from '../../packages/silinx-fpga/src/parts.js';
import { BUILD_VIEW, readBuildView, removeOldOutputs, saveBuildView } from './project-store.js';

// (the flow's worker, loaded with the first run: a test gives its own)
const runBrowserFlow = (o) => import('./open-flow-browser.js').then((m) => m.runBrowserFlow(o));
const CIRCUIT = /\.circ\.json$/i;

/** Why this browser does not implement the device `device` (its family has no back end of the Silinx toolchain), or null: an
 *  experimental family's, Vivado's alone (#3895), an ISE family's (#6940). */
export function pageFlowRefusal(device) {
  if (openFlowDevice(device) && !iseOnlyDevice(device)) return null;
  if (iseOnlyDevice(device)) return iseOnlyMessage(device);
  if (vivadoDevice(device)) return noOpenFlowMessage(device);
  return experimentalDevice(device) ? noFlowMessage(device) : null;
}

/** The folder an FPGA device of the bench is built in, the project's path (its own build/ inside). */
const nodeBuildDir = (id) => `build/nodes/${id}`;

// the project `p` ({ json, files }) its System and its FPGA nodes, or throws why (the local server's systemOf)
export function systemOf(name, p) {
  const paths = Object.keys(p.files), doc = benchFileOf(paths);
  const texts = doc ? Object.fromEntries([doc, ...(CIRCUIT.test(doc) ? paths.filter((f) => f !== doc && CIRCUIT.test(f) && !f.startsWith('build/')) : [])].map((f) => [f, p.files[f] ?? ''])) : {};
  const m = benchFpgaModel(p.json, name, { files: paths, texts });
  if (m.error) throw new Error(m.error);
  const constraints = Object.fromEntries(benchConstraintsPaths(m.model, paths).map((f) => [f, p.files[f]]).filter(([, t]) => typeof t === 'string'));
  return { paths, nodes: benchFpgaNodes(p.json, m.model, { files: paths, texts, constraints }) };
}

// the node's module's ports, as the constraints read them (its folder's sources only, #5488)
// (a node with no id, a device alone's, #9683: the whole project's sources)
export async function portsOf(node, sources) {
  const [{ compile, elaborate }, { primitiveSources }, { ucfPort }] = await Promise.all([import('../../core/compile.js'), import('../../core/unisim.js'), import('../../core/board-constraints.js')]);
  const design = sources.filter((x) => !x.missing && (x.lang === 'vhdl' || x.lang === 'verilog') && (x.role || 'design') === 'design' && (node.id == null || relInNode(x.path, node.id) != null));
  const d = elaborate(compile([...primitiveSources(design), ...design]), node.module);
  if (!d.top) throw new Error(`the module '${node.module}' does not elaborate: ${(d.diags || []).find((x) => x.severity === 'error')?.message || 'it has errors'}`);
  return d.top.ports.map(ucfPort);
}

/**
 * implement(name, { steps, node }) for an FPGA device of the bench in the browser edition: { job } once its checks pass,
 * else throws their message, as the local server's route answers. `load(name)` the project as api-local reads it ({ json,
 * files }), `sources(name)` its sources with their texts, `addJob(job)` and `jobId()` api-local's, `buildOf(name)` this
 * session's build, `folder()` the workspace folder's store (or null), `writeFile(name, path, text)` a file of the project,
 * `reportsOf(project, report)` build/reports.json's shape, `run` the flow (runBrowserFlow; a test's).
 */
export function localNodeImplement({ load, sources, addJob, jobId, buildOf, folder, writeFile, reportsOf, resources, run }) {
  const running = new Map();   // project -> job
  return async (name, { steps, node, checked = false } = {}) => {
    const p = await load(name);
    const { paths, nodes } = systemOf(name, p);
    const chosen = node === '*' ? nodes : nodes.filter((n) => n.id === node);
    if (node !== '*' && !chosen.length) throw new Error(`no FPGA '${node}' on the bench of '${name}' (${nodes.map((n) => n.id).join(', ') || 'none'})`);
    if (!chosen.length) throw new Error(`the bench of '${name}' has no FPGA`);
    const was = running.get(name.toLowerCase());
    if (was?.status === 'running') throw new Error(`an implementation of '${name}' is already running (job ${was.id}); wait for it or cancel it`);
    const job = addJob({ id: jobId(), kind: 'implement', project: name, status: 'running', lines: [], next: 0, error: null });
    running.set(name.toLowerCase(), job);
    const push = (l) => { job.lines.push(l); job.next = job.lines.length; };
    const ctl = new AbortController();
    job.cancel = () => ctl.abort();
    const ctx = { name, p, paths, steps, checked, push, signal: ctl.signal, sources, buildOf, folder, writeFile, reportsOf, resources, run };
    (async () => {
      const failed = [];
      for (const n of chosen) {
        try { await implementOne(ctx, n); push(`${n.id}: done.`); }
        catch (e) { if (job.cancelled) throw Object.assign(new Error('cancelled by user'), { cancelled: true }); failed.push(n.id); push(`ERROR: ${n.id}: ${e.message}`); }
      }
      if (failed.length) throw new Error(`the device(s) ${failed.join(', ')} failed`);
      job.result = { nodes: chosen.map((n) => n.id) };
    })().then(() => { job.status = 'ok'; }, (e) => { job.status = 'error'; job.error = e.cancelled ? 'cancelled by user' : e.message; });
    return { job: job.id };
  };
}

/** One node made ready (its folder's files, its constraints) and implemented, as the local server's implementOne (Build
 *  All's too, #7988: web/js/api-local-build.js). */
export async function implementOne({ name, p, paths, steps, checked = false, push, signal, sources, buildOf, folder = () => null, writeFile, reportsOf, resources = () => null, run = runBrowserFlow }, node) {
  const why = nodeRefusal(node, { pins: false }) || pageFlowRefusal(nodeDevice(node));
  if (why) throw new Error(why);
  let srcs = null;
  const off = node.module ? benchTopError(node, topFiles(node.module, (srcs ||= await sources(name)), paths)) : null;   // (its top the bench's, #10770)
  if (off) throw new Error(off);
  // (the Library modules its top uses and it does not list: listed, with them, #11288, as the local server's)
  const store = { readSources: async () => (srcs ||= await sources(name)), readFile: async (n, f) => p.files[f], writeFile: async (n, f, t) => { await writeFile(n, f, t); p.files[f] = t; } };
  node = await builtNode(store, name, node, push);
  const ports = async () => portsOf(node, srcs ||= await sources(name));
  // (its constraints file as it is, #5581; a document of before, its pins in it: a file made from them, as before)
  // (no module, a Zynq's EMIO lines alone, #9657: a file of its own, of theirs, one left of a module not read)
  const file = nodeConstraintsPath(node, paths), has = !!node.module && typeof p.files[file] === 'string';
  const c = has ? { path: file, own: true } : noConstraints(node) ? { path: null, own: true } : nodeConstraints(node, node.module ? await ports() : []);
  // (the Library's modules it lists, #7197: their files with it, at their paths)
  const modules = node.modules?.length ? await (await import('../../core/rename-module.js')).projectModules({ readSources: async () => (srcs ||= await sources(name)) }, name, { all: true }) : [], listed = listedFiles(node, modules);
  // (what it is built from, for the build plan and its netlist models, #9827: its sources as they are now, the Library's too, #9572)
  const from = fpgaBuildSources(paths, node, modules), record = buildRecord(node, from, await textHashes(from, (f) => p.files[f]), (await import('./api-local-boards.js')).partsOf(p.files)[node.id]), recordAt = buildRecordPath(node);
  // (the node's folder alone, #5488: its files at their paths, another node's not built with it)
  const files = Object.fromEntries(Object.entries(p.files).filter(([f]) => relInNode(f, node.id) != null));
  if (!c.own) files[c.path] = c.text;
  // (a Library drawing's HDL in its language and VHDL standard, #7837: core/library-hdl.js)
  const lib = await deviceLibraryFiles(p.json, node, listed.files, { paths, read: async (f) => p.files[f], modules: async () => (await import('../../core/rename-module.js')).projectModules({ readSources: async () => (srcs ||= await sources(name)) }, name) });
  for (const f of listed.files) files[f] = p.files[f];
  for (const m of lib.made) { delete files[m.replaces]; files[m.path] = m.text; }
  for (const m of listed.missing) push(`WARNING: ${node.id}: its module ${m} (its Modules) is no module of the Library (lib/)`);
  if (listed.files.length) push(`${node.id}: its Library modules: ${lib.files.join(', ')}`);
  for (const l of lib.lines) push(l);
  const plain = withLibraryFiles(nodeProject(p.json, node, c.path, listed.files), lib.made);
  // (a Zynq node's PL top, #4688, #9245, as the local server's)
  const ps = node.psMap || node.psFn || node.psEmio ? await (await import('../../core/zynq-pl-build.js')).nodePlTop(node, { ports, read: async (f) => p.files[f] ?? '' }) : null;
  if (ps) for (const f of [ps, ...ps.extra]) files[f.file] = f.text;
  if (ps?.constraints) files[c.path] += ps.constraints;
  const project = ps ? { ...plain, top: ps.top, files: [...plain.files, ...[...ps.extra, ps].map((f) => ({ path: f.file, lang: f.lang, role: 'design' }))] } : plain;
  const dir = nodeBuildDir(node.id);
  push(`${node.id}: ${node.module ? `its module ${node.module}` : 'no module of its own'} on ${onWhat(node)}, ${c.path ? `its constraints ${c.path}` : 'no constraints file'}${c.own ? '' : node.module ? ' from its pins' : ' from its EMIO lines'}, built in ${dir}/.`);
  if (ps) push(ps.said);
  // (its build of before gone, its record with it: a failure leaves no bitstream, and no model said up to date)
  const b = buildOf(name), fold = folder();
  for (const k of Object.keys(b.files)) if (k.startsWith(`${dir}/`)) delete b.files[k];
  if (b.nodeReports) delete b.nodeReports[node.id];
  if (b.nodeViews) delete b.nodeViews[node.id];
  if (fold) await removeOldOutputs(fold, name, [dir], push);
  if (p.files[recordAt] !== undefined) await writeFile(name, recordAt, '{}\n');
  const writes = [];
  let report = null;
  const res = await run({
    project, files, steps, signal, checked, onLine: push, resources: resources(project.device),
    onWrite: (path, data) => {
      b.files[`${dir}/${path}`] = data;
      if (fold) writes.push(fold.writeBuild(name, `${dir}/${path}`, data).catch((e) => push(`WARNING: ${dir}/${path} was not written into the workspace folder: ${e.message}`)));
    },
    onReport: (r) => { report = r; },
  });
  await Promise.all(writes);
  if (res.report) report = res.report;
  if (report) {
    (b.nodeReports ||= {})[node.id] = reportsOf(project, report);
    if (fold) await fold.writeBuild(name, `${dir}/build/reports.json`, JSON.stringify(b.nodeReports[node.id], null, 2) + '\n').catch(() => {});
  }
  // (its FPGA view's model, when the run made one, #11281)
  if (res.view) {
    (b.nodeViews ||= {})[node.id] = res.view;
    if (fold) await saveBuildView(fold, name, `${dir}/${BUILD_VIEW}`, res.view, MODEL_VERSION).catch(() => {});
  }
  if (!res.ok) throw new Error(`Silinx toolchain failed${res.error ? `: ${res.error}` : ''}`);
  await writeFile(name, recordAt, JSON.stringify(record, null, 2) + '\n');
}

/** An FPGA device's reports (#5632) in the browser edition: this session's build's, else its workspace folder's
 *  (build/nodes/<id>/build/reports.json, `read(path)`), with { node, module, dir }; { available: false, … } before its
 *  first run. */
export async function localNodeReports(b, id, read) {
  const dir = `${nodeBuildDir(id)}/build`;
  let r = b?.nodeReports?.[id] || null;
  if (!r) { const t = await read(`${dir}/reports.json`); try { r = t ? JSON.parse(typeof t === 'string' ? t : new TextDecoder().decode(t)) : null; } catch { r = null; } }
  return r ? { ...r, node: id, module: r.top ?? null, dir } : { available: false, node: id, module: null, dir };
}

/** An FPGA device's implemented design (its FPGA view's model, #11281): this session's build's, else its workspace folder's (`folder`:
 *  its store, or null), of the design its reports say routed. */
export async function localNodeView(b, name, id, folder) {
  const view = b?.nodeViews?.[id] ?? (folder ? await readBuildView(folder, name, `${nodeBuildDir(id)}/${BUILD_VIEW}`, MODEL_VERSION) : null);
  return view || { available: false, reason: 'no-ncd' };
}
