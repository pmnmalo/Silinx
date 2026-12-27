// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// A Zynq device alone on its project's bench, with a PS–PL register map or lines of its PS's GPIO over EMIO, built by the
// local server (#9683): the top Silinx writes in place of its module, as beside other devices (server/bench-implement.js),
// in its project's own build (core/zynq-pl-build.js loneBuild): that top and the constraints file's copy in build/zynq/,
// the project's files as they are. The browser edition's: web/js/api-local.js.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { BENCH_PATH, benchFileOf } from '../core/bench-doc.js';
import { LONE_RECORD, loneEntry, loneRecord, loneZynq } from '../core/lone-build-record.js';
import { LONE_TOP_DIR, loneBuild, loneNode, lonePsProblems, loneToolchainRefusal } from '../core/zynq-pl-build.js';
import { psBootPath } from '../core/zynq-ps-boot.js';
import { fileHashes } from './bench-plan.js';
import { portsOf } from './bench-implement.js';
import { buildFolder } from './build-folder.js';

export const refusal = loneToolchainRefusal;

const text = (name, f) => P.readFile(name, f).catch(() => '');

/** The project as it is built by `steps`, its top's files written, the job told; the project itself for a simulation model. */
export async function prepare(job, name, project, steps) {
  const files = await P.fileTree(name);
  const b = await loneBuild(project, { benchText: await text(name, BENCH_PATH), files, ports: () => portsOf(name, project, { module: project.top }), read: (f) => text(name, f), steps });
  if (!b) return project;
  const root = P.projectDir(name);
  await fs.rm(await buildFolder(name, LONE_TOP_DIR), { recursive: true, force: true });
  for (const [f, t] of Object.entries(b.texts)) { const to = P.safeJoin(root, f); await fs.mkdir(path.dirname(to), { recursive: true }); await fs.writeFile(to, t); }
  job.log(b.said);
  return b.project;
}

/** The problems of the project `name`'s lone Zynq device's PS (check_drawing's of its bench `benchText`): sentences. */
export async function problems(name, project, benchText) {
  const node = loneNode(project, benchText);
  return lonePsProblems(node, await P.fileTree(name), node?.psMap ? { [node.psMap]: await text(name, node.psMap) || null } : null);
}

// the project's lone Zynq device now: { project, node, now (its record) }, or null
async function current(name) {
  const project = await P.readProject(name), files = await P.fileTree(name), bench = benchFileOf(files);
  const node = loneZynq(project, files, bench ? await text(name, bench) : null);
  return node && { project, node, now: await loneRecord(project, node, { files, hash: (fs) => fileHashes(name, fs) }) };
}

/** An implementation `run` of the project `name` by `steps`, what it was built from recorded when its device is a Zynq alone
 *  (#4692, core/lone-build-record.js): the record and the boot image of before gone as it starts, the record written once done. */
export async function recorded(name, steps, run) {
  const c = steps.includes('synth') ? await current(name) : null;
  if (!c) return run();
  const at = (f) => P.safeJoin(P.projectDir(name), f);
  for (const f of [LONE_RECORD, psBootPath(c.node)]) await fs.rm(at(f), { force: true });
  const r = await run();
  await fs.writeFile(at(LONE_RECORD), JSON.stringify(c.now, null, 2) + '\n');
  return r;
}

/** The project's lone Zynq device's entry, as its build plan's (loneEntry's); null: not such a project. */
export async function entry(name) {
  const c = await current(name), at = (f) => P.safeJoin(P.projectDir(name), f);
  return c && loneEntry(c.project, c.node, { was: await fs.readFile(at(LONE_RECORD), 'utf8').catch(() => null), now: c.now,
    there: (f) => fs.stat(at(f)).then((s) => s.isFile(), () => false) });
}
