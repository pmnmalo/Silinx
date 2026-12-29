// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The serial numbers of the boards the user's devices are programmed on (#8232), kept on this computer, not in the
// project: a serial number names one physical board on one bench, so a project shared between students (git, a zip, a
// shared link) never carries one student's board to another. In the configuration folder (~/.silinx/board-serials.json,
// SILINX_CONFIG_DIR's), by project (its id, silinx.json's; its name for a project with none) and device (its node's id):
// a serial number with its part's id on the bench (#11362, core/device-identity.js; alone when written before it), or null (Forget: any board of its kind, the project's own serial number ignored too). A project's own
// `usb.serial` (bench.circ.json's, written before #8232, or by edit_circuit) is read when this computer has none for its
// device (core/bench-usb.js withSerials). A test run whose configuration folder is the user's own keeps them in memory
// (server/config-records.js, as server/trust-store.js's).
import { configRecords, recordsByProject } from './config-records.js';
import { movedByName, remadeParts } from '../core/bench-device-moves.js';
import { withSerials } from '../core/bench-usb.js';
import { boardsFor, serialsOf, withBoard, withBoardParts } from '../core/device-identity.js';

const records = configRecords('board-serials.json', recordsByProject);
/** A project's key: its id, else its name. */
const nameKey = name => `name:${name}`;
const projectKey = (pj, name) => (typeof pj?.id === 'string' && pj.id ? pj.id : nameKey(name));
// a project's key in the records `s` to write them, what was kept by its name before it had an id (made when it is shared) brought to it (#11631)
function keyIn(s, pj, name) {
  const key = projectKey(pj, name), old = nameKey(name);
  if (key !== old && s.projects[old]) { s.projects[key] ??= s.projects[old]; delete s.projects[old]; }
  return key;
}

/** What this computer keeps of the project's devices' boards: { node id: core/device-identity.js storedBoard's }. */
function storedBoards(pj, name) {
  const { projects } = records.read(), v = projects[projectKey(pj, name)] ?? projects[nameKey(name)];
  return v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : {};
}
/** Their serial numbers alone, by name: { node id: serial | null }; boardsFor says which are the bench's devices'. */
export const localSerials = (pj, name) => serialsOf(storedBoards(pj, name));

/** A device's serial number stored on this computer (`serial`: a text; null: forgotten, any board of its kind; undefined:
 *  this computer's taken off, the project's own read again), with the device's `part` on the bench. */
export function setLocalSerial(pj, name, node, serial, part = null) {
  return records.change(s => {
    const key = keyIn(s, pj, name);
    const { [node]: _, ...rest } = s.projects[key] || {}, own = serial === undefined ? rest : withBoard(s.projects[key], node, serial, part);
    if (Object.keys(own).length) s.projects[key] = own; else delete s.projects[key];
  });
}

/** The project's bench written with its devices renamed or taken off (`moves`: core/bench-device-moves.js deviceMoves'): each
 *  serial number follows its device, a removed one's goes, so that a device is never programmed on the board of another that
 *  had its name (#11295). Returns what puts them back as they were, or null: none to move. */
export async function moveLocalSerials(pj, name, moves) {
  const was = storedBoards(pj, name);
  if (![...moves.drop, ...(moves.remade ?? []).map(r => r.name), ...moves.renames.flatMap(r => [r.from, r.to])].some(n => Object.hasOwn(was, n))) return null;
  const put = own => records.change(s => { const key = keyIn(s, pj, name); if (Object.keys(own).length) s.projects[key] = own; else delete s.projects[key]; });
  await put(remadeParts(movedByName(was, moves), moves));
  return () => put(was);
}

/** What is kept by the name of a project (one with no id) renamed `from` `to` (#11631): with it, in the place of any left under that name. */
export const moveProjectSerials = (from, to) => records.change(s => {
  const was = s.projects[nameKey(from)];
  if (was && from !== to) { s.projects[nameKey(to)] = was; delete s.projects[nameKey(from)]; }
});
/** What is kept by the name of a project deleted: gone, never another's that takes the name (#11631). */
export const forgetProjectSerials = name => records.change(s => { delete s.projects[nameKey(name)]; });

/** The project's serial numbers kept with no part (before #11362) given its devices' `parts` now. */
export const partSerials = (pj, name, parts) => records.change(s => {
  const key = keyIn(s, pj, name);
  if (s.projects[key]) s.projects[key] = withBoardParts(s.projects[key], parts);
});

/** The System `model` of the project `name` with its devices' boards on this computer (core/bench-usb.js withSerials): each
 *  one's own, by its name and its part (core/device-identity.js boardsFor, #11362). */
export async function withStoredBoards(model, pj, name) {
  const { serials, ask } = await storedBoardsNow(pj, name);
  return withSerials(model, serials, ask);
}
/** This computer's boards of the project's devices as its bench is now: boardsFor's { serials, ask }. */
export async function storedBoardsNow(pj, name) {
  const own = storedBoards(pj, name);
  if (!Object.keys(own).length) return { serials: {}, ask: [] };
  return boardsFor(own, await (await import('./device-identity.js')).projectDeviceParts(name));
}
