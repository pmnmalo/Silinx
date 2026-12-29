// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The MCP's moves between the two scopes of modules (#7430, core/library-moves.js, as the Design pane's Move to Library and
// Make Local Copy): move_to_library, a device's or the bench's module into the project's Library (lib/); make_local_copy, a
// device's use of a Library module turned into a copy of its own; move_module (#7603, core/module-moves.js, the Design pane's
// Move to ▸), a module moved between the devices, the bench and the Library, both ways; copy_module (#8047, core/module-moves.js
// copyModule, a module's row dragged with Option / Ctrl), a module given to another place, duplicated or made a Library module.
import * as P from './projects.js';
import { toolError, readProject, STR, PROJECT } from './mcp-util.js';

/** The store of a command made as one noted change (core/whole-change.js): a module's move or copy (#11608, #11619), implement_in (#11672). */
export const noted = async () => ({ ...P, commitChange: (await import('./change-note.js')).commitChange });

const MODULE = STR('The module\'s name.');
const NODE = STR('Whose, when several places have the name: a device\'s name, bench or lib.');
const SUBMODULES = { type: 'boolean', description: 'Into the Library, its sub-modules: true, they go too (the target device listing them); false, the module alone.' };
// a refusal's text: a module with sub-modules asked, as move_to_library's
const refusal = (e) => toolError(e.submodules ? `${e.message} (submodules true or false)` : e.message);

export const LIBRARY_MOVE_TOOLS = [
  {
    name: 'move_to_library', title: 'Move a module to the Library',
    description: 'Move to Library: a device\'s or the bench\'s module moved into the project\'s Library, lib/ (its drawing, HDL file, symbol; its tb_<module> test benches into lib/sim/), the drawing\'s link followed, its device listing it in its Modules. A module that instantiates other modules of its place (its device\'s, the bench\'s), through every level: submodules true moves them too (its device listing each), false the module alone; without submodules it is refused, its sub-modules named. Refused: a Library module already, a file of its name in lib/.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE, node: NODE, submodules: { type: 'boolean', description: 'Its sub-modules: true, they go too; false, the module alone.' } }, required: ['project', 'module'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, submodules, node }) {
      await readProject(name);
      const { moveToLibrary } = await import('../core/library-moves.js');
      let r;
      try { r = await moveToLibrary(await noted(), name, String(module ?? ''), { at: node ?? null, submodules: submodules ?? null }); } catch (e) { throw refusal(e); }
      return { text: r.message, data: { project: name, module: r.module, moved: r.moved.map(([from, to]) => ({ from, to })), listed: r.listed, submodules: r.submodules } };
    },
  },
  {
    name: 'make_local_copy', title: 'Make a local copy of a Library module',
    description: 'Make Local Copy: one device\'s use of a Library module made a module of its own, a copy in its folder named <module>_<device>, its instances in the device\'s HDL files and schematics renamed with it, its listing in the device\'s Modules dropped, the device\'s top the copy when it was the module; node bench: a copy <module>_bench in the root\'s src/, the bench\'s chips of it retargeted.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE, node: STR('The device: its folder\'s name (its label on the bench); bench, the bench\'s use (its chips of it, #7736).') }, required: ['project', 'module', 'node'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, node }) {
      await readProject(name);
      const { makeLocalCopy } = await import('../core/library-moves.js');
      let r;
      try { r = await makeLocalCopy(await noted(), name, String(module ?? ''), node); } catch (e) { throw toolError(e.message); }
      return { text: r.message, data: { project: name, module: r.module, files: r.files, changed: r.changed, ...(r.top ? { top: r.module } : {}), ...(r.chips !== undefined ? { chips: r.chips } : {}) } };
    },
  },
  {
    name: 'move_module', title: 'Move a module to another place',
    description: 'Move to ▸: a module moved to a device (its name), the bench (bench: the root\'s src/) or the Library (lib), both ways: its HDL file, drawing, symbol and tb_<module> test benches into the place\'s folder, the drawing\'s link followed; a Library module moved into a device no longer listed in its modules. A module its place still uses (instantiated there, its top, listed by another device) is refused, its users named, unless keep says: copy (the target gets a copy <module>_<target>) or library (into the Library, the target device listing it). Into the Library, its sub-modules: submodules, as move_to_library\'s. A microcontroller takes a drawing alone.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE, node: NODE, to: STR('The place: a device\'s name, bench or lib.'), keep: { type: 'string', enum: ['copy', 'library'], description: 'When its place still uses it: copy, or library.' }, submodules: SUBMODULES }, required: ['project', 'module', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, to, keep, submodules, node }) {
      await readProject(name);
      const { moveModule } = await import('../core/module-moves.js');
      let r;
      try { r = await moveModule(await noted(), name, String(module ?? ''), String(to ?? ''), { at: node ?? null, keep: keep ?? null, submodules: submodules ?? null }); } catch (e) { throw refusal(e); }
      return { text: r.message, data: { project: name, module: r.module, to: r.to, moved: (r.moved ?? []).map(([from, t]) => ({ from, to: t })), ...(r.submodules ? { submodules: r.submodules } : {}) } };
    },
  },
  {
    name: 'copy_module', title: 'Give a module to another place',
    description: 'A module\'s row dragged with Option / Ctrl in the Design pane: the module given to another place, a device (its name: its folder) or the bench (bench), as asked: duplicate (a copy of its own there, named <module>_<place>, as move_module\'s keep copy; a Library module\'s, make_local_copy) or library (the module moved into the Library, lib/, its device listing it, as move_to_library, and the place given it by reference: a device listing it in its Modules, the bench a virtual chip of it; its sub-modules: submodules, as move_to_library\'s). A Library module already: as is moot, the place given it by reference.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: MODULE, node: NODE, to: STR('The place: a device\'s name, or bench.'), as: { type: 'string', enum: ['duplicate', 'library'], description: 'duplicate, or library (not needed for a Library module).' }, submodules: SUBMODULES }, required: ['project', 'module', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module, to, as, submodules, node }) {
      await readProject(name);
      const { copyModule } = await import('../core/module-moves.js');
      let r;
      try { r = await copyModule(await noted(), name, String(module ?? ''), String(to ?? ''), { at: node ?? null, as: as ?? null, submodules: submodules ?? null }); } catch (e) { throw refusal(e); }
      return { text: r.message, data: { project: name, module: r.module, to: r.to, moved: (r.moved ?? []).map(([from, t]) => ({ from, to: t })), ...(r.submodules ? { submodules: r.submodules } : {}) } };
    },
  },
];
