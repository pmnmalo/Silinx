// Mutation Check… (#8707, the verification roadmap's phase 4, #8659: a test bench's menu in the Simulation tab,
// web/js/tasks-sim-tree.js): the bench judged by the bugs it catches, core/mutation.js run on the simulation view's
// sources as the MCP's mutation runs it; the module mutated (the one the bench tests by default) and how many mutants
// asked, then its report in the console, each surviving mutant a warning. Loaded when chosen.
import { h, dialog } from './ui.js';
import { field, select } from './wizards.js';
import { S } from './app.js';
import { log, uiLog } from './console.js';
import { saveAll, withUvmSources } from './processes.js';
import { designState } from './state-design.js';
import { verifySources } from './verify.js';
import { dataFiles } from './regression-run.js';
import { mutationCheck, mutationLines, benchUut } from '/core/mutation.js';
import { compileForList } from '/core/uvm-outline.js';

const PROCESS = 'Mutation Check';
// a report line's console kind: a survivor or a warning a warning, a refusal an error
const kindOf = l => (/^(  survived|  …|WARNING)/.test(l) ? 'warn' : undefined);

/** Mutation Check… of the test bench `bench`: its dialog (the module, at most how many mutants), then its run; the
 *  result (mutationCheck's), or null when it did not run. */
export async function mutationDialog(bench, device = null) {
  if (!S.project) return null;
  const sims = new Set(designState.sources.filter(s => s.role === 'sim').map(s => s.path));
  const names = designState.modules.filter(m => !sims.has(m.file)).map(m => m.name).sort();
  if (!names.length) { uiLog('Mutation Check: the design has no module to mutate', 'err'); return null; }
  const { topSources } = await import('./top-sources.js');
  const listed = topSources(verifySources(), bench, device), uut = benchUut(listed, bench, compileForList(listed));
  const mod = select(names, uut && names.includes(uut) ? uut : names[0]); mod.classList.add('mu-module');
  const max = h('input', { type: 'number', class: 'mu-max', min: 1, max: 500, value: 100, style: { width: '80px' } });
  const r = await dialog({
    title: 'Mutation Check', width: 460,
    body: h('div', {}, h('div', { class: 'form-grid' }, ...field('Test bench:', h('span', { 'data-no-i18n': '' }, bench)), ...field('Module:', mod), ...field('Mutants, at most:', max)),
      h('p', { class: 'hint' }, 'Each mutant is a small change to the module (an operator, a constant, a condition, a state\'s transition); the bench is run on each, and a mutant it still passes on is one it does not check.')),
    buttons: [{ label: 'Run', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  if (!r) return null;
  return mutationProcess(bench, mod.value, Math.min(500, Math.max(1, Math.round(+max.value) || 100)), device);
}

// the Mutation Check process: `bench` run on the mutants of `module` (at most `max`), its report in the console
async function mutationProcess(bench, module, max = 100, device = null) {
  if (!await saveAll()) return null;
  uiLog('Started : "Mutation Check".');
  // (Accellera's UVM library with them, when this one's hierarchy uses it, as Simulate's, #9327)
  const srcs = await withUvmSources((await import('./top-sources.js')).topSources(verifySources(), bench, device), { log: l => log(l) }, bench);
  const files = await dataFiles(srcs);
  // (the page breathes between two mutants)
  const result = await mutationCheck({ srcs, bench, module, max, files, onMutant: () => new Promise(res => setTimeout(res, 0)) });
  const lines = mutationLines(result);
  if (result.error) {
    log(`ERROR:Mutation - ${lines[0]}`, 'err');
  } else for (const l of lines) log(l, kindOf(l));
  // (the process's end, as the other processes' lines: a tool's)
  const warned = lines.some(l => l.startsWith('WARNING'));
  const end = `Process "${PROCESS}" ${result.error ? 'failed' : `completed successfully${warned ? ' with warnings' : ''}`}`;
  log(end, result.error ? 'err' : warned ? 'warn' : 'ok');
  return result;
}
