// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// The moves between the two scopes of modules (#7430, the two scopes' phase E): Move to Library, a device's (or the bench's)
// module moved into the project's Library, lib/ (its test benches into lib/sim/), its device listing it; Make Local Copy,
// one device's use of a Library module turned into a module of its own, a copy in its folder named <module>_<device> (module
// names are the project's, one each), its instances there renamed with it, its listing dropped (Simulink's Break Link).
// A drawing's link to its HDL file follows, as Rename's (core/rename-module.js), its symbol too. The MCP's move_to_library and
// make_local_copy and the Design pane's commands run these, on the store `P` (server/projects.js's, or the page's,
// web/js/page-store.js): one command, one Undo in the interface. Isomorphic module (browser + Node).
import { projectModules, renameModule } from './rename-module.js';
import { duplicateSource } from './duplicate-source.js';
import { renameModuleInSource, renameModuleInSchematic } from './rename.js';
import { syncDrawing } from './drawing-sync.js';
import { VIEW_RE } from './view-hdl.js';
import { inLibrary } from './system-layout.js';
import { BENCH_PATH } from './system-doc.js';
import { normalizeCircuit } from './circuit.js';
import { listModule } from './module-drop.js';
import { setNodeProps } from './bench-node.js';
import { codeOf, codeAgain } from './moved-code.js';
import { storeRefusal } from './source-guard.js';

const eq = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const base = (p) => String(p).split('/').pop();
const HDL_RE = /\.(vhd|vhdl|v|sv)$/i;
const extOf = (p) => (VIEW_RE.exec(base(p))?.[0] ?? /\.[^.]*$/.exec(base(p))?.[0] ?? '');
const indent = (p) => (/\.(asm|tt|bool|fsm|regs)\.json$/i.test(p) ? 2 : 1);
const fail = (message) => Object.assign(new Error(message), { rename: true });
// a path's device's folder (its first part, but the root's own: src, sim, constraints, lib, labs), or null
const folderOf = (p) => { const s = String(p ?? '').split('/'); return s.length > 1 && !/^(src|sim|constraints|lib|labs|build)$/i.test(s[0]) ? s[0] : null; };

// the module `module`'s files: its HDL file (none for a drawing alone) and its drawing (the one whose HDL file it is, or a
// drawn module's own file), the project's files
async function moduleFiles(P, name, module) {
  const tree = await P.fileTree(name);
  const m = (await projectModules(P, name)).find((x) => eq(x.name, module));
  const views = tree.filter((f) => VIEW_RE.test(f) && !/^build\//.test(f));
  let drawing = null;
  if (m && VIEW_RE.test(m.file)) drawing = m.file;
  else if (m) { for (const f of views) { try { if (JSON.parse(await P.readFile(name, f))?.generatedFile === m.file) { drawing = f; break; } } catch { /* not read */ } } }
  else drawing = views.find((f) => eq(base(f).replace(VIEW_RE, ''), module)) ?? null;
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

/**
 * Move to Library: the module `module` of a device (or of the bench) moved into lib/, its drawing and HDL file, its symbol
 * and its test benches (tb_<module>, into lib/sim/) with it, the drawing's link followed; its device (the folder it was in)
 * listing it (#7428). Refused: no such module, one of the Library's already, a file of its name in lib/ already. Returns
 * { module, moved: [[from, to]], listed (the device, or null), message }.
 */
export async function moveToLibrary(P, name, module) {
  const { tree, module: mod, hdl, drawing } = await moduleFiles(P, name, module);
  const own = drawing || hdl;
  if (!own) throw fail(`no module '${module}' in the project`);
  if (inLibrary(own)) throw fail(`${mod} is a Library module already (${own})`);
  // (a kind the Library does not take: a circuit, a register map, a program, #7863)
  const why = await storeRefusal(P, name, `lib/${base(own)}`);
  if (why) throw fail(why);
  const dev = folderOf(own);
  const tbs = tree.filter((f) => HDL_RE.test(f) && eq(base(f).replace(/\.[^.]*$/, ''), `tb_${mod}`) && folderOf(f) === dev && !inLibrary(f));
  const plan = [...new Set([drawing, hdl].filter(Boolean))].map((f) => [f, `lib/${base(f)}`]).concat(tbs.map((f) => [f, `lib/sim/${base(f)}`]));
  for (const [, to] of plan) if (tree.some((f) => eq(f, to))) throw fail(`${to} already exists: the Library has a file of that name`);
  // (its HDL file first, Rename's: the drawing's link and the symbol follow it; then the drawing and the test benches)
  if (hdl) await renameModule(P, name, mod, mod, { to: `lib/${base(hdl)}` });
  const code = await codeOf(P, name, drawing);
  for (const [from, to] of plan) if (from !== hdl) await P.renameFile(name, from, to);
  // (a microcontroller's drawing: its code removed, its HDL made in lib/, #7803)
  const made = code ? await codeAgain(P, name, `lib/${base(drawing)}`, code) : [];
  const listed = dev ? await editBench(P, name, tree, (m) => listModule(m, dev, mod, { drawn: !hdl, library: true })) : null;
  const message = `Move to Library: ${mod} (${plan.map(([a, b]) => `${a} → ${b}`).join(', ')})${listed ? `; ${dev} lists it in its Modules` : ''}${made.length ? `; ${made.join('; ')}` : ''}.`;
  return { module: mod, moved: plan, listed: listed ? dev : null, message };
}

/**
 * Make Local Copy: the Library module `module`'s use by the device `node` (its folder's id) made a module of its own, a copy
 * in its folder named <module>_<node> (its drawing and HDL file), its instances in the device's HDL files and schematics
 * renamed with it, its listing in the device's Modules dropped; `node` 'bench' (#7736): the bench's use, a copy
 * <module>_bench in the root's src/, its instances in the bench's own files renamed, the bench's chips of it retargeted to
 * the copy. Refused: no such module, not a Library module, no such device, the copy's name taken. Returns { module (the copy's), files (written), changed (its instances' files), message }.
 */
export async function makeLocalCopy(P, name, module, node) {
  const { tree, module: mod, hdl, drawing } = await moduleFiles(P, name, module);
  const src = drawing || hdl;
  if (!src) throw fail(`no module '${module}' in the project`);
  if (!inLibrary(src)) throw fail(`${mod} is no Library module: its file is ${src}`);
  const id = String(node ?? ''), bench = id === 'bench';
  if (!bench && (!/^[A-Za-z]\w*$/.test(id) || !tree.some((f) => folderOf(f) === id))) throw fail(`no device '${id}' with a folder in the project`);
  const copy = `${mod}_${id}`;
  if ((await projectModules(P, name, { parts: true })).some((x) => eq(x.name, copy))) throw fail(`a module named '${copy}' exists already: rename it first`);
  // (in its folder's src/ when it has one, an FPGA's; else its folder, a microcontroller's; the bench's, the root's src/)
  const dir = bench ? 'src' : tree.some((f) => f.startsWith(`${id}/src/`)) ? `${id}/src` : id;
  const to = `${dir}/${copy}${extOf(src)}`;
  const dup = await duplicateSource(P, name, src, { to, module: copy });
  // (a drawing's HDL copied beside the Library's: moved into the device's folder, the drawing's link with it)
  const libHdl = dup.files.find((f) => inLibrary(f) && HDL_RE.test(f));
  if (libHdl) await renameModule(P, name, copy, copy, { to: `${dir}/${base(libHdl)}` });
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
    await P.writeFile(name, f, JSON.stringify(d, null, indent(f)));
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
  // (its listing dropped: the device uses its own copy now)
  await editBench(P, name, tree, (m) => {
    const p = m.parts.find((x) => String(x.label || x.id) === id);
    if (!p?.modules?.some((x) => eq(x, mod))) return null;
    return setNodeProps(m, p.id, { modules: p.modules.filter((x) => !eq(x, mod)) });
  });
  const message = `Make Local Copy: ${mod} copied into ${id} as ${copy} (${to})${changed.length ? `; its instances there renamed (${changed.join(', ')})` : ''}; ${id} no longer lists ${mod}.`;
  return { module: copy, files: dup.files.map((f) => (f === libHdl ? `${dir}/${base(libHdl)}` : f)), changed, message };
}
