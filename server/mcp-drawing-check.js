// Silinx - the drawings' HDL files checked before the MCP's flows (#5872, core/drawing-sync.js checkDrawings), as the
// interface checks them before its runs (web/js/drawing-check.js): a drawing replaced in the project's folder has its
// HDL made again, an HDL file edited by hand is kept in a version and made again from its drawing (a warning), before
// the tool reads the sources. A drawing with errors is the flow's to say (its stale HDL an error, #303, #5799).
import * as P from './projects.js';

/** The tools that run a flow on the project's sources: the drawings checked before each. */
export const FLOW_TOOLS = new Set(['check_syntax', 'check_constraints', 'simulate', 'simulate_drawing', 'verify', 'run_process', 'timing_paths',
  'export_project', 'grade', 'check_system', 'c_simulation', 'c_cosimulation']);

/** The drawings of the tool's project checked before it runs (server/mcp.js): the lines to say (what was made again,
 *  the HDL files changed outside Silinx), [] for none or another tool. */
export async function checkBeforeTool(tool, args) {
  // (check_drawing on a System's bench, #6590: check_system's of before, a flow)
  const bench = tool === 'check_drawing' && (await import('../core/system-doc.js')).isSystemSource(args?.file);
  if (!(FLOW_TOOLS.has(tool) || bench) || typeof args?.project !== 'string') return [];
  try { await P.readProject(args.project); } catch { return []; }   // (no such project: the tool's own error)
  const { checkDrawings } = await import('./drawing-sync.js');
  try {
    const r = await checkDrawings(P, args.project, { make: true });   // (a drawing's missing target made first, #7708)
    return r.results.filter(x => !x.stale).flatMap(x => x.messages);
  } catch (e) { return [`WARNING: the drawings' HDL files not checked: ${e.message}`]; }
}

// a drawing's target made (#7708, the interface's badge click): its HDL, C or MicroPython, made again from it or made when
// missing; a file changed by hand kept in a version first (#5872, #7647)
export const DRAWING_TARGET_TOOLS = [
  {
    name: 'make_target', title: 'Make a drawing\'s target',
    description: 'Make a drawing\'s target from it, as a click on its missing badge does (#7708): its HDL file, or in a processor node its C, C++ or MicroPython; made again when it exists (a file changed by hand kept in a version first, said), made when it is missing. Refused, said why: a drawing with errors, a file of its name in the way. The flows (check_syntax, simulate, run_process…) make a missing one first themselves.',
    inputSchema: { type: 'object', properties: { project: { type: 'string', description: 'The project.' }, file: { type: 'string', description: 'The drawing (its path in the project).' } }, required: ['project', 'file'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ project: name, file }) {
      const { toolError, readProject } = await import('./mcp-util.js');
      await readProject(name);
      if (!(await P.fileTree(name)).includes(file)) throw toolError(`no file ${file} in the project '${name}'`);
      const S = await import('./drawing-sync.js');
      const r = await S.syncDrawing(P, name, file) ?? await S.adoptDrawing(P, name, file, { deleted: true });
      if (!r) throw toolError(`${file} has no target to make: not a drawing, or one with no HDL nor code here (a bench, a node that is no device)`);
      if (r.stale) throw toolError(`${file}: its target not made: it has errors: ${r.stale}`);
      if (!r.target) throw toolError(r.messages.join('\n') || `${file}: its target not made`);
      const lines = r.written || r.removed ? r.messages : [`${r.target} is ${file}'s already`, ...r.messages];
      return { text: lines.join('\n'), data: { project: name, file, target: r.target, written: !!(r.written || r.removed), warnings: r.messages.filter((l) => /^WARNING/.test(l)) } };
    },
  },
];
