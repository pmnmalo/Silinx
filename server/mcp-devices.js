// The devices of a project as the MCP server's answers list them (project_info's `devices`, new_project's for a processor
// board, #10872; out of server/mcp-projects.js, as they were).
import * as P from './projects.js';
import { devicesOnBench } from '../core/project-devices.js';
import { benchDevices } from '../core/bench-shape.js';
import { benchFileOf } from '../core/bench-doc.js';

/** The devices on a project's bench, #7892: what it is; [] read without its bench: { id, name, kind, board, type }, each
 *  with its name, #8950 (its node's and its folder's, the part's label, else its id, core/bench-circuit.js boardNodeId;
 *  `names` its bench's, benchNames). */
export const devicesOf = (p, names = {}) => (devicesOnBench(p) ?? []).map(({ id, kind, board, type }) => ({ id, name: names[id] ?? id, kind, board: board ?? null, type }));
/** The names of the devices of the project `name`'s bench by their part ids: { F1: 'fpga' } (a part with no label, none). */
export async function benchNames(name) {
  const files = await P.fileTree(name).catch(() => []);
  const doc = benchFileOf(files);
  if (!doc) return {};
  try { return Object.fromEntries(benchDevices(JSON.parse(await P.readFile(name, doc))).filter(d => d.label).map(d => [d.id, d.label])); } catch { return {}; }
}
