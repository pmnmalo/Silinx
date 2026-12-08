// The MCP server in a project with no device (#3780, core/project-kind.js): what the interface hides there, its tools
// refuse, with the interface's messages: the flow (implementation, its reports, the board, the logic analyzer, the
// constraints, the device's wizards, Silinx HLS) and ISE's export; its HDL is the bench's, as any project's (#7892).
// server/mcp.js asks before every call.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { DESIGN_ONLY_MESSAGES as M, DESIGN_KIND, asDesignProject, toDesignProject } from '../core/project-kind.js';
import { noDevice } from '../core/project-devices.js';
import { profileOf } from '../core/project-profile.js';
import { toolError } from './mcp-util.js';

// the tools of the flow: none runs in a design project
const FLOW_TOOLS = new Set(['run_process', 'get_report', 'timing_paths', 'program_board', 'capture_settings', 'capture', 'check_constraints',
  'pin_planning', 'constraints_wizard', 'clock_manager', 'block_memory', 'xadc_wizard', 'set_process_properties', 'c_simulation', 'c_cosimulation', 'c_synthesis_report', 'c_generated']);
/** Why the call of `tool` with `args` is refused in a design project (a message), or null: the project is not one, or
 *  the call is one of its tools. */
function designOnlyRefusal(tool, args, pj) {
  if (!noDevice(pj)) return null;
  if (FLOW_TOOLS.has(tool)) return M.flow(pj.name);
  return tool === 'export_project' && args.kind === 'xilinx' ? M.ise(pj.name) : null;   // (Export Project offers Silinx's alone, #3891)
}

/** Throws the refusal of a call in a design project (designOnlyRefusal): the project named by its `project` argument. */
export async function checkDesignOnly(tool, args) {
  if (typeof args?.project !== 'string' || tool === 'set_design_properties') return;
  let pj;
  try { pj = await P.readProject(args.project); } catch { return; }   // (no such project: the tool says so)
  const why = designOnlyRefusal(tool, args, pj);
  if (why) throw toolError(why);
}

/** The HDL files a project's drawings generate (their `generatedFile`), each its drawing's: { hdl: drawing }. */
async function drawingsOfHdl(name) {
  const out = {};
  for (const f of (await P.fileTree(name)).filter(f => /\.(sch|asm|tt|bool|fsm|pn|circ|regs)\.json$/.test(f))) {
    try {
      const d = JSON.parse(await fs.readFile(path.join(P.projectDir(name), f), 'utf8'));
      if (typeof d.generatedFile === 'string') out[d.generatedFile] = f;
    } catch { /* unreadable: none */ }
  }
  return out;
}
/** The HDL files a project's drawings generate: the HDL that is no source of the user's own. */
export const generatedFiles = async name => Object.keys(await drawingsOfHdl(name));

/** project_info of a project with no device: its top and test bench, its files (its HDL too, #7892), no device, board
 *  or constraints (what its Design pane and Files tab show). */
export function designProjectInfo(name, pj, tree) {
  const files = tree.filter(f => !/^build\//.test(f) && f !== 'silinx.json');
  const data = { project: name, kind: DESIGN_KIND, top: pj.top || null, simTop: pj.simTop || null, device: null, board: null, constraints: null, files };
  return { text: [`${name}: no device on its bench, top ${data.top || '(none)'}, test bench ${data.simTop || '(none)'}`, ...files.map(f => `  ${f}`)].join('\n'), data,
    untrusted: 'the project\'s settings and files\' names' };
}

/** set_design_properties' kind design (Design Properties' "Design and simulation only (no FPGA)"): the project made a
 *  design project, refused when it has HDL or C sources of its own (core/project-kind.js toDesignProject). */
export async function makeDesignProject(name, pj, args) {
  if (profileOf(pj) === 'logic') throw toolError(`the project '${name}' is a design and simulation project already`);   // (a change of profile, #7892's fourth part takes it out)
  const other = ['board', 'variant', 'part', 'package', 'speed', 'synth_tool', 'preferred_language', 'update_constraints'].filter(k => args[k] !== undefined);
  if (other.length) throw toolError(`kind: a design and simulation project has no ${other.join(', ')}`);
  const r = toDesignProject(pj, await generatedFiles(name));
  if (r.error) throw toolError(r.error);
  // (its board's part off its bench first, as Change Mode's Circuit does, #6834: the bench says what it has, #7892; its
  // settings back in its silinx.json)
  const { benchWithoutBoards } = await import('../core/project-bench.js');
  const { BENCH_PATH } = await import('../core/system-doc.js');
  const off = benchWithoutBoards(await P.readFile(name, BENCH_PATH).catch(() => null) ?? '');
  if (off) await P.writeFile(name, BENCH_PATH, off.text);
  await P.updateProject(name, cur => asDesignProject(cur));
  const kept = pj.constraints && await fs.stat(path.join(P.projectDir(name), pj.constraints)).then(() => true, () => false) ? ` (${pj.constraints} left on the disk, out of the project)` : '';
  return { text: `${name}: a design and simulation project now (no FPGA): no board, no constraints${kept}.`, data: { project: name, kind: DESIGN_KIND, board: null, device: null, constraints: null } };
}
