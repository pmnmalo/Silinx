// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Check for a Chip (#11127): a module's command in the Design pane, loaded on its first use. Check Syntax first, then what an
// FPGA gives the design and a chip does not (core/chip-checks.js, as the MCP's check_chip): its messages in the console and
// its Errors / Warnings tabs. A process as an implementation: one at a time, in a Worker (a processor's design takes
// seconds of simulation), which Stop ends.
import { diagLocation } from '/core/message.js';
import { inView } from './design.js';
import { withBadgeStandards } from './design-only.js';
import { drawnMessage, sevWord } from './diaghelp.js';
import { appText, logError, setDiagnostics, showProblems, startRun } from './console.js';
import { startHdlWorker } from './hdl-check-client.js';
import { t } from './i18n.js';
import { checkSyntax } from './processes.js';
import { designState } from './state-design.js';
import { procState } from './state-proc.js';
import { runState } from './state-run.js';
import { topSources } from './top-sources.js';

const PROCESS = 'Check for a Chip';
const plain = ({ path, lang, role, text, vhdl2008 }) => ({ path, lang, role, text, vhdl2008 });

/** chipRun's answer (core/chip-export.js) for `chip` ({ sources, top, options }), from a Worker of its own; null once `job` is stopped. Where no Worker
 *  starts, in the page. */
async function inWorker(chip, job) {
  let worker = null;
  try {
    const r = await new Promise(resolve => {
      job.stop = () => resolve({ stopped: true });
      try { worker = startHdlWorker(); } catch { resolve({ inPage: true }); return; }
      worker.onmessage = ({ data }) => resolve(data);
      worker.onerror = e => { e.preventDefault?.(); resolve({ inPage: true }); };
      worker.postMessage({ id: 1, chip });
    });
    if (r.stopped) return null;
    if (r.error) throw new Error(r.error);
    return r.inPage ? (await import('/core/chip-export.js')).chipRun(chip.sources, chip.top, chip.options) : r.result;
  } finally { worker?.terminate(); }
}

/** Check for a Chip of the module `mod`; with `wanted` ({ kind, period, process }), its project's files too (`files`, none with
 *  an error: web/js/chip-export.js, #11128); `device` its place, several with one of its name (#11301). Its answer, or null (stopped, not started, a syntax error). */
export async function checkForChip(mod, wanted = null, device = null) {
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return null; }
  if (!await checkSyntax(mod, false, { hierarchy: true, device })) return null;
  if (procState.busy) { logError('A process is already running (use Stop to cancel it)'); return null; }   // (one started meanwhile)
  const R = startRun({ process: PROCESS, source: 'check', of: ` of ${mod}` }), job = {};
  procState.busy = true; runState.currentJob = job; runState.stopRequested = false;
  try {
    const sources = withBadgeStandards(topSources(designState.sources.filter(s => (s.lang === 'vhdl' || s.lang === 'verilog') && inView(s.role, false)), mod, device)).map(plain);
    const r = await inWorker({ sources, top: mod, options: { export: wanted } }, job);
    if (!r) { R.stopped(); return null; }
    const diags = r.diags.map(d => ({ ...d, draw: () => t(d.message) }));
    setDiagnostics(diags);
    for (const d of diags) {
      const line = message => `${sevWord(d)}:${d.tool} - "${d.file}" Line ${d.line}: ${message}`;
      R.log(line(d.message), d.severity === 'error' ? 'err' : 'warn', { diag: false, location: diagLocation(d), draw: () => line(drawnMessage(d)) });
    }
    for (const n of r.notes) R.log(n, 'info', { diag: false, draw: appText });
    showProblems(diags);
    const ne = diags.filter(d => d.severity === 'error').length, nw = diags.length - ne;
    if (r.ok) R.log(`\nProcess "${PROCESS}" completed successfully${nw ? ` with ${nw} warning(s)` : ''}`, 'ok');
    else if (!ne) R.log(`\nProcess "${PROCESS}" failed: ${r.unchecked}`, 'err', { diag: false });
    else R.log(`\nProcess "${PROCESS}" failed (${ne} error(s), ${nw} warning(s))`, 'err', { diag: false });
    return r;
  } catch (e) { R.failed(e.message); return null; }
  finally { procState.busy = false; runState.currentJob = null; }
}
