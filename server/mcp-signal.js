// The MCP server's rename_signal (#7644, #2674): a drawing's signal renamed everywhere in it, as its editor's Properties
// rename it: a state diagram's, an ASM chart's or a Petri net's input, output, register (an ASM chart's), clock or reset,
// in its declaration and every condition, guard, action and output assignment naming it, and a port outside it too (the
// module's instances in the HDL sources and schematics, its symbol, its device's constraints), through the same function
// (core/rename-signal-project.js) with the same refusals and warnings; a version kept first when an HDL source or a
// constraints file changes. edit_fsm's action rename_signal is this tool.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';
import { versionBefore } from './versions.js';

export const RENAME_SIGNAL = {
  name: 'rename_signal', title: 'Rename a drawing\'s input, output or signal everywhere',
  description: 'Rename a state diagram\'s (.fsm.json), an ASM chart\'s (.asm.json) or a Petri net\'s (.pn.json) input, output, register, clock or reset everywhere, as its Properties do: in the drawing (its conditions, guards, actions, outputs) and, a port, in the module\'s HDL instances (named associations), schematic instances (wires kept), symbol and its device\'s constraints; the HDL made again; a version kept first when an HDL source or constraints file changes. Refused, nothing written, with the reason: a signal it lacks, not an identifier, a reserved word, another signal\'s or generic\'s name. An instance that cannot follow (.*, a symbol out of date) is a warning.',
  inputSchema: { type: 'object', properties: {
    project: PROJECT, file: STR('The drawing: a .fsm.json, .asm.json or .pn.json file of the project.'),
    from: STR('The signal\'s name now.'), to: STR('Its new name.'),
  }, required: ['project', 'file', 'from', 'to'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  async run({ project: name, file: rel, from, to }) {
    await readProject(name);
    const { renameSignalInProject, HAND_WRITTEN } = await import('../core/rename-signal-project.js');
    let r, kept = null;
    try {
      // (a version kept first when an HDL source or a constraints file changes, #5740)
      r = await renameSignalInProject(P, name, rel, from, to, { before: async ({ changed }) => {
        if (!changed.some((p) => HAND_WRITTEN.test(p))) return;
        const v = await versionBefore(P, name, 'before-rename', { author: 'MCP' });
        if (v?.error) kept = `WARNING: rename_signal: no version of '${name}' kept before it: ${v.error}.`;
      } });
    } catch (e) { throw toolError(`${e.message} (not applied)`); }
    const lines = [r.message, ...r.warnings.map((w) => `WARNING: ${w}`), ...r.hdl, ...(kept ? [kept] : [])];
    return { text: lines.join('\n'), data: { project: name, file: rel, from, to, uses: r.uses, changed: r.changed, warnings: r.warnings } };
  },
};

export const SIGNAL_TOOLS = [RENAME_SIGNAL];
