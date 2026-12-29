// The records Silinx keeps in the configuration folder (~/.silinx, SILINX_CONFIG_DIR's), a JSON file each: the projects
// trusted (server/trust-store.js), their back-ups (server/backup-store.js), the boards' serial numbers
// (server/board-serials.js). One reading, changing and writing for all: the changes of one process one after another, and
// those of two (`silinx serve` and `silinx mcp`) too, each under a lock across processes (server/project-lock.js, as a
// project's, #4726), so that none is written over the other's (#10617). The file is written atomically, its owner's only. A
// test run whose configuration folder is the user's own keeps its records in memory (server/toolchain.js
// refuseUserConfigInTests: it never reads nor writes them).
import fs from 'node:fs';
import path from 'node:path';
import { configDir, refuseUserConfigInTests } from './toolchain.js';
import { withFileLock } from './project-lock.js';
import { replaceFlushed } from './flushed.js';
import { keepDamaged } from './damaged-files.js';

const FILES = new Set();   // (the records' files, their names)
/** The records' files that are there to be read (absolute): none in a test run on the user's own folder. */
export const recordFiles = () => (inMemory() ? [] : [...FILES].map(f => path.join(configDir(), f)));
const inMemory = () => { try { refuseUserConfigInTests(); return false; } catch { return true; } };

/** The records of the configuration folder's `file`. `parse(text, error)`: what its text holds (null: no file
 *  yet, or one that cannot be read, its `error`). Returns
 *  { read() → the records as they are now, change(fn) → fn(records) run on them, then what it returns, or the records it
 *  changed, written (nothing when they are the same) }. */
export function configRecords(file, parse) {
  FILES.add(file);
  let memory = null, queue = Promise.resolve();
  const fileOf = () => path.join(configDir(), file);
  const read = () => {
    if (inMemory()) return parse(memory, null);
    let text;
    try { text = fs.readFileSync(fileOf(), 'utf8'); } catch (e) { return parse(null, e.code === 'ENOENT' ? null : e); }
    return parse(text, null);
  };
  const write = async s => {
    const text = JSON.stringify(s, null, 2) + '\n';
    if (inMemory()) { memory = text; return; }
    await fs.promises.mkdir(configDir(), { recursive: true, mode: 0o700 });
    keepDamaged(fileOf());   // (never replaced in silence, #11552)
    await replaceFlushed(fileOf(), text, { mode: 0o600 });
  };
  const once = async fn => {
    const s = read(), before = JSON.stringify(s);
    const next = await fn(s) ?? s;
    if (JSON.stringify(next) !== before) await write(next);
  };
  const change = fn => {
    const run = queue.then(() => (inMemory() ? once(fn) : withFileLock(configDir(), file, () => once(fn), { what: `Silinx's ${file}` })));
    queue = run.catch(() => {});
    return run;
  };
  return { read, change };
}

/** What a records file of the form { version, projects: { key: record } } holds: none when it is not there or cannot be read. */
export const recordsByProject = text => {
  let j = null;
  try { j = JSON.parse(text); } catch { /* none known */ }
  return { version: 1, projects: j?.projects && typeof j.projects === 'object' && !Array.isArray(j.projects) ? j.projects : {} };
};
