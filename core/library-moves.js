// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The moves between the two scopes of modules (#7430, the two scopes' phase E): Move to Library, a device's (or the bench's)
// module moved into the project's Library, lib/ (its test benches into lib/sim/), its device listing it; Make Local Copy,
// one device's use of a Library module turned into a module of its own, a copy in its folder named <module>_<device> (module
// names are the project's, one each), its instances there renamed with it, its listing dropped (Simulink's Break Link).
// A drawing's link to its HDL file follows, as Rename's (core/rename-module.js), its symbol too. The MCP's move_to_library and
// make_local_copy and the Design pane's commands run these, on the store `P` (server/projects.js's, or the page's,
// web/js/page-store.js): one command, one Undo in the interface; one that fails halfway is taken back (core/take-back.js, #9367). Each,
// in a store with `commitChange`, is one noted change (core/whole-change.js, #11608, #11619): one a stop leaves halfway is settled at the project's next
// opening. Isomorphic module (browser + Node).
import { projectModules, renameModule } from './rename-module.js';
import { duplicateSource } from './duplicate-source.js';
import { renameModuleInSource, renameModuleInSchematic } from './rename.js';
import { syncDrawing, adoptDrawing } from './drawing-sync.js';
import { VIEW_RE } from './view-hdl.js';
import { inLibrary, nodeLangs } from './bench-layout.js';
import { BENCH_PATH } from './bench-doc.js';
import { normalizeCircuit } from './circuit.js';
import { listModule } from './module-drop.js';
import { setNodeProps } from './bench-node.js';
import { codeOf, codeAgain } from './moved-code.js';
import { storeRefusal } from './source-guard.js';
import { compile } from './compile.js';
import { instanceTree } from './module-uses.js';
import { placeOfFile, placeText, devicesOf } from './module-places.js';
import { allOrNothing } from './take-back.js';
import { asOneChange } from './whole-change.js';
import { moduleOf, projectNames, takenMessage } from './module-names.js';
import { drawingText } from './drawing-kinds.js';

const eq = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const base = (p) => String(p).split('/').pop();
const HDL_RE = /\.(vhd|vhdl|v|sv)$/i;
const extOf = (p) => (VIEW_RE.exec(base(p))?.[0] ?? /\.[^.]*$/.exec(base(p))?.[0] ?? '');
const fail = (message, more = {}) => Object.assign(new Error(message), { rename: true, ...more });
// a path's device's folder (its first part, but the root's own: src, sim, constraints, lib, labs), or null
const folderOf = (p) => { const s = String(p ?? '').split('/'); return s.length > 1 && !/^(src|sim|constraints|lib|labs|build)$/i.test(s[0]) ? s[0] : null; };

// the module `module`'s files: its HDL file (none for a drawing alone) and its drawing (the one whose HDL file it is, or a
// drawn module's own file), the project's files
async function moduleFiles(P, name, module, at = null) {   // (`at`: its place, several with one of that name, #9242)
  const tree = await P.fileTree(name);
  const m = moduleOf(await projectModules(P, name, { all: true }), module, at);
  const views = tree.filter((f) => VIEW_RE.test(f) && !/^build\//.test(f));
  let drawing = null;
  if (m && VIEW_RE.test(m.file)) drawing = m.file;
  else if (m) { for (const f of views) { try { if (JSON.parse(await P.readFile(name, f))?.generatedFile === m.file) { drawing = f; break; } } catch { /* not read */ } } }
  else drawing = views.find((f) => eq(base(f).replace(VIEW_RE, ''), module) && (at == null || eq(placeOfFile(f), at))) ?? null;
  return { tree, module: m?.name ?? (drawing ? base(drawing).replace(VIEW_RE, '') : module), hdl: m && !VIEW_RE.test(m.file) ? m.file : null, drawing };
}

// the bench changed by `fn(model)` → { model, line } | { error } | null, written when it gives a model: its line, or null
async function editBench(P, name, tree, fn) {
  if (!tree.includes(BENCH_PATH)) return null;
  let m;
  try { m = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))); } catch { return null; }
  const r = fn(m);
  if (r?.model) await P.writeFile(name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  return r && !r.error ? r.line ?? null : null;
}

// the modules of `mod`'s place it instantiates, through every level (#8229): their names, by the Design pane's order, the
// Library's and the other places' left out (they do not move)
async function placeSubmodules(P, name, mod, own) {
  const place = placeOfFile(own);
  let lib;
  try { lib = compile((await P.readSources(name)).filter((x) => !x.missing && (x.lang === 'vhdl' || x.lang === 'verilog')).sort((a, b) => (placeOfFile(a.path) === place) - (placeOfFile(b.path) === place))); } catch { return []; }   // (its place's last: a library keeps the last of a name, #9242)
  const out = [];
  const walk = (rows) => { for (const r of rows) { const m = lib.modules.get(String(r.module).toLowerCase()); if (m && m.kind !== 'package' && !eq(m.name, mod) && placeOfFile(m.file) === place && !inLibrary(m.file) && !out.some((x) => eq(x, m.name))) out.push(m.name); walk(r.children); } };
  walk(instanceTree(lib, mod));
  return out;
}

// one module moved into lib/ (Move to Library's, its device listing it): { module, plan, listed (its device, or null), made }
async function moveOne(P, name, module, at) {
  const { tree, module: mod, hdl, drawing } = await moduleFiles(P, name, module, at);
  const own = drawing || hdl;
  if (!own) throw fail(`no module '${module}' in the project`);
  if (inLibrary(own)) throw fail(`${mod} is a Library module already (${own})`);
  // (another place's of that name: a Library module's is every device's, #9242)
  const other = (await projectNames(P, name)).taken(mod, `lib/${base(own)}`, [own, hdl]);
  if (other) throw fail(takenMessage(mod, other, `lib/${base(own)}`));
  // (a kind the Library does not take: a circuit, a register map, a program, #7863)
  const why = await storeRefusal(P, name, `lib/${base(own)}`);
  if (why) throw fail(why);
  const dev = folderOf(own);
  const tbs = tree.filter((f) => HDL_RE.test(f) && eq(base(f).replace(/\.[^.]*$/, ''), `tb_${mod}`) && folderOf(f) === dev && !inLibrary(f));
  const plan = [...new Set([drawing, hdl].filter(Boolean))].map((f) => [f, `lib/${base(f)}`]).concat(tbs.map((f) => [f, `lib/sim/${base(f)}`]));
  for (const [, to] of plan) if (tree.some((f) => eq(f, to))) throw fail(`${to} already exists: the Library has a file of that name`);
  // (its HDL file first, Rename's: the drawing's link and the symbol follow it; then the drawing and the test benches)
  if (hdl) await renameModule(P, name, mod, mod, { file: hdl, to: `lib/${base(hdl)}` });
  const code = await codeOf(P, name, drawing);
  for (const [from, to] of plan) if (from !== hdl) await P.renameFile(name, from, to);
  // (a microcontroller's drawing: its code removed, its HDL made in lib/, #7803; a drawing of the bench, which has no HDL
  // file (#8219): its HDL made in lib/, said)
  const made = code ? await codeAgain(P, name, `lib/${base(drawing)}`, code)
    : drawing && !hdl ? ((await adoptDrawing(P, name, `lib/${base(drawing)}`))?.messages ?? []).filter((x) => !/^WARNING/.test(x)) : [];
  const listed = dev ? await editBench(P, name, tree, (m) => listModule(m, dev, mod, { drawn: !hdl, library: true })) : null;
  return { module: mod, plan, listed: listed ? dev : null, made };
}

/**
 * Move to Library: the module `module` of a device (or of the bench) moved into lib/, its drawing and HDL file, its symbol
 * and its test benches (tb_<module>, into lib/sim/) with it, the drawing's link followed; its device (the folder it was in)
 * listing it (#7428). A module that instantiates other modules of its place (#8229): `submodules` true moves them too
 * (each listed by its device), false the module alone; none asked (refused, an Error whose `submodules` names them,
 * nothing changed; Move to ▸'s and a copy's moves, `submodules` undefined, the module alone). Refused: no such module,
 * one of the Library's already, a file of its name in lib/ already. Returns { module, moved: [[from, to]], listed (the
 * device, or null), submodules (those moved), message }.
 */
export const moveToLibrary = (P, name, module, opts) => asMove(P, name, { module, at: opts?.at, to: 'lib' }, (p) => toLibrary(p, name, module, opts));
/** `fn(store)`, which moves or copies the module `module` (of the place `at`) to the place `to`, all of it or nothing: one noted
 *  change where the store makes one (#11608, #11619); a Library module only given to a place by reference, one file's write, not noted. */
export function asMove(P, name, { module, at = null, to }, fn) {
  if (!P.commitChange) return allOrNothing(P, name, fn);
  let from = module;
  return asOneChange(P, name, (r) => (r.moved?.length || r.files ? { op: 'move', from, to } : null), async (p) => { from = (await moduleFiles(p, name, module, at)).module; return fn(p); });
}
async function toLibrary(P, name, module, { submodules, at = null } = {}) {
  const { module: mod, hdl, drawing } = await moduleFiles(P, name, module, at);
  const own = drawing || hdl;
  const subs = own && !inLibrary(own) && submodules !== false && submodules !== undefined ? await placeSubmodules(P, name, mod, own) : [];
  if (subs.length && submodules !== true) throw fail(submodulesQuestion(mod, subs, own), { submodules: subs });
  const done = [];
  for (const m of [mod, ...subs]) done.push(await moveOne(P, name, m, own && placeOfFile(own)));
  const moved = done.flatMap((d) => d.plan), listed = done[0].listed, made = done.flatMap((d) => d.made);
  const what = done.map((d) => `${d.module} (${d.plan.map(([a, b]) => `${a} → ${b}`).join(', ')})`).join('; ');
  const message = `Move to Library: ${what}${listed ? `; ${listed} lists ${done.length > 1 ? 'them' : 'it'} in its Modules` : ''}${made.length ? `; ${made.join('; ')}` : ''}.`;
  return { module: done[0].module, moved, listed, submodules: subs, message };
}

/** Move to Library's question of a module with sub-modules of its place (#8229; the MCP's refusal its words). */
export const submodulesQuestion = (mod, subs, own) => `${mod} instantiates ${subs.join(', ')} of ${placeText(placeOfFile(own))}: move ${subs.length > 1 ? 'them' : 'it'} to the Library too, or ${mod} alone?`;

/**
 * Make Local Copy: the Library module `module`'s use by the device `node` (its folder's id) made a module of its own, a copy
 * in its folder named <module>_<node> (its drawing and HDL file), its instances in the device's HDL files and schematics
 * renamed with it, its listing in the device's Modules dropped, the device's top its copy when it was the module (#8230);
 * `node` 'bench' (#7736): the bench's use, a copy
 * <module>_bench in the root's src/, its instances in the bench's own files renamed, the bench's chips of it retargeted to
 * the copy. Refused: no such module, not a Library module, no such device, the copy's name taken. Returns { module (the copy's), files (written), changed (its instances' files), message }.
 */
export const makeLocalCopy = (P, name, module, node) => asMove(P, name, { module, to: String(node ?? '') }, (p) => localCopy(p, name, module, node));
async function localCopy(P, name, module, node) {
  const { tree, module: mod, hdl, drawing } = await moduleFiles(P, name, module, (await projectModules(P, name, { all: true })).some((x) => eq(x.name, module) && inLibrary(x.file)) ? 'lib' : null);
  const src = drawing || hdl;
  if (!src) throw fail(`no module '${module}' in the project`);
  if (!inLibrary(src)) throw fail(`${mod} is no Library module: its file is ${src}`);
  const id = String(node ?? ''), bench = id === 'bench';
  // (a device of the bench with no folder yet, its modules all the Library's, #8230: its folder made by its copy)
  let model = null;
  try { model = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))); } catch { /* no bench */ }
  const dev = bench ? null : devicesOf(await P.readProject(name), model).find((d) => d.id === id);
  const folder = tree.some((f) => folderOf(f) === id);
  if (!bench && (!/^[A-Za-z]\w*$/.test(id) || (!folder && !dev))) throw fail(`no device '${id}' in the project`);
  const copy = `${mod}_${id}`;
  const taken = (await projectNames(P, name)).taken(copy, `${bench ? 'src' : id}/${copy}`);
  if (taken) throw fail(`a module named '${copy}' exists already in ${placeText(placeOfFile(taken.file))}: rename it first`);
  // (in its folder's src/ when it has one, an FPGA's; else its folder, a microcontroller's; the bench's, the root's src/)
  // (an FPGA's with none of its sources at its folder's top, its constraints alone or no folder yet: its src/, #8230)
  const atTop = tree.some((f) => { const p = f.split('/'); return p.length === 2 && p[0] === id && (HDL_RE.test(f) || VIEW_RE.test(f)); });
  const dir = bench ? 'src' : tree.some((f) => f.startsWith(`${id}/src/`)) || (nodeLangs(dev?.kind).includes('vhdl') && !atTop) ? `${id}/src` : id;
  const to = `${dir}/${copy}${extOf(src)}`;
  const dup = await duplicateSource(P, name, src, { to, module: copy });
  // (a drawing's HDL copied beside the Library's: moved into the device's folder, the drawing's link with it)
  const libHdl = dup.files.find((f) => inLibrary(f) && HDL_RE.test(f));
  if (libHdl) await renameModule(P, name, copy, copy, { file: libHdl, to: `${dir}/${base(libHdl)}` });
  // its instances in the device's files renamed: its HDL files', its schematics'
  const changed = [];
  const mine = (await P.fileTree(name)).filter((f) => (bench ? /^(src|sim)\//i.test(f) : folderOf(f) === id));
  for (const s of (await P.readSources(name)).filter((x) => !x.missing && (x.lang === 'vhdl' || x.lang === 'verilog') && mine.includes(x.path) && !eq(base(x.path).replace(/\.[^.]*$/, ''), copy))) {
    const t = renameModuleInSource(s.text, s.lang, mod, copy);
    if (t !== s.text) { await P.writeFile(name, s.path, t); changed.push(s.path); }
  }
  for (const f of mine.filter((x) => /\.sch\.json$/i.test(x))) {
    let d;
    try { d = JSON.parse(await P.readFile(name, f)); } catch { continue; }
    if (!renameModuleInSchematic(d, mod, copy, { linked: false })) continue;
    await P.writeFile(name, f, drawingText(f, d));
    changed.push(f);
    if (d.generatedFile) await syncDrawing(P, name, f, null, { own: true });
  }
  // (the bench's chips of it retargeted to the copy, #7736)
  if (bench) {
    let chips = 0;
    await editBench(P, name, tree, (m) => {
      const parts = m.parts.map((p) => (eq(p.type, `module:${mod}`) ? (chips++, { ...p, type: `module:${copy}` }) : p));
      return chips ? { model: { ...m, parts } } : null;
    });
    const message = `Make Local Copy: ${mod} copied into the bench as ${copy} (${to})${chips ? `; its ${chips} chip(s) on the bench now of ${copy}` : ''}${changed.length ? `; its instances there renamed (${changed.join(', ')})` : ''}.`;
    return { module: copy, files: dup.files.map((f) => (f === libHdl ? `${dir}/${base(libHdl)}` : f)), changed, chips, message };
  }
  // (its listing dropped: the device uses its own copy now; its top, the Library module, its copy then, #8230)
  let top = false, unlisted = false;
  await editBench(P, name, tree, (m) => {
    const p = m.parts.find((x) => String(x.label || x.id) === id);
    const fields = { ...(p?.modules?.some((x) => eq(x, mod)) ? { modules: p.modules.filter((x) => !eq(x, mod)) } : {}), ...(p?.module && eq(p.module, mod) ? { module: copy } : {}) };
    [top, unlisted] = ['module' in fields, 'modules' in fields];
    return Object.keys(fields).length ? setNodeProps(m, p.id, fields) : null;
  });
  const message = `Make Local Copy: ${mod} copied into ${id} as ${copy} (${to})${changed.length ? `; its instances there renamed (${changed.join(', ')})` : ''}${top ? `; ${id}'s top module is now ${copy}` : ''}${unlisted ? `; ${id} no longer lists ${mod}` : ''}.`;
  return { module: copy, files: dup.files.map((f) => (f === libHdl ? `${dir}/${base(libHdl)}` : f)), changed, top, message };
}

/**
 * Make Local Copies (#8231, a used Library module's Remove): the Library module of `file` given a copy of its own at each
 * place that uses it, Make Local Copy's (each device listing it or whose top it is; the bench, for its chips), so that it
 * leaves the project with no use on the bench. `single` as core/module-remove.js benchUses's. Returns { places, lines }
 * (each copy's message).
 */
export const localCopies = (P, name, file, opts) => allOrNothing(P, name, (p) => copies(p, name, file, opts));
async function copies(P, name, file, { single = null } = {}) {
  const { libraryModuleOf, benchUses } = await import('./module-remove.js');
  const mod = libraryModuleOf(file);
  let m = null;
  try { m = normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))); } catch { /* no bench */ }
  const places = [...new Set(benchUses(m, mod, { single }).map((u) => (u.kind === 'chip' ? 'bench' : u.place)))];
  const lines = [];
  for (const place of places) lines.push((await makeLocalCopy(P, name, mod, place)).message);
  return { places, lines };
}

/** A used Library module's Remove's question (#8231; the MCP's refusal its words): `warning` its uses' (usesWarning's). */
export const inUseQuestion = (module, warning) => `${warning} Remove ${module} (its instances then shown as missing), or make a local copy of it in each place that uses it?`;
