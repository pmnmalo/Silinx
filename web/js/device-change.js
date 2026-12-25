// A change of the target device in Design Properties (#796, part of #787): before it is made, the design checked
// against the new device (packages/silinx-fpga/src/resource-check.js deviceChangeIssues): the modules that use a primitive the new
// family lacks, with its equivalent there, and the resources the design needs more of than the new part has
// (from the last synthesis or implementation's report, and the design's own primitive instances and ports). The
// user is told and may still change the device; the issues stay in the console as warnings. Its device's folder renamed
// with its board (#7410).
import { api } from './api.js';
import { h, dialog } from './ui.js';
import { compile, elaborate } from '/core/compile.js';
import { resourcesOf, deviceChangeIssues, primitiveInstances, usedOfReport } from '/packages/silinx-fpga/src/parts.js';
import { S, app, withPrimitives, moveFolder } from './app.js';
import { filesState } from './state-files.js';
import { appLog } from './console.js';
import { loadPrimitives } from '/core/unisim-lazy.js';
import { inView } from './design.js';
import { designState } from './state-design.js';
import { nodeSources } from '/core/device-sources.js';

/** The issues of the project's design on the device `next` ({ family, part, package }): their messages ([] when
 *  it fits, or the part is not in the database). db: the device database (S.devices). */
async function deviceChangeMessages(pj, next, db) {
  await loadPrimitives();   // (the primitives' libraries, loaded on first use, #7107)
  const to = db.parts.find(p => p.part === next.part);
  if (!to) return [];
  const fromPart = db.parts.find(p => p.part === pj.device?.part);
  const from = fromPart?.family || pj.device?.family;
  // the design's primitive instances and its top's port bits (the drawings' HDL among the sources)
  let instances = [], ports = 0;
  if (pj.top) {
    try {
      const srcs = nodeSources(pj, designState.sources.filter(s => inView(s.role, false) && (s.lang === 'vhdl' || s.lang === 'verilog')));
      const top = elaborate(compile(withPrimitives(srcs)), pj.top).top;
      instances = primitiveInstances(top);
      ports = (top?.ports || []).reduce((n, p) => n + (p.sig?.t?.w || 1), 0);
    } catch { /* a design that does not elaborate: its report only */ }
  }
  // the resources of its last synthesis or implementation, on the device it was made for
  let used = {};
  try { if (fromPart) used = usedOfReport(await api.reports(pj.name), resourcesOf(fromPart, pj.device.package)); } catch { /* no report */ }
  const familyName = db.families?.find(f => f.id === to.family)?.displayName || to.family;
  return deviceChangeIssues({ from, to, pkg: next.package, familyName, instances, used, ports }).messages;
}

/** Tell the user what the device change means for the design: true to change it (the issues logged as
 *  warnings), false to keep the device. No issue: true at once. */
export async function confirmDeviceChange(pj, next, db) {
  const messages = await deviceChangeMessages(pj, next, db);
  if (!messages.length) return true;
  const part = next.part.toUpperCase();
  const ok = await dialog({
    title: 'Device Change', width: 560, className: 'device-change',
    body: h('div', {},
      h('p', {}, `The design, as it is, does not fit the ${part}:`),
      h('ul', { class: 'device-change-issues' }, ...messages.map(m => h('li', {}, m))),
      h('p', {}, 'The device can still be changed: change the design (or choose another device) before running the flow.')),
    buttons: [{ label: 'Change Device', value: true, primary: true }, { label: 'Cancel', value: null }],
  });
  if (!ok) return false;
  for (const m of messages) app.log(`WARNING: ${part}: ${m}`, 'warn');
  return true;
}

/** Its device's folder renamed with its board (#7410, the MCP's set_design_properties the same): the project `before` (its
 *  silinx.json before Design Properties) and as it is now; the folder moved (app.js moveFolder: its documents reopened, its
 *  drawings' links following), its bench's device named as it, said; part of Design Properties' one Undo; `whole` as moveFolder's. */
export async function folderWithBoard(before, { whole = false } = {}) {
  const { folderForTarget, folderMovedLine, renamedBenchDevice, renamedBenchPaths } = await import('/core/device-folder.js');
  const move = folderForTarget(before, S.project, filesState.fileTree || []);
  if (!move) return false;
  const name = S.project.name;
  // (its bench's device named as its folder first: the project read again as the folder moves finds them together)
  const had = (filesState.fileTree || []).includes('bench.circ.json') ? await api.readFile(name, 'bench.circ.json') : null;
  // (a folder only named, nothing in it: its part's paths renamed, nothing moved, #7925 A3)
  const bench = had == null ? null : (move.empty ? renamedBenchPaths : renamedBenchDevice)(had, move.from, move.to);
  if (bench) await api.writeFile(name, 'bench.circ.json', bench);
  if (!move.empty && !await moveFolder(move.from, move.to, { whole })) { if (bench) await api.writeFile(name, 'bench.circ.json', had); return false; }
  // (its Try it's model kept by its name, #9826: with its folder's move, else here)
  if (move.empty) {
    const { renameSettingsIn, renameDeviceSettings } = await import('/core/project-entries.js');
    await renameSettingsIn((await import('./page-store.js')).pageStore(), name, [move]);   // (as it is on the disk)
    Object.assign(S.project, renameDeviceSettings(S.project, [move]));
  }
  appLog(folderMovedLine(move, !!S.project.board), 'info');
  return true;
}
