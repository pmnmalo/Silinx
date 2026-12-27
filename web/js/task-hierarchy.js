// The hierarchy the Implementation and Simulation tabs show above their own rows (#5789, #11282), as
// the Design pane shows it: the project's bench (its row the Design pane's, #7593, #7660: the project's name, the circuit's
// icon, its [Circuit] badge opening it; a project of no bench, the project's), its device (a Circuit project's Design: its drawings simulated with no board, #6537),
// then the task's own rows: the top module (no source's badge) and its processes, or the device's test benches
// (web/js/bench-simulate-ui.js). The hierarchy's rows are names (not translated) and run nothing: process trees' rows,
// drawn by web/js/processes.js renderProcessTree.
import { filesState } from './state-files.js';
import { BENCH_PATH } from '../../core/bench-doc.js';
import { noDevice } from '../../core/project-devices.js';
import { BOARDS } from '../../core/boards.js';
import { boardShortName } from '../../core/devices.js';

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
  return [projectDef(pj, noDevice(pj) ? [row(`${task}-device`, 'Design', 'chip', rows)] : pj.device?.part ? [deviceDef(pj, rows, task)] : rows, task)];
}
/** The row of the project's one device, `rows` under it. */
export const deviceDef = (pj, rows, task) => ({ ...row(`${task}-device`, '', 'chip', rows), ...boardOrDevice(pj) });
/** The project's row, `rows` under it: its bench's, the Design pane's top row (#7593, #7660: the circuit's icon, its
 *  [Circuit] badge opening it); a project of no bench, its own. The Simulation tab's top row too (#9129). */
export function projectDef(pj, rows, task) {
  const bench = (filesState.fileTree || []).includes(BENCH_PATH);
  return bench ? { ...row(`${task}-project`, pj.name, 'circuit', rows), badges: [benchBadge()], title: BENCH_PATH } : row(`${task}-project`, pj.name, 'project', rows);
}
/** The top module `top`'s row (no source's badge), its processes `procs` under it. */
export const topDef = (top, procs, task) => ({ ...row(`${task}-top`, top, 'moduleTop', procs), cls: 'top-mod' });
