// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A simulation's coverage in the interface (#8661, the verification roadmap's phase 1, #8659): each behavioural simulation
// counts its coverage from its start (core/coverage.js startCoverage, web/js/viewers.js), its first run's summary said in
// the console; the Simulation tab's Coverage Report (web/js/processes.js) opens its report as a document
// (`coverage:<module>`, web/js/coverage-view.js), made again after each run of its SSim and by Refresh, its summary and
// warnings in the console; while it is open, the lines never run are marked in their HDL editors (editor.js
// markUncovered) and the states never reached and transitions never taken on their state diagrams and ASM charts
// (setCoverage), the editors opened meanwhile too. The MCP's simulate says the same (coverage: summary, full).
import { closeDoc, findDoc, openDoc } from './app.js';
import { docsState } from './state-docs.js';
import { uiLog } from './console.js';
import { coverageReport, startCoverage } from '/core/coverage.js';
import { drawingCoverage } from '/core/coverage-fsm.js';

const runs = new Map();   // module -> { sim, sources, said }

/** A behavioural simulation of `mod` (its Simulator `sim`, its HDL `sources` [{ path, text }]): its coverage counted. */
export function trackCoverage(mod, sim, sources) {
  startCoverage(sim);
  runs.set(mod, { sim, sources, said: false });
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

/** Coverage Report: `mod`'s, its simulation run first when none is open (`simulate(mod)`: runSimulation); `key`, the
 *  simulation's `reopen`: another place's of its name open is not its (#11301), nor its report. */
export async function openCoverage(mod, simulate, key = null) {
  const open = findDoc(`isim:${mod}`), other = !!key && !!open && open.reopen !== key;
  if (other && findDoc(`coverage:${mod}`)) await closeDoc(findDoc(`coverage:${mod}`));
  if (!runs.has(mod) || !open || other) await simulate(mod);
  const run = runs.get(mod);
  if (!run) return null;
  const id = `coverage:${mod}`;
  if (findDoc(id)) { findDoc(id).refresh?.(); return openDoc({ id }); }
  const { mountCoverage } = await import('./coverage-view.js');
  const { openFile } = await import('./app.js');
  return openDoc({
    id, title: `Coverage (${mod})`, icon: 'process',
    create(el, doc) {
      let last = null;
      const report = () => (last = coverageReport(run.sim, run.sources));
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
