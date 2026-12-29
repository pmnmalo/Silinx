// Silinx Project Navigator - the implemented design's documents: View Implemented Design (FPGA) and its selection kept in
// step with the Design pane's, the Design Summary, I/O Pin Planning, iMPACT (moved from web/js/app.js as they were, #4765).
import { api } from './api.js';
import { confirmDlg } from './ui.js';
import { openOnlyDevice, quartusDevice } from '/packages/silinx-fpga/src/parts.js';
import { commandError, commandInfo, commandWarning } from './console.js';
import { FLOW_UP_TO, runImpl } from './implement.js';
import { projectTool } from './processes.js';
import { S, activateDoc, closeDoc, findDoc, instancesOf, openDoc } from './app.js';
import { moduleAt } from './place-modules.js';
import { panes } from './state-panes.js';
import { docsState } from './state-docs.js';
import { procState } from './state-proc.js';

/** The document of an FPGA view: the project's, or a bench's device's. */
export const fpgaViewId = device => (device == null ? 'fpgaview' : `fpgaview:${device}`);
// ---- View Implemented Design (FPGA): web/js/fpgaview.js over the XDL of the routed design
// The hierarchy paths of the design as XST names them ('Inst_data/u1', from the top's instance
// labels) -> entity / module name, for the legend of the view.
// (`device`: a bench's device's, its own modules, #11281)
function hierarchyEntities(top, device = null) {
  const out = new Map();
  const walk = (modName, prefix, depth, arch) => {
    const info = moduleAt(modName, device);
    if (!info || depth > 30) return;
    for (const k of instancesOf(info.mod, arch)) {
      const p = prefix ? `${prefix}/${k.name}` : k.name;
      out.set(p.toLowerCase(), k.module);
      walk(k.module, p, depth + 1, k.arch);
    }
  };
  if (top) walk(top, '', 0);
  return out;
}
/** View Implemented Design (FPGA) of the project's top, or of a bench's device's (`device` its id, `mod` its module, #11281: a
 *  document of its own, its own build's design; `run(steps)` its build, `par` its Place & Route's mark). */
export async function openFpgaView(mod = S.project?.top, { device = null, now = null, run = steps => runImpl(mod, steps), par = procState.status.par } = {}) {
  if (!S.project || !mod) return;
  const title = 'View Implemented Design (FPGA)';
  let m = await api.fpgaView(S.project.name, device).catch(e => ({ available: false, reason: 'error', error: e.message }));
  if (!m.available) {
    if (m.reason === 'error') { commandError(title, m.error); return; }
    if (m.reason === 'no-top') { commandInfo(title, 'Set the top module of the project first.'); return; }
    // placed and routed and up to date: only the XDL export; otherwise the flow up to Place & Route first
    const routed = m.reason !== 'no-ncd' && ['ok', 'warn'].includes(par);
    if (!routed && !await confirmDlg(title, 'The FPGA view shows the design after Place & Route. Run Implement Design (Synthesize, Translate, Map, Place & Route) now?')) return;
    if (!await run(routed ? ['fpgaview'] : [...FLOW_UP_TO.par, 'fpgaview'])) return;
    par = null;
    // (renamed meanwhile, or gone, which `now` says: web/js/device-views.js)
    if (now && (device = now()) === null) return;
    m = await api.fpgaView(S.project.name, device).catch(e => ({ available: false, error: e.message }));
    if (!m.available) { commandError(title, `The implemented design could not be read${m.error ? `: ${m.error}` : ''}.`); return; }
  }
  const { mountFpgaView } = await import('./fpgaview.js');
  const id = fpgaViewId(device), old = findDoc(id);
  if (old) await closeDoc(old);
  const top = device == null ? S.project.top : mod;
  // (`device`, `named`: a renamed device's, web/js/device-follow.js)
  const named = dev => { const of = dev == null ? top : `${dev}: ${top}`; return { id: fpgaViewId(dev), title: `FPGA (${of})` }; };
  openDoc({ ...named(device), device, named, icon: 'chip', printFit: 'page', tooltip: `${title}: ${m.device.part}`,
    create: (el, d) => {
      const view = mountFpgaView(el, { model: m, top, entities: hierarchyEntities(top, device), stale: par === 'stale',
        onSelectModule: path => selectHierarchyPath(path, top, d.device) });
      return { view, top, destroy: () => view.destroy() };
    } });
  syncFpgaView(panes.sel);
}
// stage 4: the Design hierarchy and the FPGA view select each other's modules
// (each open view its own: a bench's device's rows are `<device>:<module>` where two have a module of one name)
export function syncFpgaView(sel) {
  if (panes.fpgaSyncing || sel?.type !== 'module' || !sel.path) return;
  const [root, ...rest] = sel.path.split('/');
  for (const { id, view, device, top } of docsState.docs) {
    if (!view || !/^fpgaview(:|$)/.test(id) || !rootsOf(device == null ? S.project?.top : top, device).includes(root)) continue;
    view.highlightModule(rest.length ? rest.join('/') : null);
  }
}
const rootsOf = (top, device) => (device == null ? [top] : [`${device}:${top}`, top]);
function selectHierarchyPath(path, top, device) {
  if (!top) return;
  const rows = [...document.querySelectorAll('#hier .row[data-key^="m:"]')];
  const row = rootsOf(top, device).map(root => `m:${root}${path ? `/${path}` : ''}`.toLowerCase()).map(want => rows.find(r => r.dataset.key.toLowerCase() === want)).find(Boolean);
  if (!row) return;
  // show it: expand its ancestors
  for (let ul = row.parentElement.parentElement; ul && ul.id !== 'hier'; ul = ul.parentElement) if (ul.tagName === 'UL' && ul.hidden) { ul.hidden = false; const tw = ul.previousElementSibling?.querySelector('.twisty'); if (tw) tw.textContent = '▾'; }
  panes.fpgaSyncing = true;
  try { row.click(); } finally { panes.fpgaSyncing = false; }
  row.scrollIntoView({ block: 'nearest' });
}

// wanted: asked again once summary.js is loaded (its first load may take a while: #4021), the summary opened only if
// it still is (the Tasks layout's Implement brought forward: still in front); resolved once the summary is drawn with the
// reports as they are now (#4287: not its drawing of before, from the project's opening)
// (node: a System's FPGA node's, its own document, #5632)
export async function openSummary({ background = false, wanted, node = null } = {}) {
  const was = docsState.active;
  const { mountSummary } = await import('./summary.js');
  if (wanted && !wanted()) return;
  // another document brought to the front meanwhile (by the user, or the project's opened with it): it stays in front,
  // the summary opened behind it, not over it (#4021: over the UCF just opened, a simulation just started)
  // (background, the project's own opening: the document already in front stays there too, #5627)
  const keep = docsState.active && (docsState.active !== was || background) && docsState.active.id !== 'summary' && docsState.docs.includes(docsState.active) ? docsState.active : null;
  const id = node ? `summary:${node}` : 'summary';
  const old = findDoc(id);
  if (keep && old) { await old.refresh?.(); return; }
  const named = dev => ({ id: dev ? `summary:${dev}` : 'summary', title: dev ? `Design Summary (${dev})` : 'Design Summary' });   // (a renamed device's, web/js/device-follow.js)
  const d = openDoc({ ...named(node), device: node, named, icon: 'summary', background: background || !!keep, create: (el, doc) => mountSummary(el, { of: () => doc.device }) });
  const drawn = d.refresh?.();
  if (keep && docsState.docs.includes(keep)) activateDoc(keep);
  await drawn;
}
export function refreshSummary() { const d = findDoc('summary'); d?.refresh?.(); }

// (on the Design page, from wherever it is opened, #8085; view: the view shown first, its table's else)
// (a bench of several devices: one device's, the one whose folder `file` is in, else the selected row's, #11302)
export async function openPinPlanner(mod, { view, file = null } = {}) {
  if ((await import('./design-bench.js')).devicesInFolders()) return (await import('./menu-device.js')).devicePins({ view, file });
  const { mountPinPlanner } = await import('./pinplanner.js');
  const top = mod || S.project.top;
  if (!top) { commandWarning('I/O Pin Planning', 'Select a top-level module first.'); return; }
  const old = findDoc('pins');
  if (old) await closeDoc(old);
  openDoc({ id: 'pins', title: 'I/O Pin Planning', icon: 'pins', create: (el, d) => mountPinPlanner(el, d, top, null, { view }) });
}

export async function openImpact() {
  // (a bench of devices each in its folder: its device alone, or the one the user picks, never one taken on its own, #7925)
  if ((await import('./design-bench.js')).devicesInFolders()) return (await import('./program-choose.js')).programOnBench();
  const { mountImpact } = await import('./impact.js');
  // (an open family's: its page, titled by its flow's programming (the iCE40's Program Flash, the ECP5's Program FPGA), no
  // iMPACT, #2298)
  openDoc({ id: 'impact', title: openOnlyDevice(S.project?.device) || quartusDevice(S.project?.device) ? projectTool().program?.title || 'iMPACT' : 'iMPACT', icon: 'impact', create: (el, d) => mountImpact(el, d) });
}
