// Run Regression (#8704, the verification roadmap's phase 3, #8659: the Simulation tab's menus, web/js/tasks-sim-tree.js):
// every check of the project's verification plan and every other test bench run at once (core/regression.js, as the
// MCP's regression runs it), on the simulation view's sources, a proof by Verify's functions in the page's Yosys (its
// counterexample not written); its report in the console, each line as its check ends, and kept in
// build/regression.json, the Verification Plan dialog showing the plan against it. Loaded when chosen.
import { api } from './api.js';
import { S } from './app.js';
import { log, logError, uiLog } from './console.js';
import { saveAll, withUvmSources } from './processes.js';
import { designState } from './state-design.js';
import { filesState } from './state-files.js';
import { procState } from './state-proc.js';
import { runState } from './state-run.js';
import { verifySources } from './verify.js';
import { regressionPlaces } from '/core/regression-places.js';
import { runRegression, regressionLines, REGRESSION_PATH } from '/core/regression.js';
import { parsePlan, PLAN_PATH } from '/core/verification-plan.js';
import { proveCheck } from '/core/regression-prove.js';
import { LIBRARY, placeOfFile } from '/core/module-places.js';

const PROCESS = 'Run Regression';
// a report line's console kind: a failure an error, a check that did not finish or run a warning
const kindOf = l => (/^(FAILED|  NOT DONE|  BACK)\b/.test(l) ? 'err' : /^(did not\b|    survived:)/.test(l) ? 'warn' : undefined);

/** The project's verification plan: { plan, problems, exists }. */
export async function readPlan() {
  const text = await api.readFile(S.project.name, PLAN_PATH).catch(() => null);
  return { ...parsePlan(text), exists: text != null };
}

/** The project's last regression (build/regression.json), or null. */
export async function lastRegression() {
  try { return JSON.parse(await api.readFile(S.project.name, REGRESSION_PATH)); } catch { return null; }
}

/** The data files the benches read ($readmemh, textio), with the sources' texts, as Simulate gives them. */
export async function dataFiles(srcs, project = S.project.name) {
  const map = new Map(srcs.map(s => [s.path, s.text]));
  for (const f of filesState.fileTree.filter(f => /\.(mem|hex|txt|dat|coe|bin)$/i.test(f) && !/^build\//.test(f))) {
    try { map.set(f, await api.readFile(project, f)); } catch { /* ignore */ }
  }
  return map;
}

// a state diagram's or an ASM chart's model, of module `mod` (of the place `node`), for its property's proof
async function drawingOf(mod, project, node = null) {
  for (const f of filesState.fileTree.filter(f => /\.(fsm|asm)\.json$/i.test(f) && !/^build\//.test(f) && (node == null || [node, LIBRARY].includes(placeOfFile(f))))
    .sort((a, b) => (placeOfFile(a) === LIBRARY) - (placeOfFile(b) === LIBRARY) || (a < b ? -1 : 1))) {
    let m;
    try { m = JSON.parse(await api.readFile(project, f)); } catch { continue; }
    if (String(m?.name || '').toLowerCase() === String(mod).toLowerCase()) return m;
  }
  throw new Error(`'${mod}' is not the module of a state diagram or an ASM chart of the project`);
}

/** Run Regression: every check of the plan (`only`: those items' alone) and every other test bench; the result
 *  (runRegression's), or null when it did not start (the plan's problems, a save that failed) or was stopped. A process
 *  as an implementation (#9297): one at a time, its project not closed nor switched meanwhile, Stop after the check or the
 *  mutant going on. */
export async function regressionProcess({ only = null } = {}) {
  if (!S.project) return null;
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return null; }
  const job = { stopped: false, stop: () => { job.stopped = true; } };
  procState.busy = true; runState.currentJob = job; runState.stopRequested = false;
  try { return await runIt(S.project.name, only, job); }
  catch (e) {
    if (e !== STOPPED) throw e;
    uiLog('Process stopped by the user.', 'info');
    return null;
  } finally { procState.busy = false; runState.currentJob = null; }
}
const STOPPED = new Error('stopped');

// the run on `project`, its result kept there; STOPPED thrown once `job` is stopped, nothing kept
async function runIt(project, only, job) {
  if (!await saveAll()) return null;
  const { plan, problems } = await readPlan();
  uiLog('Started : "Run Regression".');
  if (problems.length) {
    for (const p of problems) log(`ERROR:Regression - ${PLAN_PATH}: ${p}`, 'err');
    uiLog('Process "Run Regression" failed: fix the verification plan first (Verification Plan…)', 'err');
    return null;
  }
  const runPlan = only ? { ...plan, items: plan.items.filter(i => only.includes(i.id)) } : plan;
  // (Accellera's UVM library before them, when a test bench uses it, #9113: as Simulate's and the MCP's regression)
  const srcs = await withUvmSources(verifySources(), { log: l => log(l) });
  const sims = new Set(designState.sources.filter(s => s.role === 'sim').map(s => s.path));
  const files = await dataFiles(srcs, project);
  let run = null;
  // (each device's test benches, each and each proof on its own device's modules, #10308, #11308)
  const { benchDevices } = await import('./top-sources.js'), { benches, placesOf, srcsOf } = regressionPlaces(srcs, f => sims.has(f), benchDevices());
  const prove = async c => proveCheck(c, { srcs: srcsOf(c.module, c.node), run: run ??= await (await import('./emulator-yosys.js')).emulatorYosys(api.standalone), drawingOf: mod => drawingOf(mod, project, c.node) });
  // (the page breathes: a Stop pressed meanwhile ends the run)
  const breathe = async () => {
    await new Promise(res => setTimeout(res, 0));
    if (job.stopped) throw STOPPED;
  };
  // (each check's lines as it ends; the page breathes between two)
  const onCheck = async c => {
    for (const l of regressionLines({ checks: [c], items: [], counts: { passed: 0, failed: 0, timeout: 0, error: 0 } }).slice(0, -1)) log(l, kindOf(l));
    await breathe();
  };
  await breathe();
  const result = await runRegression(runPlan, { benches, placesOf, rest: !only, srcs, srcsOf, files, prove, onCheck, onMutant: breathe });
  await breathe();   // (stopped after the last check: nothing kept either)
  runState.currentJob = null;   // (its result being kept: nothing left to stop)
  const lines = regressionLines(result);
  // (after the checks' lines, logged as they ended: the plan's verdicts, the escapes', the counts)
  const from = ['The verification plan:', 'The escapes:'].map(t => lines.indexOf(t)).filter(i => i >= 0);
  for (const l of lines.slice(from.length ? Math.min(...from) : lines.length - 1)) log(l, kindOf(l));
  const kept = { at: new Date().toISOString(), ...(only ? { only } : {}), ...result };
  await api.writeFile(project, REGRESSION_PATH, `${JSON.stringify(kept, null, 2)}\n`).catch(e => log(`WARNING:Regression - its result is not kept: ${e.message}`, 'warn'));
  const bad = result.counts.failed + result.counts.error, notDone = result.items.length - result.counts.done;
  log(`Process "${PROCESS}" ${bad ? 'failed' : `completed successfully${result.counts.timeout || notDone ? ' with warnings' : ''}`}`, bad ? 'err' : result.counts.timeout || notDone ? 'warn' : 'ok');
  return result;
}
