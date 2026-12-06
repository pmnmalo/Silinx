// The MCP server's System as a project's top (#5402, core/system-top.js), as the interface's (web/js/system-top-ui.js):
// set_top with its System (its bench) keeps a multi-device project's top its System; with a System document in a project that is
// no multi-device project, refused (#6714: a multi-device project is made by set_design_properties mode system, its bench with it);
// set_top with a module of a multi-device project sets the top module of the FPGA node whose folder holds it, the System staying the project's top (#5583). Off in a release, as Systems are.
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, projectPath, readProject, deviceName } from './mcp-util.js';
import { isSystemFile, isSystemSource, readSystem, writeSystem, systemFileText, BENCH_PATH } from '../core/system-doc.js';
import { profileOf } from '../core/project-profile.js';
import { systemTopRefusal, toSystemTop, nodeTop, nodeUntop } from '../core/system-top.js';

// the project's System document: the one at its root or in src/, else none
async function projectSystem(name) {
  for (const dir of ['', 'src']) {
    const files = await fsp.readdir(dir ? path.join(P.projectDir(name), dir) : P.projectDir(name), { withFileTypes: true }).catch(() => []);
    const f = files.find(e => e.isFile() && isSystemFile(e.name));
    if (f) return dir ? `${dir}/${f.name}` : f.name;
  }
  // (else its bench, a bench-only project's System, #6477: core/system-doc.js systemFileOf)
  for (const f of [BENCH_PATH, 'shield/shield.circ.json']) if (await fsp.stat(path.join(P.projectDir(name), f)).catch(() => null)) return f;
  return null;
}

/** The multi-device project `name`'s top its System `file` again (none: its System); refused in a project that is no System
 *  project (#6714). */
export async function makeSystemTop(name, file = null) {
  const pj = await readProject(name);
  const why = systemTopRefusal(pj);
  if (why) throw toolError(why);
  if (file) {
    if (!isSystemSource(file)) throw toolError(`${file}: a System is a .sys.json or a bench (${BENCH_PATH})`);   // (a bench, #6477)
    await fsp.access(await projectPath(name, file)).catch(() => { throw toolError(`${file}: no such file in the project '${name}'`); });
  }
  const sys = file || await projectSystem(name);
  if (!sys) throw toolError(`the multi-device project '${name}' has no bench (${BENCH_PATH})`);
  const r = toSystemTop(pj, sys);
  await P.updateProject(name, () => r.pj);
  return { text: `${name}: its System ${r.file} its top.`,
    data: { project: name, kind: 'system', profile: profileOf(r.pj), top: r.file, system: r.file } };
}

/** A multi-device project's set_top of the module `mod` (its file `file`, #5583): the top module of the FPGA node whose folder
 *  holds it, written in its System document; the System stays the project's top. */
export async function makeNodeTop(name, mod, file) {
  const sys = await projectSystem(name);
  if (!sys) throw toolError(`the multi-device project '${name}' has no bench (bench.circ.json)`);
  const old = await fsp.readFile(await projectPath(name, sys), 'utf8');
  const r0 = readSystem(old, { path: sys, project: name });
  if (r0.error) throw toolError(`${sys}: ${r0.error}`);
  const r = nodeTop(r0.system, mod, file);
  if (r.error) throw toolError(r.error);
  // (a bench-only project's: its FPGA part's module, #6477)
  if (r.system) await fsp.writeFile(await projectPath(name, sys, 'write'), isSystemFile(sys) ? writeSystem(r.system) : systemFileText(sys, r.system, old));
  return { text: `${name}: ${r.text}.`, data: { project: name, top: sys, node: r.node, nodeTop: mod ?? file, ...(r.firmware ? { firmware: r.firmware } : {}), changed: !!r.system } };
}

/** A multi-device project's unset_top of the module `mod` (its file `file`, #7533): the FPGA node whose top module it is has
 *  none then, written in its bench; the other nodes keep theirs, the System stays the project's top. */
export async function unsetNodeTop(name, mod, file = null) {
  const sys = await projectSystem(name);
  if (!sys) throw toolError(`the multi-device project '${name}' has no bench (bench.circ.json)`);
  const old = await fsp.readFile(await projectPath(name, sys), 'utf8');
  const r0 = readSystem(old, { path: sys, project: name });
  if (r0.error) throw toolError(`${sys}: ${r0.error}`);
  const r = nodeUntop(r0.system, mod, file);
  if (r.error) throw toolError(r.error);
  await fsp.writeFile(await projectPath(name, sys, 'write'), isSystemFile(sys) ? writeSystem(r.system) : systemFileText(sys, r.system, old));
  return { text: `${name}: ${r.text}.`, data: { project: name, top: sys, node: r.node, unset: mod } };
}
