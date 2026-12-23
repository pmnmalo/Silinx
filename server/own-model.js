// A lone FPGA's netlist models in the MCP server's try_it and set_process_properties (#8118), as the interface's
// (web/js/try-own-model.js): the models its project's flow makes, its Try it Properties' (core/bench-models.js), and its
// netlist's file, the project's own build's, made by run_process' process when it is not made yet, made again when a source
// its build reads, its constraints or its device changed since, or one was removed; a bench's FPGA's netlist the same way
// (#9827), from its device's own build.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { MODEL_PROCESS, silinxFlowOf, simModelsOfDevice } from './mcp-hdl.js';
import { SOURCES_LIST, buildSources, listedSources } from './build-sources.js';
import { buildStale } from '../core/bench-plan.js';
import { MODEL_NAMES, nodeModelFile, nodeReportsPath, ownModelFile, ownRunModels, ownTrySystem } from '../core/bench-models.js';

/** The models the flow of the project `pj` (its synthesis tool's) makes of its device. */
export const ownModelsMade = pj => (pj.device?.part ? simModelsOfDevice(pj.device, silinxFlowOf(pj)) : []);
/** The project `pj`'s lone FPGA's System for its Try it Properties, or null. */
export const ownTry = pj => ownTrySystem(pj, ownModelsMade(pj));
/** The models of its run on the System `sys` ({ id: model }): `model`, else its Try it Properties'. */
export const ownModels = (pj, sys, model = null) => ownRunModels(pj, ownModelsMade(pj), sys, model);

const same = (a, b) => ['part', 'package', 'speed'].every(k => String(a?.[k] ?? '').toLowerCase() === String(b?.[k] ?? '').toLowerCase());
const mtime = (name, f) => { try { return fs.statSync(path.join(P.projectDir(name), f)).mtimeMs; } catch { return 0; } };

/** Whether the netlist `file` of the project `name` (`pj`), made with the reports `rep`, is older than what it is made from
 *  (server/build-sources.js: its HDL list's files, its devices' and the Library's, a drawing's its HDL file, its constraints,
 *  what its build reads beside them); made from others, one removed or added since (#9827: the list its build keeps); or made
 *  for another device. */
export async function modelOutOfDate(name, pj, rep, file) {
  if (!same(rep.device, pj.device)) return true;
  const at = mtime(name, file), now = await buildSources(P.projectDir(name), pj), was = await listedSources(P.projectDir(name));
  if (was && (was.join('\n') !== now.join('\n') || mtime(name, SOURCES_LIST) > at)) return true;   // (the list changed by a later run: of before it)
  return now.some(f => mtime(name, f) > at);
}

// the netlist of the model `m` of the FPGA `id`: `read()` its path (null: not made), `stale(file)`, made first or again by
// `run_process` (`node`: a bench's device), its line added to `said`; the tool's error when it cannot be made
async function netlist(name, id, m, { said, run, node, read, stale }) {
  const what = `${id}'s ${MODEL_NAMES[m].toLowerCase()} model`, there = await read(), old = !!there && await stale(there);
  if (there && !old) return there;
  const { runProcess } = await import('./mcp-processes.js');
  const r = await runProcess(name, MODEL_PROCESS[m], node ? { node } : {});
  if (!r.ok) throw toolError(`${run}: ${what} could not be made (run_process ${MODEL_PROCESS[m]}${node ? ` with node ${node}` : ''}): ${r.errors.slice(0, 3).join('; ') || 'see run_process'}`);
  const made = await read();
  if (!made) throw toolError(`${run}: ${id}'s flow made no ${MODEL_NAMES[m].toLowerCase()} model`);
  said.push(old ? `${run}: ${what} was out of date: its flow made it again.` : `${run}: ${what} was not made yet: its flow made it first.`);
  return made;
}
// (its file gone: not made)
const there = (name, file) => (file && mtime(name, file) ? file : null);

/** The netlist's path of the model `m` of the lone FPGA `id` of the project `name`, made first or again if need be, its line
 *  added to `said` (`run`: the run's name); the tool's error when it cannot be made. */
export async function ownNetlist(name, id, m, { said, run }) {
  const { projectReports } = await import('./impl-routes.js');
  const pj = await P.readProject(name);
  let rep = null;
  return netlist(name, id, m, { said, run, stale: file => modelOutOfDate(name, pj, rep, file),
    read: async () => { rep = await projectReports(name).catch(() => null); return rep?.top === pj.top ? there(name, ownModelFile(rep, m)) : null; } });
}

/** ownNetlist for the FPGA `id` of a bench of several devices (#9827): its build its own (build/nodes/<id>/), out of date by the
 *  record of what it was built from (core/bench-plan.js), as the interface's (web/js/bench-emu-open.js). */
export const nodeNetlist = (name, id, m, { said, run }) => netlist(name, id, m, { said, run, node: id,
  read: async () => { try { return there(name, nodeModelFile(JSON.parse(await P.readFile(name, nodeReportsPath(id))), id, m)); } catch { return null; } },
  stale: async () => { const e = (await (await import('./bench-plan.js')).readBuildPlan(name)).nodes.find(x => x.id === id); return !e || buildStale(e) !== null; } });
