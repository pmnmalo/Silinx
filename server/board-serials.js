// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The serial numbers of the boards the user's devices are programmed on (#8232), kept on this computer, not in the
// project: a serial number names one physical board on one bench, so a project shared between students (git, a zip, a
// shared link) never carries one student's board to another. In the configuration folder (~/.silinx/board-serials.json,
// SILINX_CONFIG_DIR's), by project (its id, silinx.json's; its name for a project with none) and device (its node's id):
// a serial number, or null (Forget: any board of its kind, the project's own serial number ignored too). A project's own
// `usb.serial` (bench.circ.json's, written before #8232, or by edit_circuit) is read when this computer has none for its
// device (core/bench-usb.js withSerials). A test run whose configuration folder is the user's own keeps them in memory
// (server/config-records.js, as server/trust-store.js's).
import { configRecords, recordsByProject } from './config-records.js';
import { movedByName } from '../core/bench-device-moves.js';

const records = configRecords('board-serials.json', recordsByProject);
/** A project's key: its id, else its name. */
const projectKey = (pj, name) => (typeof pj?.id === 'string' && pj.id ? pj.id : `name:${name}`);

/** This computer's serial numbers of the project's devices: { node id: serial | null }. */
export function localSerials(pj, name) {
  const v = records.read().projects[projectKey(pj, name)];
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, s]) => s === null || typeof s === 'string')) : {};
}

/** A device's serial number stored on this computer (`serial`: a text; null: forgotten, any board of its kind; undefined:
 *  this computer's taken off, the project's own read again). */
export function setLocalSerial(pj, name, node, serial) {
  return records.change(s => {
    const key = projectKey(pj, name), own = { ...(s.projects[key] || {}) };
    if (serial === undefined) delete own[node]; else own[node] = serial === null ? null : String(serial).trim();
    if (Object.keys(own).length) s.projects[key] = own; else delete s.projects[key];
  });
}

/** The project's bench written with its devices renamed or taken off (`moves`: core/bench-device-moves.js deviceMoves'): each
 *  serial number follows its device, a removed one's goes, so that a device is never programmed on the board of another that
 *  had its name (#11295). Returns what puts them back as they were, or null: none to move. */
export async function moveLocalSerials(pj, name, moves) {
  const key = projectKey(pj, name), was = localSerials(pj, name);
  if (![...moves.drop, ...moves.renames.flatMap(r => [r.from, r.to])].some(n => Object.hasOwn(was, n))) return null;
  const put = own => records.change(s => { if (Object.keys(own).length) s.projects[key] = own; else delete s.projects[key]; });
  await put(movedByName(was, moves));
  return () => put(was);
}
