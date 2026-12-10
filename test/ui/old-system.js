// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A UI test's project as a multi-device project of before format 6 (#7925): its silinx.json written on the disk in format 5,
// its profile system, no board, constraints nor top, so that opening it migrates its System document onto its bench, as a
// real project of before (server/bench-migrate.js); the API's PUT writes today's format, where no profile is kept.
import fs from 'node:fs';
import path from 'node:path';

/** The project `name` of the UI test's workspace (`env`) made a format-5 multi-device project, `more` its other fields. */
export function oldSystemProject(env, name, more = {}) {
  const file = path.join(env.server.workspace, name, 'silinx.json');
  const pj = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.writeFileSync(file, `${JSON.stringify({ ...pj, version: 5, profile: 'system', board: null, constraints: null, top: null, ...more }, null, 2)}\n`);
}
