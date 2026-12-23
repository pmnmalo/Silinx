// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP server's move of a function of a Zynq device's PS program into the PL and back (#9246, core/zynq-pl-move.js), the
// editor's Move Function to the PL and Move Function Back to the PS (web/js/zynq-move-ui.js): its checks and words, all of
// it or nothing (server/command-store.js); a version of the project kept first (server/mcp-versions.js).
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';
import { wholeCommand } from './command-store.js';

export const ZYNQ_MOVE_TOOLS = [
  {
    name: 'move_function', title: 'Move a function of a Zynq\'s PS program to the PL, or back',
    description: 'Move a C function of a Zynq device\'s PS program into the PL through Silinx HLS (to pl), as the editor\'s Move Function to the PL: its C goes to <device>/<function>.c, the program keeps its signature with a generated driver of its registers (AXI4-Lite, Vitis HLS\'s layout), and the device\'s psFn names it: simulate and run_process then run and build it in the PL. Its arguments and result: integers of 8 to 64 bits (or bool) by value, or void; no pointers, globals, statics nor calls. One function a device. to ps: moved back, as its HLS source has it now, that source sent to the trash. A version is kept first.',
    inputSchema: { type: 'object', properties: { project: PROJECT, function: STR('The function\'s name.'),
      to: { type: 'string', enum: ['pl', 'ps'], description: 'pl: into the PL; ps: back into the program.' },
      device: STR('The Zynq device\'s name on the bench (needed with several).'), file: STR('The program\'s C file it is in (default: found in the device\'s ps/).') },
    required: ['project', 'function', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run({ project: name, function: fn, to, device = null, file = null }) {
      await readProject(name);
      const { moveFunction } = await import('../core/zynq-pl-move.js');
      let r;
      try { r = await wholeCommand(name, (p) => moveFunction(p, name, { fn, to, device, file })); } catch (e) { throw toolError(e.message); }
      const { lines, ...data } = r;
      return { text: [...lines, ...r.warnings.map((w) => `WARNING: ${w}`)].join('\n'), data: { project: name, ...data } };
    },
  },
];
