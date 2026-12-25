// The MCP server's bench as a project's top (#5402, core/bench-top.js), as the interface's (web/js/bench-top-ui.js):
// set_top with its bench keeps the top of a bench of several devices its bench (a System document of before is no top: only
// its migration reads it, #7925); set_top with a module of such a bench sets the top module of the FPGA whose folder holds it,
// the bench staying the project's top (#5583).
import fsp from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { toolError, projectPath, readProject, deviceName, systemFileArg } from './mcp-util.js';
import { isSystemSource, readBenchModel, systemFileText, BENCH_PATH } from '../core/bench-doc.js';
import { systemTopRefusal, toSystemTop, nodeTop, nodeUntop } from '../core/bench-top.js';
import { renamedLine } from '../core/top-constraints.js';
import { takenBack } from '../core/take-back.js';
import { nodeOfPath } from '../core/bench-layout.js';
import { systemOnBench } from '../core/project-devices.js';

const SERVER = P;

// the project's bench (#6477: core/bench-doc.js benchFileOf; a System document of before is read only by its migration,
// #7925), else none
export async function projectBenchModel(name) {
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
    file = await systemFileArg(name, file);   // (a System document of before: its bench once migrated, #7925)
    if (!isSystemSource(file)) throw toolError(`'${file}' is not the project's bench (${BENCH_PATH})`);   // (#6477)
    await fsp.access(await projectPath(name, file)).catch(() => { throw toolError(`${file}: no such file in the project '${name}'`); });
  }
  const sys = file || await projectBenchModel(name);
  if (!sys) throw toolError(`the project '${name}' has no bench (${BENCH_PATH})`);
  const r = toSystemTop(pj, sys);
  await P.updateProject(name, () => r.pj);
  return { text: `${name}: its bench ${r.file} its top.`,
    data: { project: name, top: r.file, bench: r.file, system: r.file } };   // (system: its old name, for one release, #10872)
}

/** The file of the module `mod` for set_top in a multi-device project `name` (`pj`; `srcs` its sources, #10308): the device `node`'s own,
 *  else the Library's; with no `node`, one of several devices' folders refused; null: found by its name alone. */
export async function nodeTopFile(name, pj, srcs, mod, node) {
  if (!systemOnBench(pj)) return null;
  const { deviceModuleFile, filesDeclaring } = await import('../core/device-sources.js');
  if (node != null) return deviceModuleFile(srcs, mod, node);
  const r = readBenchModel(await P.readFile(name, BENCH_PATH).catch(() => ''), { path: BENCH_PATH, project: name });
  const ids = r.error ? [] : r.system.nodes.map(n => n.id);
  const at = [...new Set(filesDeclaring(srcs, mod).map(f => nodeOfPath(f, ids)).filter(Boolean))];
  if (at.length > 1) throw toolError(`'${mod}' is a module of ${at.join(' and of ')}: say which board's top it is (node)`);
  return null;
}

/** A multi-device project's set_top of the module `mod` (its file `file`, #5583): the top module of the FPGA node whose folder
 *  holds it (`node`: that board's, a Library module's too, #8228), written in its System document; the System stays the
 *  project's top. */
export async function makeNodeTop(name, mod, file, node = null, P = SERVER) {   // (P: the store of a command it is part of, #9369)
  const sys = await projectBenchModel(name);
  if (!sys) throw toolError(`the project '${name}' has no bench (bench.circ.json)`);
  const old = await fsp.readFile(await projectPath(name, sys), 'utf8');
  const r0 = readBenchModel(old, { path: sys, project: name });
  if (r0.error) throw toolError(`${sys}: ${r0.error}`);
  // (an FPGA's constraints file following its top, #8302: the project's paths and modules)
  const modules = (await (await import('../core/rename-module.js')).projectModules(P, name)).map((m) => m.name);
  const r = nodeTop(r0.system, mod, file, { node, files: await P.fileTree(name), modules });   // (the board said, a Library module's, #8228)
  if (r.error) throw toolError(r.error);
  // (its file renamed first, then its bench, as the interface's: web/js/bench-top-ui.js; back when the bench is not written, #10942)
  await takenBack(async (undo) => {
    if (r.rename) {
      await P.renameFile(name, r.rename.from, r.rename.to);
      undo(`${r.rename.to} → ${r.rename.from}`, () => P.renameFile(name, r.rename.to, r.rename.from));
    }
    // (a bench-only project's: its FPGA part's module, #6477)
    if (r.system) await P.writeFile(name, sys, systemFileText(sys, r.system, old));
  });
  const lines = [`${name}: ${r.text}.`, ...(r.rename ? [`${renamedLine(r.node, r.rename.from, r.rename.to, mod)}.`] : [])];
  return { text: lines.join('\n'), data: { project: name, top: sys, node: r.node, nodeTop: mod ?? file, ...(r.firmware ? { firmware: r.firmware } : {}), ...(r.constraints ? { constraints: r.constraints } : {}), changed: !!r.system } };
}

/** A multi-device project's unset_top of the module `mod` (its file `file`, #7533): the FPGA node whose top module it is has
 *  none then, written in its bench; the other nodes keep theirs, the System stays the project's top. */
export async function unsetNodeTop(name, mod, file = null, node = null) {
  const sys = await projectBenchModel(name);
  if (!sys) throw toolError(`the project '${name}' has no bench (bench.circ.json)`);
  const old = await fsp.readFile(await projectPath(name, sys), 'utf8');
  const r0 = readBenchModel(old, { path: sys, project: name });
  if (r0.error) throw toolError(`${sys}: ${r0.error}`);
  const r = nodeUntop(r0.system, mod, file, { node });
  if (r.error) throw toolError(r.error);
  await P.writeFile(name, sys, systemFileText(sys, r.system, old));
  return { text: `${name}: ${r.text}.`, data: { project: name, top: sys, node: r.node, unset: mod } };
}
