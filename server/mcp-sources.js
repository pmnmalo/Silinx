// The MCP server's tools of a project's sources (server/mcp.js, #2674), as the Design pane's menus do them:
// Unset as Top Module (web/js/design.js unsetTop), Remove from Project (the files kept in the project folder, or deleted:
// design-remove.js, #5720) and Add to Project (app.js addNow), Rename of a file or a folder (the drawings' links to it
// updated: web/js/rename.js renameSource) and of a module (its references with it: server/rename-module.js), Delete File / Delete Folder and the deletion of a project (moved to
// the workspace's .trash). A top module the project no longer has becomes the one root left of its view, else
// none (web/js/app.js fixMissingTops).
import * as P from './projects.js';
import { toolError, projectPath, readProject, viewSourcesOf, STR, PROJECT } from './mcp-util.js';
import { askedNode } from './mcp-node.js';
import { systemOnBench } from '../core/project-devices.js';
import { renamedPath } from '../core/import-source.js';
import { renamePath } from '../core/file-rename.js';
import { noted } from './mcp-library-moves.js';
import { inBench, inLibrary } from '../core/bench-layout.js';
import { NODE_UNSET_REFUSAL } from '../core/bench-top.js';
import { deletingFiles } from '../core/file-delete.js';
import { addToProject, addsToProject, addedMessage, declares, drawnHdlOf, missingTops, removeFromProject, removedMessage } from '../core/project-entries.js';
import { VIEW_RE } from '../core/drawing-kinds.js';

// a used Library module's Remove, asked (#8231)
const IN_USE = { type: 'string', enum: ['remove', 'copy'], description: 'A Library module with uses: remove (its uses on the bench removed with it, its instances then shown missing) or copy (Make Local Copy at each place that uses it, then removed); refused without when it has uses (#8231).' };

// the tops of a project no longer declared by its sources: the view's one root, else none; the messages of the
// interface's console (core/project-entries.js missingTops, the interface's, #4733: a C source's or a drawing's module
// not made for now is still the top, #2995; a device taken off its bench, #6264)
async function fixMissingTops(name) {
  const { compileForList } = await import('../core/uvm-outline.js');
  const { topCandidates } = await import('../core/elaborate.js');
  const pj = await P.readProject(name);
  const views = {}, sources = await P.readSources(name);   // (read once for the two views, #10596)
  for (const sim of [false, true]) {
    const failed = [];
    const srcs = await viewSourcesOf(name, pj, sim, failed, { list: true, sources });
    let roots = [];
    try { roots = topCandidates(compileForList(srcs)); } catch { /* none */ }
    views[sim] = { srcs, failed, roots };
  }
  const same = (a, b) => String(a || '').toLowerCase() === String(b).toLowerCase();
  const has = (mod, sim) => views[sim].srcs.some(s => declares(s.text, mod)) || views[sim].failed.some(v => same(v.module, mod));
  const { set, messages } = missingTops(pj, { has, roots: sim => views[sim].roots }, { another: 'set_top', set: 'set_top' });
  if (Object.keys(set).length) await P.updateProject(name, p => ({ ...p, ...set }));
  return messages.map(m => `${m.level === 'warn' ? 'WARNING' : 'INFO'}: ${m.text}`);
}

// Duplicate (rename_file's copy, #5862): core/duplicate-source.js, the interface's Duplicate's
async function duplicate(name, from, to) {
  const a = await sourcePath(name, from, 'duplicated');
  const b = to === undefined ? null : await sourcePath(name, to, null, { last: false });
  const { duplicateSource } = await import('../core/duplicate-source.js');
  let r;
  try { r = await duplicateSource(P, name, a, { to: b }); } catch (e) { throw toolError(e.message); }
  return { text: [r.message, ...r.hdl].join('\n'), data: { project: name, from: r.from, to: r.to, copy: true, files: r.files, modules: r.modules.map(([o, n]) => ({ from: o, to: n })) } };
}

// a path of the project as the project lists it, inside it, not hidden; not silinx.json nor build/ (verb: what the
// tool does with it)
async function sourcePath(name, rel, verb, opts) {
  if (typeof rel !== 'string' || !rel) throw toolError('path: a file\'s path in the project (project_info)');
  const full = await projectPath(name, rel, verb, opts);
  const key = P.relKey(P.projectDir(name), full);
  if (!key) throw toolError('path: a file\'s path in the project, not the project\'s folder');
  if (await P.isProjectFileAt(P.projectDir(name), full)) throw toolError(`${P.PROJECT_FILE} is the project's description`);
  return key;
}

const tops = async name => { const pj = await P.readProject(name); return { top: pj.top || null, simTop: pj.simTop || null }; };

export const SOURCE_TOOLS = [
  {
    name: 'unset_top', title: 'Unset as Top Module',
    description: 'Unset a project\'s top module (or, with simulation, its test bench), as Unset as Top Module does: the project has none then, until set_top. With several devices on the bench: an FPGA board\'s top module (top, its path when two boards have one of that name; node, the board, when several boards have a Library module as their top), that board none then.',
    inputSchema: { type: 'object', properties: { project: PROJECT, simulation: { type: 'boolean', description: 'Unset the test bench (the simulation top) instead.' }, top: STR('With several devices on the bench: the FPGA board\'s top module to unset.'), path: STR('Its file (the board whose folder holds it).'), node: STR('With several devices on the bench: the FPGA board whose top it is no longer (its label on the bench), a Library module\'s too.') }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ project: name, simulation = false, top, path: rel, node: asked }) {
      const pj = await readProject(name);
      const node = await askedNode(name, pj, asked);
      // (a multi-device project: its top its System, an FPGA board's top module unset, #5583, #7533)
      if (!simulation && systemOnBench(pj)) {
        if (!top) throw toolError(`top: the FPGA board's top module to unset (${NODE_UNSET_REFUSAL})`);
        return (await import('./mcp-bench-top.js')).unsetNodeTop(name, top, rel ?? null, node ?? null);
      }
      if (node != null) throw toolError(`node: a board of a bench of several devices; the project '${name}' has one top`);
      // (top, when given: the project's own, its one top)
      if (top != null && String(top).toLowerCase() !== String(pj[simulation ? 'simTop' : 'top'] || '').toLowerCase()) throw toolError(`'${top}' is not the ${simulation ? 'test bench' : 'top module'} of the project '${name}'${pj[simulation ? 'simTop' : 'top'] ? ` (${pj[simulation ? 'simTop' : 'top']})` : ''}`);
      const key = simulation ? 'simTop' : 'top';
      const old = pj[key];
      if (!old) return { text: `The project '${name}' has no ${simulation ? 'test bench' : 'top module'}: nothing to unset.`, data: { project: name, unset: null, ...await tops(name) } };
      await P.updateProject(name, p => ({ ...p, [key]: '' }));
      return { text: `Top-level ${simulation ? 'simulation ' : ''}module '${old}' unset: the project has no ${simulation ? 'test bench' : 'top module'} (set_top makes one).`, data: { project: name, unset: old, ...await tops(name) } };
    },
  },
  {
    name: 'remove_from_project', title: 'Remove from Project',
    description: 'Remove sources from the project, as Remove does in the Design pane (one, or several): the files stay in the project folder (add_to_project brings them back), or, with files "delete", they go to the workspace\'s .trash; a drawing\'s HDL file goes with it. A top module no longer in the project becomes the one root of its view, else none. A Library module (lib/): with place, its use there alone is removed (the device no longer lists it, the chip is deleted, the device has no top), the module kept; without, it leaves the project with every use of it on the bench, each use named first (a bench module\'s chips too); in use: in_use. A missing module (module): its references removed, nothing deleted.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The file\'s path in the project (project_info).'), paths: { type: 'array', items: { type: 'string' }, description: 'Several files\' paths in the project (instead of path).' }, with_hdl: { type: 'boolean', description: 'A drawing: its HDL file removed too (default true).' }, delete: { type: 'boolean', description: 'The files deleted too, into the workspace\'s .trash (default false: kept in the project folder); files "delete" says the same.' }, files: { type: 'string', enum: ['keep', 'delete'], description: 'The files kept in the project folder (keep, the default) or deleted too (delete, into the workspace\'s .trash).' }, place: STR('A Library module\'s use to remove, its file the path: a device\'s id or a bench chip\'s label; the module stays in the project (#7625).'), module: STR('A missing module (its source gone, shown missing in the Design pane) instead of a path: its references removed, its chips on the bench, its devices\' tops and listings (with place, at that place only); no file to delete (#7940).'), in_use: IN_USE }, required: ['project'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, path: rel, paths: rels, with_hdl: withHdl = true, delete: del0, files: how, place, module, in_use: inUse }) {
      await readProject(name);
      if (rel !== undefined && rels !== undefined) throw toolError('path or paths, not both');
      if (del0 !== undefined && how !== undefined) throw toolError('delete or files, not both');
      const del = how !== undefined ? how === 'delete' : !!del0;
      const LR = await import('./mcp-module-remove.js');
      // (a missing module's references, #7940: no file of it to delete)
      if (module !== undefined) {
        if (rel !== undefined || rels !== undefined) throw toolError('module or path, not both');
        if (del) throw toolError('module: a missing module has no file to delete');
        return LR.removeMissingModule(name, module, place);
      }
      // (a Library module's use at one place, #7625: the module stays, its files with it)
      if (place != null) {
        if (rels !== undefined) throw toolError('place: one Library module\'s file (path), not paths');
        const file = await sourcePath(name, rel, 'removed');
        if (!inLibrary(file)) throw toolError(`place: '${file}' is no Library module (lib/): a device's own module leaves the project (remove it without place)`);
        if (del) throw toolError('place: the module stays in the Library, its files with it: nothing deleted');
        return LR.removeLibraryUse(name, file, String(place));
      }
      const asked = rels !== undefined ? rels : [rel];
      if (!Array.isArray(asked) || !asked.length) throw toolError('paths: the files\' paths in the project (project_info)');
      const tree = await P.fileTree(name);
      const pj0 = await P.readProject(name);
      // every file checked before any is removed (#5720)
      const files = [];
      for (const r of asked) {
        const file = await sourcePath(name, r, 'removed');
        if (!tree.includes(file)) throw toolError(`no file '${file}' in the project '${name}'`);
        if (!pj0.files.some(f => f.path === file) && (pj0.excluded || []).includes(file)) throw toolError(`'${file}' is not in the project (add_to_project brings it back)`);
        if (!files.includes(file)) files.push(file);
      }
      // a drawing's own HDL file (its generatedFile, in the project); one asked too goes with its drawing
      const entries = files.map(file => ({ file, hdl: null }));
      if (withHdl) {
        for (const e of entries.filter(x => VIEW_RE.test(x.file))) {
          try { const g = JSON.parse(await P.readFile(name, e.file)).generatedFile; if (g && tree.includes(g) && pj0.files.some(f => f.path === g)) e.hdl = g; } catch { /* not a drawing's JSON */ }
        }
      }
      const owned = new Set(entries.map(e => e.hdl).filter(Boolean));
      const list = entries.filter(e => !owned.has(e.file));
      const all = list.flatMap(e => [e.file, e.hdl]).filter(Boolean);
      // (a used Library module asked about first, #8231: removed, its instances then missing, or copied at each place using it)
      const used = await LR.inUseChoice(name, list.map(e => e.file), inUse);
      // (a Library module leaving the project, #7625, a bench module, #7942: its uses on the bench removed with it, each named first)
      const uses = [];
      if (!used.length) for (const e of list.filter(x => inLibrary(x.file) || inBench(x.file))) uses.push(await LR.removeLibraryUses(name, e.file));   // (a bench module's chips too, #7942)
      // (their modules' constraints files deleted with them, #8302: each device's <module>.ucf, as the interface's)
      const TC = await import('../core/top-constraints.js');
      const named = del ? await (await import('../core/rename-module.js')).projectModules(P, name, { all: true }) : [];
      const pins = del ? (await import('../core/module-names.js')).ownConstraints(named, all, TC.moduleConstraintsFiles([...named.filter(m => all.includes(m.file)).map(m => m.name), ...all.filter(f => VIEW_RE.test(f)).map(f => f.split('/').pop().replace(VIEW_RE, ''))], tree)) : [];
      const trashed = [];
      // (with local copies: all of it one change, #11672)
      const done = used.length ? await LR.removeWithCopies(name, used, list, { del, pins }) : null, copies = done?.copies ?? [];
      if (done) { uses.push({ warning: done.warning, lines: done.uses }); trashed.push(...done.trashed); } else await P.updateProject(name, pj => removeFromProject(pj, all));
      if (del && !done) {
        const { lines: unset } = await deletingFiles(P, name, async () => {
          for (const f of [...all, ...pins]) {
            try { trashed.push((await P.deleteFile(name, f, { trash: true, mustExist: true })).trashed); } catch (e) { throw toolError(e.message); }
          }
        });
        uses.push({ warning: null, lines: unset });   // (a device's program set as its top deleted, #11753)
      }
      const lines = await fixMissingTops(name);
      const text = [...copies, ...uses.flatMap(u => [u.warning, ...u.lines]).filter(Boolean), ...lines, ...list.map(e => removedMessage({ file: e.file, hdl: e.hdl, deleted: del })), ...(pins.length ? [TC.constraintsDeletedMessage(pins)] : [])];
      return { text: text.join('\n'), data: { project: name, removed: all, deleted: del ? [...all, ...pins] : [], ...(del ? { trashed } : {}), ...await tops(name), messages: lines, uses: uses.flatMap(u => (u.warning ? [u.warning] : [])), ...(copies.length ? { copies } : {}) } };
    },
  },
  {
    name: 'add_to_project', title: 'Add to Project',
    description: 'Add a file of the project folder into the project, as Add to Project does: an HDL file as a source (a test bench in sim/ or named tb_… as a simulation source), a constraints file (UCF, PCF, LPF, CST, CCF, XDC) as the constraints when there are none.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The file\'s path in the project folder.') }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run({ project: name, path: rel }) {
      await readProject(name);
      const file = await sourcePath(name, rel, 'added');
      if (/^build(\/|$)/i.test(file)) throw toolError(`'${file}' is written by Silinx itself`);
      if (!(await P.fileTree(name)).includes(file)) throw toolError(`no file '${file}' in the project folder of '${name}'`);
      const pj0 = await P.readProject(name);
      // (a kind its place does not take, #7863)
      const why = await (await import('../core/source-guard.js')).storeRefusal(P, name, file);
      if (why) throw toolError(why);
      if (!addsToProject(pj0, file)) return { text: `${file} is in the project already.`, data: { project: name, added: false } };
      // (a drawing: its HDL file with it, as Remove from Project took them both, #7530)
      const text = /\.json$/i.test(file) ? await P.readFile(name, file).catch(() => null) : null;
      const hdl = text == null ? null : drawnHdlOf(pj0, file, text, await P.fileTree(name));
      await P.updateProject(name, pj => addToProject(pj, file, { hdl }));
      const entry = (await P.readProject(name)).files.find(f => f.path === file);
      if (hdl) return { text: addedMessage(file, hdl), data: { project: name, added: true, path: file, role: entry?.role || null, hdl } };
      return { text: `${file} added to the project${entry ? ` (${entry.lang}, ${entry.role})` : ''}.`, data: { project: name, added: true, path: file, role: entry?.role || null } };
    },
  },
  {
    name: 'rename_file', title: 'Rename a file or a folder',
    description: 'Rename or move a file or a folder of a project, as Rename does: the project\'s list of files, its constraints file and the drawings\' links to their HDL follow. A module is renamed by rename_module. copy: Duplicate instead, a file\'s copy in the project, its modules renamed (to: by default name_copy).',
    inputSchema: { type: 'object', properties: { project: PROJECT, from: STR('The file\'s or folder\'s path in the project.'), to: STR('Its new path in the project.'), copy: { type: 'boolean', description: 'A copy (Duplicate): a module named after to.' } }, required: ['project', 'from'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, from, to, copy }) {
      const pj = await readProject(name);
      if (copy) return duplicate(name, from, to);
      if (typeof to !== 'string' || !to) throw toolError('to: the new path in the project');
      // (the path as typed checked first, as the other file tools do, #3598, #2956; then one typed outside its device's
      // folder in it, as the interface's Rename, #7409, checked again there, #7556)
      const a = await sourcePath(name, from, 'renamed'), typed = await sourcePath(name, to, null, { last: false });
      const b = await sourcePath(name, renamedPath(pj, a, typed), null, { last: false });
      if (/^build(\/|$)/i.test(a) || /^build(\/|$)/i.test(b)) throw toolError('build/ is written by Silinx itself');
      // (the new name by the import gate's rules: P.renameFile, as the interface's Rename, #2973)
      if (a === b) return { text: `${a}: the same path, nothing renamed.`, data: { project: name, from: a, to: b, links: [] } };
      // (a kind its new place does not take: its end changed, or another device's folder, #7863)
      const G = await import('../core/source-guard.js'), g = await G.guardContext(P, name), why = G.renameRefusal(g.pj, a, b, g);
      if (why) throw toolError(why);
      // (the folder of a device alone on its bench: the device renamed, its folder with it, as edit_circuit's label, #11666)
      const device = G.folderDevice(g.pj, a, b, g);
      if (device) {
        const { CIRCUIT_TOOLS } = await import('./mcp-circuit.js');
        await CIRCUIT_TOOLS.find(t => t.name === 'edit_circuit').run({ project: name, path: 'bench.circ.json', operations: [{ op: 'set', id: device.part, label: device.to }] });
      }
      // what names it follows it: the drawings' links, the bench's devices' files (#11753, #11754; a device's: with its folder, above)
      let done = { links: [], bench: false };
      if (!device) try { done = await renamePath(await noted(), name, a, b); } catch (e) { throw toolError(e.message); }
      const { links } = done;
      if (device) for (const f of (await P.fileTree(name)).filter(f => VIEW_RE.test(f))) {
        try { if (JSON.parse(await P.readFile(name, f)).generatedFile?.startsWith(`${b}/`)) links.push(f); } catch { /* not a drawing */ }
      }
      // (a drawing another program changed meanwhile: its HDL made from it as it is now, as the interface's Rename, #12230)
      const { checkDrawings, drawingsAt } = await import('../core/drawing-sync.js'), only = drawingsAt(await P.fileTree(name), b);
      let made = [];   // (a drawing with errors said too; what fails here is a warning, the rename being done)
      if (only.length) try { made = (await checkDrawings(P, name, { only })).messages; } catch (e) { made = [`WARNING: the drawings' HDL files not checked: ${e.message}`]; }
      const follow = [...(links.length ? [`the link of ${links.join(', ')}`] : []), ...(done.bench ? ['its device on the bench'] : [])];
      return { text: `Rename: ${a} → ${b}${follow.length ? ` (${follow.join(' and ')} updated)` : ''}.${device ? ` The device ${device.from} renamed ${device.to}, its folder with it.` : ''}${made.map(m => `\n${m}`).join('')}`, data: { project: name, from: a, to: b, links } };
    },
  },
  {
    name: 'rename_module', title: 'Rename a module',
    description: 'Rename a module, as Rename does: its declaration and instances in every source, its schematic symbols (layout kept) and symbol file, the drawing it is generated from, the project\'s top and test bench. Its file follows when named after the module (file: another path, or keep); the changed drawings make their HDL again.',
    inputSchema: { type: 'object', properties: { project: PROJECT, module: STR('The module\'s name now.'), to: STR('Its new name (a letter, then letters, digits and _).'), file: STR('Its file\'s new path, or keep (default: the file with the new name when it is named after the module).'), node: STR('Whose module, when several places have one of that name: a device\'s id, bench or lib (the Library).') }, required: ['project', 'module', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, module: oldName, to: newName, file, node }) {
      await readProject(name);
      if (typeof newName !== 'string' || !newName) throw toolError('to: the module\'s new name');
      const R = await import('./rename-module.js'), { commitChange } = await import('./change-note.js');
      // (several places with one of that name, #9242: whose is asked; the interface's row says it)
      let mod;
      try { mod = (await import('../core/module-names.js')).moduleOf(await R.projectModules(P, name, { all: true }), oldName, node ?? null); } catch (e) { throw toolError(e.message); }
      if (!mod) throw toolError(`no module '${oldName}' in the project's HDL files (a drawing with no HDL file: write_file its name)`);
      let to = null;
      if (file === undefined) to = R.followingFile(mod.file, mod.name, newName);
      else if (file !== 'keep') to = await sourcePath(name, file, 'renamed');
      let r;
      try { r = await R.renameModule({ ...P, commitChange }, name, mod.name, newName, { to, file: mod.file }); } catch (e) { throw toolError(e.message); }
      return { text: [r.message, ...r.hdl].join('\n'), data: { project: name, module: r.module, file: r.file, changed: r.changed, moved: r.moved.map(([a, b]) => ({ from: a, to: b })), ...await tops(name) } };
    },
  },
  {
    name: 'delete_file', title: 'Delete a file or a folder',
    description: 'Delete a file or folder of a project, as Delete File / Delete Folder does: moved to the workspace\'s .trash (its place named in the result), from where it can be moved back by hand. A Library module with uses: refused, its uses named, unless in_use says what to do (remove: its uses on the bench removed with it, its instances then shown missing; copy: Make Local Copy at each place using it first), as Remove and Delete File. A top module no longer in the project becomes the one root of its view, else none.',
    inputSchema: { type: 'object', properties: { project: PROJECT, path: STR('The file\'s or folder\'s path in the project.'), in_use: IN_USE }, required: ['project', 'path'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: name, path: rel, in_use: inUse }) {
      await readProject(name);
      const file = await sourcePath(name, rel, 'deleted');
      const tree = await P.fileTree(name);
      const folder = !tree.includes(file);
      if (folder && !tree.some(f => f.startsWith(`${file}/`))) throw toolError(`no file or folder '${file}' in the project '${name}'`);
      const count = folder ? tree.filter(f => f.startsWith(`${file}/`)).length : 1;
      // (a used Library module, #8231: asked, as remove_from_project's; its uses on the bench removed with it)
      const LR = await import('./mcp-module-remove.js');
      const copied = folder ? [] : await LR.inUseChoice(name, [file], inUse);
      // (with local copies: all of it one change, #11672)
      const done = copied.length ? await LR.removeWithCopies(name, copied, [{ file, hdl: null }], { del: true }) : null, copies = done?.copies ?? [];
      const used = done ? { warning: done.warning, lines: done.uses } : !folder && inLibrary(file) ? await LR.removeLibraryUses(name, file) : null;
      let r = done && { trashed: done.trashed[0] };
      let unset = [];   // (a device's program set as its top deleted, alone or in its folder, #11753)
      if (!done) try { ({ result: r, lines: unset } = await deletingFiles(P, name, () => P.deleteFile(name, file, { trash: true, mustExist: true }))); } catch (e) { throw toolError(e.message); }
      const lines = await fixMissingTops(name);
      return { text: [...copies, ...(used ? [used.warning, ...used.lines].filter(Boolean) : []), ...unset, ...lines, `${file} deleted (${folder ? `a folder: ${count} file(s); ` : ''}moved to the workspace's .trash folder: ${r.trashed}).`].join('\n'), data: { project: name, deleted: file, folder, files: count, trashed: r.trashed, ...await tops(name), messages: lines } };
    },
  },
  {
    name: 'delete_project', title: 'Delete a project',
    description: 'Delete projects (Open Project\'s Delete): each folder into the workspace\'s .trash. All checked first: refused while one\'s process runs or it is shared live.',
    inputSchema: { type: 'object', properties: { project: PROJECT, projects: { type: 'array', items: { type: 'string' }, description: 'Several (instead of project).' } }, additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ project: one, projects: many }) {
      if (one !== undefined && many !== undefined) throw toolError('project or projects, not both');
      const { deleteList } = await import('../core/project-delete.js');
      const { checkDelete, deleteProjectChecked } = await import('./project-delete.js');
      const { sharedHere } = await import('./mcp-collab.js');
      let names;
      try { names = deleteList(many !== undefined ? many : one !== undefined ? [one] : []); } catch { throw toolError('project or projects: the projects to delete (list_projects)'); }
      // every project checked before any is deleted (#5785)
      for (const name of names) { await readProject(name); try { checkDelete(name, { shared: sharedHere }); } catch (e) { throw toolError(e.message); } }
      const lines = [];
      for (const name of names) {
        try { lines.push((await deleteProjectChecked(name, { shared: sharedHere })).message); } catch (e) { throw toolError([...lines, `${name}: ${e.message}`].join('\n')); }
      }
      return { text: lines.join('\n'), data: { projects: names, deleted: true, ...(names.length === 1 ? { project: names[0] } : {}) } };
    },
  },
  {
    name: 'rename_project', title: 'Rename a project',
    description: 'Rename a project, as Rename Project… does: to, a letter, then up to 63 letters, digits, - and _, no other project\'s in any case. Its folder moves whole (.git too; a failure leaves it as it was), silinx.json\'s name and <name>.xise follow. Refused while a process of it runs or it is shared live.',
    inputSchema: { type: 'object', properties: { project: PROJECT, to: STR('The project\'s new name.') }, required: ['project', 'to'], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run({ project: name, to }) {
      await readProject(name);
      const { renameProjectChecked } = await import('./project-rename.js');
      const { sharedHere } = await import('./mcp-collab.js');
      let r;
      try { r = await renameProjectChecked(name, to, { shared: sharedHere }); } catch (e) { throw toolError(e.message); }
      return { text: [r.message, r.warning].filter(Boolean).join('\n'), data: { project: to, renamed: name, ...(r.warning && { warning: r.warning }) } };
    },
  },
];
