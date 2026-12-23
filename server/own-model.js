// A lone FPGA's netlist models in the MCP server's try_it and set_process_properties (#8118), as the interface's
// (web/js/try-own-model.js): the models its project's flow makes, its Try it Properties' (core/bench-models.js), and its
// netlist's file, the project's own build's, made by run_process' process when it is not made yet, made again when a design
// source, its constraints or its device changed since.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { MODEL_PROCESS, silinxFlowOf, simModelsOfDevice } from './mcp-hdl.js';
import { MODEL_NAMES, ownModelFile, ownRunModels, ownTrySystem } from '../core/bench-models.js';

/** The models the flow of the project `pj` (its synthesis tool's) makes of its device. */
export const ownModelsMade = pj => (pj.device?.part ? simModelsOfDevice(pj.device, silinxFlowOf(pj)) : []);
/** The project `pj`'s lone FPGA's System for its Try it Properties, or null. */
export const ownTry = pj => ownTrySystem(pj, ownModelsMade(pj));
/** The models of its run on the System `sys` ({ id: model }): `model`, else its Try it Properties'. */
export const ownModels = (pj, sys, model = null) => ownRunModels(pj, ownModelsMade(pj), sys, model);

const same = (a, b) => ['part', 'package', 'speed'].every(k => String(a?.[k] ?? '').toLowerCase() === String(b?.[k] ?? '').toLowerCase());
const mtime = (name, f) => { try { return fs.statSync(path.join(P.projectDir(name), f)).mtimeMs; } catch { return 0; } };

// whether the netlist `file` made with the reports `rep` is older than what it is made from
function outOfDate(name, pj, rep, file) {
  const from = [...(pj.files || []).filter(f => f.role !== 'sim').map(f => f.path), pj.constraints].filter(Boolean);
  return !same(rep.device, pj.device) || from.some(f => mtime(name, f) > mtime(name, file));
}

/** The netlist's path of the model `m` of the lone FPGA `id` of the project `name`, made first or again if need be, its line
 *  added to `said` (`run`: the run's name); the tool's error when it cannot be made. */
export async function ownNetlist(name, id, m, { said, run }) {
  const { projectReports } = await import('./impl-routes.js');
  const pj = await P.readProject(name), what = `${id}'s ${MODEL_NAMES[m].toLowerCase()} model`;
  const read = async () => { const rep = await projectReports(name).catch(() => null); const file = rep?.top === pj.top ? ownModelFile(rep, m) : null; return { rep, file: file && mtime(name, file) ? file : null }; };   // (its file gone: not made)
  const { rep, file } = await read();
  const stale = !!file && outOfDate(name, pj, rep, file);
  if (file && !stale) return file;
  const { runProcess } = await import('./mcp-processes.js');
  const r = await runProcess(name, MODEL_PROCESS[m]);
  if (!r.ok) throw toolError(`${run}: ${what} could not be made (run_process ${MODEL_PROCESS[m]}): ${r.errors.slice(0, 3).join('; ') || 'see run_process'}`);
  const made = (await read()).file;
  if (!made) throw toolError(`${run}: ${id}'s flow made no ${MODEL_NAMES[m].toLowerCase()} model`);
  said.push(stale ? `${run}: ${what} was out of date: its flow made it again.` : `${run}: ${what} was not made yet: its flow made it first.`);
  return made;
}
