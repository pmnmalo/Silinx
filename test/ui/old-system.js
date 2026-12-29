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

/** The sources of the folder `from` of the project `name` made the devices' `to`, each its own copy, in the folder itself as uart-two-fpga's (an
 *  example's folder has its board's name, `basys2/`, and a build reads its device's, #11655); its constraints, its board's, with none.
 *  Before the project opens. */
export function deviceFolders(env, name, from, to) {
  const dir = path.join(env.server.workspace, name), file = path.join(dir, 'silinx.json'), pj = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const id of to) fs.cpSync(path.join(dir, from, 'src'), path.join(dir, id), { recursive: true });
  fs.rmSync(path.join(dir, from), { recursive: true });
  const files = pj.files.flatMap((f) => (f.path.startsWith(`${from}/src/`) ? to.map((id) => ({ ...f, path: `${id}/${f.path.slice(from.length + 5)}` })) : f.path.startsWith(`${from}/`) ? [] : [f]));
  fs.writeFileSync(file, `${JSON.stringify({ ...pj, files }, null, 2)}\n`);
}
