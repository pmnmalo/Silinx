// A microcontroller's firmware built before it runs, from the interface (#7787): Try it (the bench's, a device's) and Simulate
// Bench run a node's .hex, a build's output, not a file of the project's (the examples ship none): each node that runs
// whose firmware is not built or out of date (core/bench-plan.js firmwareFirst, by the record of its last build) is built
// first by its Build (web/js/bench-firmware-ui.js runNodeFirmware: the local server's job, or the page's own build in
// the browser edition), a console line saying so; a build that fails stops the run, its lines shown (#7946). The browser
// edition keeps the record of each build as the local server does (build/nodes/<id>/firmware/built-from.json), so it
// knows a source edited since.
import { S } from './app.js';
import { api } from './api.js';
import { uiLog, logError } from './console.js';
import { showCommandLines } from './messages.js';
import { filesState } from './state-files.js';
import { readBenchModel } from '/core/bench-doc.js';
import { firmwareFirst, firmwareFirstLine, runRefusal } from '/core/bench-plan.js';
import { readPlan } from '/core/bench-plan-read.js';

/** The browser edition's plan of the System `sys` (core/bench-plan-read.js: Program's too, #7787): its sources' hashes and
 *  each node's record read from the project; an FPGA device's bitstream this session's build, not a file of it (#7984). */
export const pagePlan = sys => readPlan(sys, { files: filesState.diskTree || [], read: f => api.readFile(S.project.name, f),
  modules: async () => (await import('/core/rename-module.js')).projectModules({ readSources: name => api.sources(name) }, S.project.name, { all: true }),
  built: img => (api.buildFile ? api.buildFile(S.project.name, img).then(b => b !== undefined, () => false) : api.readFileBytes(S.project.name, img).then(() => true, () => false)) });

/**
 * Before a run of the System document `file`: its microcontroller nodes `ids` (null: every one) whose firmware is not
 * built or out of date built first, a console line each (`Building uno's firmware first (no uno/blinky.hex yet)`);
 * whether the run goes on (false: a build failed, said). `reopen` false: the open document `file` not opened again (the
 * bench's Try it, its editor trying it, #7785). `run` false: before Program, which refuses each device whose program is not there
 * itself and goes on with the others (#11753).
 */
export async function buildFirmwareFirst(file, ids = null, { reopen = true, run = true } = {}) {
  let plan;
  try {
    if (api.standalone) {
      const sys = readBenchModel(await api.readFile(S.project.name, file), { path: file, project: S.project.name }).system;
      if (!sys) return true;
      plan = await pagePlan(sys);
    } else plan = await api.buildPlan(S.project.name);
  } catch { return true; }   // (no plan to read: the run says what it misses)
  const refused = run && runRefusal(plan, ids);   // (its program set not there: no earlier .hex run in its place, #11753)
  if (refused) { logError(refused); return false; }
  const { runNodeFirmware } = await import('./bench-firmware-ui.js');
  for (const e of firmwareFirst(plan, ids)) {
    uiLog(firmwareFirstLine(e));   // (in the interface's language)
    if (!await runNodeFirmware(e.id, file, e.board, { reopen })) {
      // (its Build's lines shown, the console's filter turned to them: its errors by file and line listed before this one,
      // whatever task ran it, #7946)
      showCommandLines('impl');
      logError(`${e.id}: its firmware ${e.image} did not build: the run does not start`);
      return false;
    }
  }
  return true;
}
