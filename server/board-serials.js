// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The serial numbers of the boards the user's devices are programmed on (#8232), kept on this computer, not in the
// project: a serial number names one physical board on one bench, so a project shared between students (git, a zip, a
// shared link) never carries one student's board to another. In the configuration folder (~/.silinx/board-serials.json,
// SILINX_CONFIG_DIR's), by project (its id, silinx.json's; its name for a project with none) and device (its node's id):
// a serial number, or null (Forget: any board of its kind, the project's own serial number ignored too). A project's own
// `usb.serial` (bench.circ.json's, written before #8232, or by edit_circuit) is read when this computer has none for its
// device (core/system-usb.js withSerials). A test run whose configuration folder is the user's own keeps them in memory
// (server/toolchain.js refuseUserConfigInTests), as server/trust-store.js does.
import fs from 'node:fs';
import path from 'node:path';
import { configDir, refuseUserConfigInTests } from './toolchain.js';

export const SERIALS_FILE = 'board-serials.json';
let memory = null;

const fileOf = () => path.join(configDir(), SERIALS_FILE);
const inMemory = () => { try { refuseUserConfigInTests(); return false; } catch { return true; } };
/** A project's key: its id, else its name. */
export const projectKey = (pj, name) => (typeof pj?.id === 'string' && pj.id ? pj.id : `name:${name}`);

function read() {
  if (inMemory()) return memory ?? { version: 1, projects: {} };
  let j;
  try { j = JSON.parse(fs.readFileSync(fileOf(), 'utf8')); } catch { return { version: 1, projects: {} }; }
  return { version: 1, projects: j?.projects && typeof j.projects === 'object' && !Array.isArray(j.projects) ? j.projects : {} };
}
async function write(s) {
  if (inMemory()) { memory = s; return; }
  await fs.promises.mkdir(configDir(), { recursive: true, mode: 0o700 });
  const tmp = path.join(configDir(), `.${SERIALS_FILE}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
  try {
    await fs.promises.writeFile(tmp, JSON.stringify(s, null, 2) + '\n', { mode: 0o600 });
    await fs.promises.rename(tmp, fileOf());
  } catch (e) { await fs.promises.rm(tmp, { force: true }).catch(() => {}); throw e; }
}
let queue = Promise.resolve();

/** This computer's serial numbers of the project's devices: { node id: serial | null }. */
export function localSerials(pj, name) {
  const v = read().projects[projectKey(pj, name)];
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, s]) => s === null || typeof s === 'string')) : {};
}

/** A device's serial number stored on this computer (`serial`: a text; null: forgotten, any board of its kind; undefined:
 *  this computer's taken off, the project's own read again). */
export function setLocalSerial(pj, name, node, serial) {
  const run = queue.then(async () => {
    const s = read(), key = projectKey(pj, name), own = { ...(s.projects[key] || {}) };
    if (serial === undefined) delete own[node]; else own[node] = serial === null ? null : String(serial).trim();
    if (Object.keys(own).length) s.projects[key] = own; else delete s.projects[key];
    await write(s);
  });
  queue = run.catch(() => {});
  return run;
}
