// The MCP server's rename_signal (#7644, #2674): a drawing's signal renamed everywhere in it, as its editor's Properties
// rename it: a state diagram's, an ASM chart's or a Petri net's input, output, register (an ASM chart's), clock or reset,
// in its declaration and every condition, guard, action and output assignment naming it, through the same function
// (core/signal-rename.js renameSignal) with the same refusals; the drawing written and its HDL made again. edit_fsm's
// action rename_signal is this tool.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT, projectText } from './mcp-util.js';

const NORMALIZE = {
  fsm: async () => (await import('../core/fsm.js')).normalizeFsm,
  asm: async () => (await import('../core/asm.js')).normalizeModel,
  petri: async () => (await import('../core/petri.js')).normalizePetri,
};

export const RENAME_SIGNAL = {
  name: 'rename_signal', title: 'Rename a drawing\'s input, output or signal everywhere',
  description: 'Rename a state diagram\'s (.fsm.json), an ASM chart\'s (.asm.json) or a Petri net\'s (.pn.json) input, output, register (an ASM chart\'s internal signal), clock or reset everywhere in it, as its Properties do (core/signal-rename.js): its declaration and every condition, guard, action and output assignment that names it; the drawing written, its HDL made again. Refused, nothing written, with the reason: a signal it does not have, a name that is not an identifier, a reserved word of VHDL or Verilog, or another signal\'s or generic\'s name (in any letter case).',
  inputSchema: { type: 'object', properties: {
    project: PROJECT, file: STR('The drawing: a .fsm.json, .asm.json or .pn.json file of the project.'),
    from: STR('The signal\'s name now.'), to: STR('Its new name.'),
  }, required: ['project', 'file', 'from', 'to'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  async run({ project: name, file: rel, from, to }) {
    await readProject(name);
    if (!/\.(fsm|asm|pn)\.json$/i.test(rel)) throw toolError(`${rel}: not a state diagram, an ASM chart or a Petri net (.fsm.json, .asm.json, .pn.json)`);
    const text = await projectText(name, rel, `no file '${rel}' in the project '${name}'`);
    const R = await import('../core/signal-rename.js');
    let m;
    try { m = JSON.parse(text); } catch (e) { throw toolError(`${rel}: ${e.message}`); }
    const kind = /\.pn\.json$/i.test(rel) ? 'petri' : /\.asm\.json$/i.test(rel) ? 'asm' : 'fsm';
    m = (await NORMALIZE[kind]())(m);
    const r = R.renameSignal(m, from, to);
    if (r.error) throw toolError(`${r.error} (not applied)`);
    const changed = r.uses > 0 || from !== to;
    let sync = null;
    if (changed) {
      await P.writeFile(name, rel, JSON.stringify(m, null, 2));
      const { syncDrawing } = await import('./drawing-sync.js');
      sync = await syncDrawing(P, name, rel);
    }
    return { text: [r.message, ...(sync?.messages || [])].join('\n'),
      data: { project: name, file: rel, from, to, uses: r.uses, changed, ...(sync ? { hdl: { file: sync.target, written: !!sync.written } } : {}) } };
  },
};

export const SIGNAL_TOOLS = [RENAME_SIGNAL];
