// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Write PYNQ Overlay in the local server (#9247, core/pynq-overlay.js): a job that writes a Zynq device's overlay in its build
// folder's pynq/, one of before replaced. POST /projects/:p/pynq; the MCP's run_process pynq.
import fs from 'node:fs/promises';
import * as P from './projects.js';
import { benchFileOf } from '../core/bench-doc.js';
import { PYNQ_NAME, pynqNode, pynqOverlay } from '../core/pynq-overlay.js';
import { createJob } from './jobs.js';
import { bitEntry } from './zynq-ps-compile.js';
import { buildFolder } from './build-folder.js';

/** The job; its result { node, dir, files (their names) }. `node`: a device of a bench of several; refused before it starts when there is none. */
export async function startPynqOverlay(name, { node: id } = {}) {
  const pj = await P.readProject(name), files = await P.fileTree(name), bench = benchFileOf(files);
  const text = (f) => P.readFile(name, f).catch(() => '');
  const { node, error } = pynqNode(name, pj, files, bench ? await text(bench) : null, id || null);
  if (error) throw new P.HttpError(400, error);
  return createJob('pynq', async (job) => {
    job.log(`${PYNQ_NAME}: ${node.id}`);
    const at = (f) => P.safeJoin(P.projectDir(name), f);
    const r = await pynqOverlay(node, { files, text, entry: await bitEntry(name, node), read: (f) => fs.readFile(at(f)) });
    if (r.error) throw new Error(r.error);   // (its line the job's own)
    await fs.rm(await buildFolder(name, r.dir), { recursive: true, force: true });
    await fs.mkdir(at(r.dir), { recursive: true });
    for (const f of r.files) await fs.writeFile(at(`${r.dir}/${f.name}`), f.data);
    for (const l of r.lines) job.log(l);
    return { node: node.id, dir: r.dir, files: r.files.map((f) => f.name) };
  }, { meta: { project: name, node: node.id } });
}
