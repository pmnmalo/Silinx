// The hierarchy the Tasks interface's Implement, Emulate and Simulate side panels show above their own rows (#5789), as
// the Design pane shows it: the project's bench (its row the Design pane's, #7593, #7660: the project's name, the circuit's
// icon, its [Circuit] badge opening it; a project of no bench, the project's), its device (a Circuit project's Design: its drawings simulated with no board, #6537),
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
import { filesState } from './state-files.js';
import { rowBadges, rowMeta } from './tree-badges.js';
import { BENCH_PATH } from '../../core/bench-doc.js';
import { instanceOrder } from '../../core/hier-order.js';   // (relative: tasks.js loads in Node too, #4843)
import { noDevice } from '../../core/project-devices.js';
import { BOARDS } from '../../core/boards.js';
import { boardShortName } from '../../core/devices.js';
import { instLabel } from './tasks-sim-rows.js';

/** A device as the Design pane names it: xc3s250e-4-cp132. */
const deviceName = d => `${d.part}${d.speed}-${d.package}`;
// a project's device row's name, as the Design pane's: its evaluation board's then its device's when it has one
// (Basys2 (xc3s250e-4-cp132): its short name, #6903), else its device's (#6895)
// (its name and its meta, as the Design pane's row's: Basys2, (xc3s250e-4-cp132), #7660)
const boardOrDevice = (pj) => {
  const b0 = pj.board && BOARDS.find(b => b.id === pj.board), board = b0 && boardShortName(b0);   // (its maker left out, #6903)
  return board ? { label: board, meta: `(${deviceName(pj.device)})` } : { label: deviceName(pj.device) };
};
/** The bench's [Circuit] badge, as the Design pane's (#7660): it opens the bench. */
export const benchBadge = (file = BENCH_PATH) => ({ text: 'Circuit', base: true, title: 'Open', open: () => import('./drawings.js').then(d => d.openCircuit(file)) });
const row = (id, label, ico, children) => ({ id, label, ico, children, raw: true });

/** The project's row, its device's under it (a Circuit project's Design, as the Design pane's, #6537), `rows` under that;
 *  `task` keeps each task's rows folded apart (their ids). */
export function hierarchyDefs(pj, rows, task) {
  const under = noDevice(pj) ? [row(`${task}-device`, 'Design', 'chip', rows)]
    : !pj.device?.part ? rows : [{ ...row(`${task}-device`, '', 'chip', rows), ...boardOrDevice(pj) }];
  // (its bench, the Design pane's top row, #7593, #7660; a project of no bench, its own)
  const bench = (filesState.fileTree || []).includes(BENCH_PATH);
  return [bench ? { ...row(`${task}-project`, pj.name, 'circuit', under), badges: [benchBadge()], title: BENCH_PATH } : row(`${task}-project`, pj.name, 'project', under)];
}
/** The top module `top`'s row (no source's badge), its processes `procs` under it. */
export const topDef = (top, procs, task) => row(`${task}-top`, top, 'moduleTop', procs);

/** The objects of the module `name`: its instances (`inst : module`, as the Design pane names them, #7198), each with its own
 *  under it; a circuit's parts none (#4216); `leave` an instance of its own left out (a test bench's unit under test, its
 *  row the bench's parent's in the Simulation tab, #8650). `app`: web/js/app.js's (its moduleInfo, instancesOf: not
 *  imported, this module loads in Node too). */
export function objectsOf(app, name, depth = 0, leave = null) {
  const { moduleInfo, instancesOf } = app;
  const info = moduleInfo(name);
  if (!info?.mod || depth > 30) return [];
  return instanceOrder(instancesOf(info.mod)).filter(k => !designState.partModules?.has(String(k.module).toLowerCase()) && k.name !== leave).map(k => ({
    label: instLabel(k.name, k.module), ico: 'module', raw: true, children: objectsOf(app, k.module, depth + 1),
  }));
}

/** Rows ({ label, ico, children, cls, raw, row(el) }: row decorates the row drawn) drawn as a tree's items: a group
 *  folded and unfolded by its twisty (`folded`: the set of its folded labels' paths, kept across drawings). */
export function hierarchyTree(defs, folded = new Set(), path = '') {
  return defs.map(d => {
    const key = `${path}/${d.label}`, kids = d.children || [];
    const tw = h('span', { class: 'twisty' }, kids.length ? (folded.has(key) ? '▸' : '▾') : '');
    // (its badges and meta as the Design pane's, #7660)
    const r = h('div', { class: `row${d.cls ? ` ${d.cls}` : ''}`, ...(d.title ? { title: d.title } : {}) }, tw, icon(d.ico), h('span', { class: 'lbl', ...(d.raw ? { 'data-no-i18n': '' } : {}) }, d.label),
      rowBadges(d.badges, { pick: () => r.click() }), rowMeta(d.meta));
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
