// A lone FPGA's netlist models in the MCP server's try_it and set_process_properties (#8118), as the interface's
// (web/js/try-own-model.js): the models its project's flow makes, its Try it Properties' (core/bench-models.js), and its
// netlist's file, the project's own build's, made by run_process' process when it is not made yet, made again when a source
// its build reads, its constraints or its device changed since.
import fs from 'node:fs';
import path from 'node:path';
import * as P from './projects.js';
import { toolError } from './mcp-util.js';
import { MODEL_PROCESS, silinxFlowOf, simModelsOfDevice } from './mcp-hdl.js';
import { MEMORY_FILE } from '../core/flow-files.js';
import { ownBench } from '../core/project-devices.js';
import { isGeneratedSource } from '../core/view-hdl.js';
import { MODEL_NAMES, ownModelFile, ownRunModels, ownTrySystem } from '../core/bench-models.js';

/** The models the flow of the project `pj` (its synthesis tool's) makes of its device. */
export const ownModelsMade = pj => (pj.device?.part ? simModelsOfDevice(pj.device, silinxFlowOf(pj)) : []);
/** The project `pj`'s lone FPGA's System for its Try it Properties, or null. */
export const ownTry = pj => ownTrySystem(pj, ownModelsMade(pj));
/** The models of its run on the System `sys` ({ id: model }): `model`, else its Try it Properties'. */
export const ownModels = (pj, sys, model = null) => ownRunModels(pj, ownModelsMade(pj), sys, model);

const same = (a, b) => ['part', 'package', 'speed'].every(k => String(a?.[k] ?? '').toLowerCase() === String(b?.[k] ?? '').toLowerCase());
const mtime = (name, f) => { try { return fs.statSync(path.join(P.projectDir(name), f)).mtimeMs; } catch { return 0; } };

const INCLUDED = /\.(vh|svh|h|inc|vinc)$/i;   // (the headers a build copies, server/ise.js)

// what the project's build reads beside its HDL list (server/ise.js generateBuild): the drawings and C sources with no HDL file
// in the list (their HDL made in the build), the headers, the memory images
async function readBeside(name, pj) {
  const listed = new Map((pj.files || []).map(f => [f.path, f])), out = [];
  for (const f of await P.fileTree(name)) {
    if (/^build\//.test(f) || listed.get(f)?.role === 'sim' || (pj.excluded || []).includes(f) || ownBench(pj, f)) continue;
    if (INCLUDED.test(f) || MEMORY_FILE.test(f)) out.push(f);
    else if (isGeneratedSource(f)) {
      let made = null;
      try { made = JSON.parse(await P.readFile(name, f)).generatedFile; } catch { /* a C source, or not read */ }
      if (!listed.has(made)) out.push(f);   // (else its HDL file's time tells: made again before the tool runs, server/mcp-drawing-check.js)
    }
  }
  return out;
}

/** Whether the netlist `file` of the project `name` (`pj`), made with the reports `rep`, is older than what it is made from: its
 *  HDL list's files (its devices' and the Library's, a drawing's its HDL file), its constraints, what its build reads beside
 *  them; or made for another device. */
export async function modelOutOfDate(name, pj, rep, file) {
  if (!same(rep.device, pj.device)) return true;
  const at = mtime(name, file), listed = [...(pj.files || []).filter(f => f.role !== 'sim').map(f => f.path), pj.constraints].filter(Boolean);
  return listed.some(f => mtime(name, f) > at) || (await readBeside(name, pj)).some(f => mtime(name, f) > at);
}

/** The netlist's path of the model `m` of the lone FPGA `id` of the project `name`, made first or again if need be, its line
 *  added to `said` (`run`: the run's name); the tool's error when it cannot be made. */
export async function ownNetlist(name, id, m, { said, run }) {
  const { projectReports } = await import('./impl-routes.js');
  const pj = await P.readProject(name), what = `${id}'s ${MODEL_NAMES[m].toLowerCase()} model`;
  const read = async () => { const rep = await projectReports(name).catch(() => null); const file = rep?.top === pj.top ? ownModelFile(rep, m) : null; return { rep, file: file && mtime(name, file) ? file : null }; };   // (its file gone: not made)
  const { rep, file } = await read();
  const stale = !!file && await modelOutOfDate(name, pj, rep, file);
  if (file && !stale) return file;
  const { runProcess } = await import('./mcp-processes.js');
  const r = await runProcess(name, MODEL_PROCESS[m]);
  if (!r.ok) throw toolError(`${run}: ${what} could not be made (run_process ${MODEL_PROCESS[m]}): ${r.errors.slice(0, 3).join('; ') || 'see run_process'}`);
  const made = (await read()).file;
  if (!made) throw toolError(`${run}: ${id}'s flow made no ${MODEL_NAMES[m].toLowerCase()} model`);
  said.push(stale ? `${run}: ${what} was out of date: its flow made it again.` : `${run}: ${what} was not made yet: its flow made it first.`);
  return made;
}
