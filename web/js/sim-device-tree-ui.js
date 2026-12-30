// The Simulation tab's tree while a test bench is simulated, drawn in SSim's Instances' place (#11282): web/js/sim-device-tree.js's
// rows, by the process trees' drawing. Loaded with the first simulation.
import { h } from './dom.js';
import { ICON } from './isim.js';
import { panes } from './state-panes.js';
import { filesState } from './state-files.js';
import { moduleInfo } from './app.js';
import { simBenchId, simOwner, simOwnerRow, simulateProcesses } from './bench-simulate-ui.js';
import { renderProcessTree } from './processes.js';
import { instanceRows, withSimulated } from './sim-device-tree.js';

/** SSim's `simTree` of the simulation of the module `name` (web/js/isim-tree.js): draws the tree in `host`; its open(): the
 *  simulated row shown expanded (#1267). `file` the module's file, `badges(module)` the simulated row's. */
export function simTree({ name, file = null, badges }) {
  // (whose its file is as the project is now: the device renamed since, the module's file's)
  const owner = () => simOwner((filesState.fileTree || []).includes(file) ? file : moduleInfo(name)?.file ?? file);
  const open = () => panes.procCollapsed.delete(simBenchId(owner(), name));
  open();
  const draw = (host, { top, current, openSource, select, menu, drag }) => {
    const whose = owner(), ids = new Map();
    const row = !top ? null : instanceRows(top, { id: simBenchId(whose, name), ids,
      of: (inst, proc) => ({ select: () => select(inst), run: () => openSource(proc || inst), ...(proc ? { deco: r => r.querySelector('.ico').replaceWith(h('span', { class: 'ico', html: ICON.proc })) } : { menu: e => menu(e, inst), deco: r => drag(r, inst) }) }),
      top: { label: top.name, ico: 'moduleTop', badges: badges(name),
        // (folded, its row clicked: its instances shown, #1267)
        deco: r => { drag(r, top); r.addEventListener('click', () => { if (panes.procCollapsed.has(row.id)) r.querySelector('.twisty').click(); }); } } });
    // (another test bench's row, the last one clicked, not this simulation's: the instance shown is the one selected)
    const id = panes.selProc?.id;
    if (/^sim-tb-/.test(id) && ![...ids.values()].some(x => id === x || id.startsWith(`${x}#`))) panes.selProc = null;
    const defs = simulateProcesses();
    renderProcessTree(host, row ? withSimulated(defs, { row, under: simOwnerRow(whose) }) : defs, { selected: ids.get(current) ?? row?.id, reveal: row?.id ?? true });   // (the test bench's row at the top, #11888)
  };
  return Object.assign(draw, { open });
}
