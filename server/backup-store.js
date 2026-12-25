// The projects' last back-ups (#4971, core/backup.js), recorded outside them: in the configuration folder
// (~/.silinx/backups.json, SILINX_CONFIG_DIR's), by the project's folder (where it really is, as the trust records:
// server/trust-store.js). A back-up is a Silinx export (Export Project (.zip) as a Silinx project, the MCP's
// export_project) or a push to GitHub (Push to GitHub, the MCP's git_push); project_info reports the last one. A project
// renamed takes its record along; one deleted loses it. A test run whose configuration folder is the user's own keeps its
// records in memory (server/config-records.js, which reads and writes them all).
import { configRecords, recordsByProject } from './config-records.js';
import { folderKey } from './trust-store.js';
import { backupOf, recordBackup, moveBackup, forgetBackup } from '../core/backup.js';

// the records ({ version, projects: { ':<folder>': { since, last, how } } }): written only when a change changed them (a deletion
// of a project never backed up writes nothing)
const records = configRecords('backups.json', recordsByProject);
const change = fn => records.change(s => { fn(s.projects); });

/** A project's folder (absolute) backed up now: how, 'export' | 'github'. */
export const record = (dir, how, now = Date.now()) => change(p => { recordBackup(p, folderKey(dir), how, now); });
/** A project's record ({ since, last, how }) by its folder, or null. */
export const backupOfDir = dir => backupOf(records.read().projects, folderKey(dir));
/** A project's record moved with its folder (renamed): from its old folder's key to its new folder. */
export const move = (fromKey, toDir) => change(p => { moveBackup(p, fromKey, folderKey(toDir)); });
/** A project's record removed (deleted), by its folder's key (taken while the folder was there). */
export const forget = key => change(p => { forgetBackup(p, key); });
