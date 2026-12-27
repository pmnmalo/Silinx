// The Simulation tab's tree with a test bench simulated (#11282, the maintainer's: the tree stays as it is with nothing
// simulated): the project's, its devices' and its test benches' rows (web/js/bench-simulate-ui.js simulateProcesses), the
// simulated module's row in its place, opening into its instances and their processes, SSim's. Drawn as every process tree
// (web/js/processes.js renderProcessTree: its folds, its keys). Loaded with the first simulation (web/js/viewers.js), not
// at start-up. No DOM: unit tested (test/sim-device-tree.test.js).
import { instLabel } from './tasks-sim-rows.js';

/** The row of the instance `inst` and what is under it, its instances then its processes, as SSim's tree has them: `id` its
 *  row's, `of(inst, proc)` what a row does ({ select, run, menu, deco }); `ids` (a Map) takes each instance's row's id. */
export function instanceRows(inst, { id, of, ids = new Map(), top = {} }) {
  ids.set(inst, id);
  const procs = (inst.procs || []).filter(p => p.kind !== 'glue');
  return { id, label: instLabel(inst.name, inst.module ?? ''), ico: 'module', raw: true, ...of(inst), ...top,
    children: [...inst.children.map(c => instanceRows(c, { id: `${id}/${c.name}`, of, ids })),
      ...procs.map((p, i) => ({ id: `${id}#${i}`, label: p.name, ico: 'process', raw: true, title: `${p.kind}${p.loc?.line ? ` (line ${p.loc.line})` : ''}`, ...of(inst, p) }))] };
}

/** The tree `defs` with the row `row` in its test bench's place, named and marked as it (its label, its icon, its item's class);
 *  a module that has no row there (a design module), the first under the row `under` (its device's, the Library's), with none
 *  under the project's: after the devices and the bench's own test benches, before the Library's row. */
export function withSimulated(defs, { row, under = null }) {
  let placed = false;
  const swap = list => list.map(d => {
    if (d.id !== row.id) return d.children ? { ...d, children: swap(d.children) } : d;
    placed = true;
    return { ...row, label: d.label, ico: d.ico, li: d.li, data: d.data, status: d.status, statusTip: d.statusTip };
  });
  const swapped = swap(defs);
  if (placed) return swapped;
  const into = list => list.map(d => (d.id === under ? (placed = true, { ...d, children: [row, ...(d.children || [])] }) : d.children ? { ...d, children: into(d.children) } : d));
  const put = under == null ? defs : into(defs);
  if (placed || !defs.length) return put;
  const kids = defs[0].children || [], i = kids.findIndex(k => k.id === 'sim-library'), at = i < 0 ? kids.length : i;
  return [{ ...defs[0], children: [...kids.slice(0, at), row, ...kids.slice(at)] }, ...defs.slice(1)];
}
