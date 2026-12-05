// The hierarchy the Tasks interface's Implement, Emulate and Simulate side panels show above their own rows (#5789), as
// the Design pane shows it: the project, its device (a Circuit project's Design: its drawings simulated with no board, #6537),
// then the task's own rows: Implement's and Emulate's, the top module (no source's badge) and its processes; Simulate's,
// each test bench with its objects under it (its unit under test, their submodules down the hierarchy, what the bench
// instantiates). The hierarchy's rows are names (not translated) and run nothing. The ISE style interface keeps ISE's
// own panes: its Design pane shows the hierarchy above its Processes pane, as ISE's does.
// - hierarchyDefs / topDef: process trees' rows (web/js/processes.js renderProcessTree draws them);
// - objectsOf: a module's objects, its instances down its hierarchy;
// - hierarchyTree: rows of the same shape drawn as a tree of their own (Simulate's, web/js/tasks-sim-panel.js).
import { h } from './ui.js';
import { icon } from './icons.js';
import { designState } from './state-design.js';
import { instanceOrder } from '../../core/hier-order.js';   // (relative: tasks.js loads in Node too, #4843)
import { isDesignOnly } from '../../core/project-kind.js';
import { BOARDS } from '../../core/boards.js';
import { boardShortName } from '../../core/devices.js';

/** A device as the Design pane names it: xc3s250e-4-cp132. */
const deviceName = d => `${d.part}${d.speed}-${d.package}`;
// a project's device row's name, as the Design pane's: its evaluation board's then its device's when it has one
// (Basys2 (xc3s250e-4-cp132): its short name, #6903), else its device's (#6895)
const boardOrDevice = (pj) => {
  const b0 = pj.board && BOARDS.find(b => b.id === pj.board), board = b0 && boardShortName(b0);   // (its maker left out, #6903)
  return board ? `${board} (${deviceName(pj.device)})` : deviceName(pj.device);
};
const row = (id, label, ico, children) => ({ id, label, ico, children, raw: true });

/** The project's row, its device's under it (a Circuit project's Design, as the Design pane's, #6537), `rows` under that;
 *  `task` keeps each task's rows folded apart (their ids). */
export function hierarchyDefs(pj, rows, task) {
  const under = isDesignOnly(pj) ? [row(`${task}-device`, 'Design', 'chip', rows)]
    : !pj.device?.part ? rows : [row(`${task}-device`, boardOrDevice(pj), 'chip', rows)];
  return [row(`${task}-project`, pj.name, 'project', under)];
}
/** The top module `top`'s row (no source's badge), its processes `procs` under it. */
export const topDef = (top, procs, task) => row(`${task}-top`, top, 'moduleTop', procs);

/** The objects of the module `name`: its instances (`inst : module`, as the Design pane names them, #7198), each with its own
 *  under it; a circuit's parts none (#4216). `app`: web/js/app.js's (its moduleInfo, instancesOf: not imported, this
 *  module loads in Node too). */
export function objectsOf(app, name, depth = 0) {
  const { moduleInfo, instancesOf } = app;
  const info = moduleInfo(name);
  if (!info?.mod || depth > 30) return [];
  return instanceOrder(instancesOf(info.mod)).filter(k => !designState.partModules?.has(String(k.module).toLowerCase())).map(k => ({
    label: String(k.name).toLowerCase() !== String(k.module).toLowerCase() ? `${k.name} : ${k.module}` : k.module,
    ico: 'module', raw: true, children: objectsOf(app, k.module, depth + 1),
  }));
}

/** Rows ({ label, ico, children, cls, raw, row(el) }: row decorates the row drawn) drawn as a tree's items: a group
 *  folded and unfolded by its twisty (`folded`: the set of its folded labels' paths, kept across drawings). */
export function hierarchyTree(defs, folded = new Set(), path = '') {
  return defs.map(d => {
    const key = `${path}/${d.label}`, kids = d.children || [];
    const tw = h('span', { class: 'twisty' }, kids.length ? (folded.has(key) ? '▸' : '▾') : '');
    const r = h('div', { class: `row${d.cls ? ` ${d.cls}` : ''}` }, tw, icon(d.ico), h('span', { class: 'lbl', ...(d.raw ? { 'data-no-i18n': '' } : {}) }, d.label));
    const sub = h('ul', { hidden: folded.has(key) }, ...hierarchyTree(kids, folded, key));
    tw.addEventListener('click', e => {
      e.stopPropagation();
      if (folded.has(key)) folded.delete(key); else folded.add(key);
      sub.hidden = folded.has(key);
      tw.textContent = sub.hidden ? '▸' : '▾';
    });
    d.row?.(r);
    return h('li', { class: d.li || null, 'data-proc': d.id || null, ...(d.data || {}) }, r, sub);   // (its id, as a process tree's row's, #6537)   // (its list even empty: rows may be put in it)
  });
}
