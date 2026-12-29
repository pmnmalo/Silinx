// The device a tool of the MCP server is asked about by its name (`node`, #11290): the same for every tool, whether the
// device is alone on the bench or beside others. An FPGA alone is the project itself (its top, its board, its build in
// build/): its name says no more than none; one of several is its bench's node; a name that no device of the bench has
// is refused, with those there are.
import * as P from './projects.js';
import { benchDevicesOf, benchLoneOf, severalNodes } from '../core/bench-devices.js';
import { benchFileOf } from '../core/bench-doc.js';
import { isFpga } from '../core/bench-constraints.js';
import { benchTexts } from './bench-texts.js';
import { toolError } from './mcp-util.js';

/** The devices of the project `pj` (`name`)'s bench: { ids, lone (the name of the FPGA alone on it, the project's own, or null) }. */
export async function benchNames(name, pj) {
  const files = await P.fileTree(name), at = { files, texts: await benchTexts(name, files, benchFileOf(files)) };
  const lone = benchLoneOf(pj, at);
  return { ids: (benchDevicesOf(pj, at) ?? []).map((n) => n.id), lone: isFpga(lone) ? lone.id : null };
}

/** The `node` a tool goes on with: undefined for none, or for the name of the FPGA alone on the bench (the project's own);
 *  `node` for a device of several, `*` too; a name of no device refused. */
export async function askedNode(name, pj, node) {
  if (node == null || node === '*') return node ?? undefined;
  const { ids, lone } = await benchNames(name, pj);
  const own = ids.find((x) => x.toLowerCase() === String(node).toLowerCase());
  // (a bench that cannot be read, a name of no identifier in it: its own problem said, not that it has no device)
  if (own === undefined && !ids.length) {
    const files = await P.fileTree(name), r = (await import('../core/project-bench-model.js')).projectBenchModel(pj, { files, texts: await benchTexts(name, files, benchFileOf(files)) });
    if (r.error) throw toolError(`${r.system}: ${r.error}`);
  }
  if (own === undefined) throw toolError(`node: no device '${node}' on the bench${ids.length ? ` (${ids.join(', ')})` : ' (none)'}`);
  return own === lone ? undefined : own;
}

/** The devices the FPGAs of the project `pj`'s bench have, its own `node` alone when one is named (#11290): what a process property of
 *  the whole project (its Optimization, a family's Place & Route) is judged by: [{ family, part, package, speed }]. */
export async function fpgaDevices(name, pj, node) {
  const at = await askedNode(name, pj, node), files = await P.fileTree(name);
  const nodes = severalNodes(pj, { files, texts: await benchTexts(name, files, benchFileOf(files)) });
  const { nodeDevice } = await import('../core/bench-fpga-project.js');
  const fpgas = nodes?.filter(isFpga) ?? [];
  if (at !== undefined && !fpgas.some((n) => n.id === at)) throw toolError(`node: ${at} is not an FPGA`);
  return fpgas.length ? fpgas.filter((n) => at === undefined || n.id === at).map(nodeDevice).filter(Boolean) : [pj.device];
}

/** The project `pj` as the device `node` has it and its build folder: { node, project, dir }; the project's own with none. With
 *  several devices on the bench and none named, refused, naming them. */
export async function askedDevice(name, pj, node) {
  const at = await askedNode(name, pj, node);
  if (at !== undefined) {
    try { const b = await (await import('./bench-implement.js')).nodeBuild(name, at); return { node: at, project: b.module || b.project.psDir ? b.project : { ...b.project, top: '' }, dir: b.dir }; } catch (e) { throw toolError(e.message); }
  }
  const { ids } = await benchNames(name, pj);
  if (ids.length > 1) throw toolError(`node: the bench has several devices (${ids.join(', ')}): say which`);
  return { node: undefined, project: pj, dir: 'build' };
}
