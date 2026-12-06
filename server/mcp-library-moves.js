// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's moves between the two scopes of modules (#7430, core/library-moves.js, as the Design pane's Move to Library and
// Make Local Copy): move_to_library, a device's or the bench's module into the project's Library (lib/); make_local_copy, a
// device's use of a Library module turned into a copy of its own.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';

const MODULE = STR('The module\'s name.');

export const LIBRARY_MOVE_TOOLS = [
  {
    name: 'move_to_library', title: 'Move a module to the Library',
    description: 'Move to Library, as the Design pane\'s: a device\'s or the bench\'s module moved into the project\'s Library, lib/ (its drawing, HDL file, symbol; its tb_<module> test benches into lib/sim/), the drawing\'s link followed, its device listing it in its Modules. Refused: a Library module already, a file of its name in lib/.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE }, required: ['project', 'module'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module }) {
      await readProject(name);
      const { moveToLibrary } = await import('../core/library-moves.js');
      let r;
      try { r = await moveToLibrary(P, name, String(module ?? '')); } catch (e) { throw toolError(e.message); }
      return { text: r.message, data: { project: name, module: r.module, moved: r.moved.map(([from, to]) => ({ from, to })), listed: r.listed } };
    },
  },
  {
    name: 'make_local_copy', title: 'Make a local copy of a Library module',
    description: 'Make Local Copy, as the Design pane\'s: one device\'s use of a Library module made a module of its own, a copy in its folder named <module>_<device>, its instances in the device\'s HDL files and schematics renamed with it, its listing in the device\'s Modules dropped.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE, node: STR('The device: its folder\'s name (a System\'s node).') }, required: ['project', 'module', 'node'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, node }) {
      await readProject(name);
      const { makeLocalCopy } = await import('../core/library-moves.js');
      let r;
      try { r = await makeLocalCopy(P, name, String(module ?? ''), node); } catch (e) { throw toolError(e.message); }
      return { text: r.message, data: { project: name, module: r.module, files: r.files, changed: r.changed } };
    },
  },
];
