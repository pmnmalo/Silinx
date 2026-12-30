// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulation's coverage in the interface (#8661, the verification roadmap's phase 1, #8659): each behavioural simulation
// counts its coverage from its start (core/coverage.js startCoverage, web/js/viewers.js), its first run's summary said in
// the console; the Simulation tab's Coverage Report (web/js/processes.js) opens its report as a document
// (`coverage:<module>`, web/js/coverage-view.js), made again after each run of its SSim and by Refresh, its summary and
// warnings in the console; while it is open, the lines never run are marked in their HDL editors (editor.js
// markUncovered) and the states never reached and transitions never taken on their state diagrams and ASM charts
// (setCoverage), the editors opened meanwhile too. The MCP's simulate says the same (coverage: summary, full).
import { findDoc, openDoc } from './app.js';
import { docsState } from './state-docs.js';
import { uiLog } from './console.js';
import { keyModule, moduleKey } from './place-modules.js';
import { coverageReport, startCoverage } from '/core/coverage.js';
import { drawingCoverage } from '/core/coverage-fsm.js';

const runs = new Map();   // module (its key, its place's before it when another has one of its name: place-modules.js moduleKey) -> { sim, sources, said }

/** A behavioural simulation of `mod` (its Simulator `sim`, its HDL `sources` [{ path, text }]): its coverage counted. */
export function trackCoverage(mod, sim, sources) {
  startCoverage(sim);
  runs.set(mod, { sim, sources, said: false });
}

/** The run of the simulation `sim` under its new key `mod`, its device renamed; its report's tab follows as the others (device-follow.js). */
export function renamedRun(sim, mod) {
  for (const [k, r] of runs) if (r.sim === sim && k !== mod) { runs.delete(k); runs.set(mod, r); }
}

// a line of the report's said in the console (`warn`: a warning)
const uiSay = (text, warn) => uiLog(text, warn ? 'warn' : '');

/** After a run of `mod`'s SSim: its first run's summary in the console; its report, if open, made again. `say(text, warn)`:
 *  the SSim window's console, so that its lines come after the run's own (#9181). */
export function afterRun(mod, say = uiSay) {
  const run = runs.get(mod);
  if (!run) return;
  if (!run.said) { run.said = true; say(coverageReport(run.sim, run.sources).summary); }
  findDoc(`coverage:${mod}`)?.refresh?.(say);
}

/** Coverage Report: `mod`'s (its key: each place's of one name its own, #11308), its simulation run first when none is open
 *  (`simulate()`: runSimulation). */
export async function openCoverage(mod, simulate) {
  if (!runs.has(mod) || !findDoc(`isim:${mod}`)) await simulate();
  const run = runs.get(mod);
  if (!run) return null;
  const { name, device } = keyModule(mod);
  const named = dev => { const p = device == null ? null : dev; return { id: `coverage:${moduleKey(name, p)}`, title: `Coverage (${name}${p == null ? '' : ` (${p})`})` }; };
  const { id } = named(device);
  if (findDoc(id)) { findDoc(id).refresh?.(); return openDoc({ id }); }
  const { mountCoverage } = await import('./coverage-view.js');
  const { openFile } = await import('./app.js');
  return openDoc({
    ...named(device), device, named, icon: 'process',
    create(el, doc) {
      let last = null;
      // (its simulation's last run, not the one it was opened with: SSim's opened again is another; none under its name now: the one it had)
      let now = run;
      const report = () => { now = runs.get(doc.id.slice('coverage:'.length)) ?? now; return (last = coverageReport(now.sim, now.sources)); };
      const view = mountCoverage(el, { report, onOpenSource: ({ file, line }) => openFile(file, line) });
      const refresh = (out) => { view.refresh(); say(last, out); mark(last); };
      doc.refresh = refresh;
      say(last); mark(last);
      const onDoc = () => setTimeout(() => mark(last));   // (a document is activated before its editor is made: app.js openDoc)
      addEventListener('silinx:doc-activated', onDoc);
      return { view, destroy: () => { removeEventListener('silinx:doc-activated', onDoc); mark(null); delete doc.refresh; } };
    },
  });
}

// the report's summary and warnings, in the console
function say(r, out = uiSay) {
  if (!r) return;
  out(r.summary);
  for (const w of r.warnings) out(`WARNING: ${w}`, true);
}

// the report's marks in the open editors (none: taken off): an HDL file's lines never run, a drawing's states and transitions
const marked = new Set();
function mark(r) {
  for (const id of marked) {
    const d = findDoc(id);
    d?.editor?.markUncovered?.([]);
    (d?.fsmEditor ?? d?.asmEditor)?.setCoverage?.(null);
  }
  marked.clear();
  if (!r) return;
  const lines = new Map();
  for (const u of r.units) {
    if (u.bench) continue;
    for (const s of u.statements.items) {
      if (!lines.has(s.file)) lines.set(s.file, { run: new Set(), never: new Set() });
      lines.get(s.file)[s.count ? 'run' : 'never'].add(s.line);
    }
  }
  for (const [file, { run, never }] of lines) {
    const ed = findDoc(`file:${file}`)?.editor;
    if (!ed?.markUncovered) continue;
    ed.markUncovered([...never].filter(l => !run.has(l)));   // (a line of another instance's that ran: covered)
    marked.add(`file:${file}`);
  }
  // (a drawing's state machine: its generated HDL's, the drawing's own path or its generatedFile)
  const fsms = r.units.flatMap(u => (u.bench ? [] : u.fsms));
  for (const d of docsState.docs) {
    const ed = d.fsmEditor ?? d.asmEditor, path = /^(?:fsm|asm|file):/.test(d.id) ? d.id.replace(/^\w+:/, '') : null;   // (a state diagram's document is fsm:<path>, an ASM chart's asm:<path>)
    if (!path || !ed?.setCoverage || !ed.getModel) continue;
    const model = ed.getModel(), f = fsms.find(x => x.file === path || x.file === model.generatedFile || x.module.toLowerCase() === String(model.name ?? '').toLowerCase());
    if (!f) continue;
    ed.setCoverage(drawingCoverage(f, model));
    marked.add(d.id);
  }
}
