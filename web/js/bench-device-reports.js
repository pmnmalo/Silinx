// An FPGA's processes on the Implementation tab, of a bench of several devices (#11281: the same list as a device alone's, made by
// core/tool-descriptors.js fpgaRows for both), and its reports (#5632): its Design Summary (web/js/summary.js for the node:
// its device, module, utilization, timing, files) and its steps' reports under them: its Synthesis Report under Synthesize,
// its Static Timing Report under Implement Design. A device's are its build folder's (GET /projects/:p/reports?node=<id>:
// build/nodes/<id>/build/, the Silinx toolchain's), a device alone's the project's build/; a report not made yet is said in
// the console. The MCP's get_report reads the same. What its views run is loaded with the first of them: web/js/device-views.js.
import { S, app } from './app.js';
import { api } from './api.js';
import { logError } from './console.js';
import { SILINX, fpgaRows, toolOf } from './tool-descriptors.js';
import { nodeConstraintsProcs } from './bench-constraints-ui.js';
import { iseOnlyDevice } from '/core/family-profile.js';
import { nodeDevice } from '/core/bench-fpga-project.js';

/** The report `r` of the tool ({ id, file }: core/tool-descriptors.js) opened as `label`: the device `id`'s on a bench of several, null the
 *  project's; or why not said. */
export async function openToolReport(id, label, r) {
  const rep = await api.reports(S.project.name, id).catch((e) => ({ available: false, error: e.message }));
  if (rep.error) { logError(`${label}: ${rep.error}`); return; }
  if (rep.available === false || !rep[r.id]) { logError(id == null ? `${label}: no report yet: run Implement Design first` : `${label}: no report yet for ${id}: run its Implement Design first`); return; }
  app.openFile(`${rep.dir ?? 'build'}/${r.file.replaceAll('{top}', rep.module ?? rep.top)}`);
}

/** The node's Design Summary row (its row's first; `row`: its id, the Processes pane's 'summary' in place of the project's). */
export const nodeSummaryRow = (id, row = `impl-summary-${id}`) => ({ id: row, label: 'Design Summary/Reports', ico: 'summary', run: async () => (await import('./impl-views.js')).openSummary({ node: id }) });

// a step's reports in the Processes pane of a device's row (web/js/bench-processes.js)
const STEP_REPORTS = { synth: [['synrep', 'View Synthesis Report', 'synthesis']], impl: [['timing', 'View Static Timing Report', 'timing']] };
/** The reports' rows of the node `id`'s step `step` (synth, impl, bitgen). */
export const nodeStepReports = (id, step) => (STEP_REPORTS[step] || []).map(([k, label, of]) => ({ id: `impl-${k}-${id}`, label, ico: 'summary', run: () => openToolReport(id, label, SILINX.reports.find((r) => r.id === of)) }));

/** The tool that implements the FPGA `n` of a bench of several: the Silinx toolchain's of its family (its server's and the page's). */
const nodeTool = (n) => { const d = nodeDevice(n); return toolOf(d, true, { standalone: api.standalone, iseOnly: iseOnlyDevice(d) }); };
// what a view or a process of the device `n` runs (web/js/device-views.js)
const view = (n, what) => async () => (await import('./device-views.js'))[what](n);
const IMPACT = (id) => `${id}: iMPACT's page is a lone FPGA's: Configure Target Device programs this one`;

/** The processes of the FPGA `n` of a bench of several: a device alone's (fpgaRows), each its own build's; `mark(id)` a row's state;
 *  `c`: its module a C source, with no C model (#1530). */
export function deviceProcesses(n, mark, { c = false } = {}) {
  const program = async () => (await import('./bench-program-ui.js')).runProgramNodes(n.id);
  // (its board's USB asked for at the click, before any await, #4593)
  const analyzer = async (what, ...a) => (await import('./capture-ui.js'))[what](...a);
  const capture = () => { const chosen = !!n.capture && !!api.usbPick?.({ op: 'capture', serial: n.usb?.serial ?? null }); return analyzer('runCaptureOnBoard', { id: n.id, chosen }); };
  const rows = fpgaRows(nodeTool(n), {
    node: n.id, module: !!n.module, mark,
    parts: { summary: { ...nodeSummaryRow(n.id), id: 'summary' }, constraints: { ...nodeConstraintsProcs(n), id: 'pins' } },
    runFlow: (steps) => view(n, 'flow')().then((run) => run(steps)),
    report: (label, r) => openToolReport(n.id, label, r),
    actions: { rtl: view(n, 'rtl'), tech: view(n, 'tech'), check: view(n, 'check'), ...(c ? {} : { cmodel: view(n, 'cmodel') }), trce: view(n, 'timing'), xpwr: view(n, 'power'), fpgaview: view(n, 'fpga'),
      config: program, impact: program, pin2ucf: view(n, 'pins'), capture, 'capture-settings': () => analyzer('captureSettings', n.id), 'capture-view': () => analyzer('openCaptureView', null, n.id) },
  });
  // (iMPACT's page takes the project's one FPGA: its row there, disabled, said why)
  const impact = (r) => (r.id === `impl-impact-${n.id}` ? { ...r, run: undefined, disabled: true, title: IMPACT(n.id) } : r.children ? { ...r, children: r.children.map(impact) } : r);
  return rows.map(impact);
}
