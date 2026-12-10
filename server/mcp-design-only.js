// The MCP server in a project with no device (#3780, core/project-kind.js): what the interface hides there, its tools
// refuse, with the interface's messages: the flow (implementation, its reports, the board, the logic analyzer, the
// constraints, the device's wizards, Silinx HLS) and ISE's export; its HDL is the bench's, as any project's (#7892).
// server/mcp.js asks before every call.
import fs from 'node:fs/promises';
import path from 'node:path';
import * as P from './projects.js';
import { DESIGN_ONLY_MESSAGES as M } from '../core/project-kind.js';
import { noDevice } from '../core/project-devices.js';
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
  const data = { project: name, top: pj.top || null, simTop: pj.simTop || null, device: null, board: null, constraints: null, files };
  return { text: [`${name}: no device on its bench, top ${data.top || '(none)'}, test bench ${data.simTop || '(none)'}`, ...files.map(f => `  ${f}`)].join('\n'), data,
    untrusted: 'the project\'s settings and files\' names' };
}

