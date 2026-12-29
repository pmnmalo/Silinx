// Silinx - Copyright 2026 Pedro Maló - AGPL-3.0-only
// Move to ▸ (#7603, the maintainer's): a module moved between the project's places (core/module-places.js), each device
// (its folder), the bench (the root's src/ and sim/) and the Library (lib/), both ways. Its files move into the place's folder (its HDL file, its
// drawing, its symbol, its tb_<module> test benches into the place's sim/), the drawing's link followed (Rename's,
// core/rename-module.js); the Library's own move is Move to Library's (core/library-moves.js). The bench has no HDL
// (#8219): a drawing moved onto it leaves its HDL file behind (core/bench-hdl.js dropBenchHdl), its test benches left out. A module its place still
// uses (instantiated in another of its files, its top, a device listing a Library module) is not moved but said, its users
// named (`inUse`), unless `keep` says what to do instead: 'copy', the place keeping its module and the target getting a
// copy named <module>_<target> (module names are the project's, one each; a Library module's, Make Local Copy); 'library',
// the module into the Library, the target device listing it; a module with sub-modules of its place (#8236): `submodules`
// as Move to Library's (true they go too, the target listing them as well; false the module alone; null refused, an Error
// whose `submodules` names them; undefined, Implement in's, the module alone). Into a microcontroller a drawing alone (its code made in its
// language). A row dragged with Option / Ctrl (#8047, copyModule): the module given to another place, duplicated there or
// made a Library module the two places reference. The Design pane's Move to ▸ and a row dragged (web/js/library-moves-ui.js) and the MCP's move_module run it on
// the store `P`: one command, one Undo in the interface; one that fails halfway is taken back (core/take-back.js, #9367), one that a stop
// leaves halfway settled at the project's next opening (core/library-moves.js asMove, #11619). Isomorphic module (browser + Node).
import { projectModules, renameModule } from './rename-module.js';
import { duplicateSource } from './duplicate-source.js';
import { renameModuleInSource, renameModuleInSchematic } from './rename.js';
import { syncDrawing, adoptDrawing } from './drawing-sync.js';
import { dropBenchHdl } from './bench-hdl.js';
import { codeOf, codeAgain } from './moved-code.js';
import { VIEW_RE } from './view-hdl.js';
import { BENCH_PATH } from './bench-doc.js';
import { normalizeCircuit } from './circuit.js';
import { listModule, placeModule } from './module-drop.js';
import { modulePartType } from './circuit-modules.js';
import { partDef } from './circuit-parts.js';
import { useProjectParts } from './circuit-kicad.js';
import { setNodeProps } from './bench-node.js';
import { asMove, moveToLibrary, makeLocalCopy } from './library-moves.js';
import { BENCH, LIBRARY, placeOfFile, placeText, devicesOf } from './module-places.js';
import { nodeLangs } from './bench-layout.js';
import { storeRefusal } from './source-guard.js';
import { moduleOf, projectNames, takenMessage } from './module-names.js';

const eq = (a, b) => String(a ?? '').toLowerCase() === String(b ?? '').toLowerCase();
const base = (p) => String(p).split('/').pop();
const HDL_RE = /\.(vhd|vhdl|v|sv)$/i;
const extOf = (p) => (VIEW_RE.exec(base(p))?.[0] ?? /\.[^.]*$/.exec(base(p))?.[0] ?? '');
const fail = (message, more = {}) => Object.assign(new Error(message), { rename: true, ...more });
// a device that takes hand-written HDL (an FPGA's), by its node's languages
const hdlDevice = (d) => nodeLangs(d?.kind).includes('vhdl');

// the module `module`'s files: its HDL file (none for a drawing alone), its drawing, its test benches; its place
async function moduleFiles(P, name, module, at = null) {   // (`at`: its place, several with one of that name, #9242)
  const tree = await P.fileTree(name);
  const m = moduleOf(await projectModules(P, name, { all: true }), module, at);
  const views = tree.filter((f) => VIEW_RE.test(f) && !/^build\//.test(f));
  let drawing = null;
  if (m && VIEW_RE.test(m.file)) drawing = m.file;
  else if (m) { for (const f of views) { try { if (JSON.parse(await P.readFile(name, f))?.generatedFile === m.file) { drawing = f; break; } } catch { /* not read */ } } }
  else drawing = views.find((f) => eq(base(f).replace(VIEW_RE, ''), module) && (at == null || eq(placeOfFile(f), at))) ?? null;
  const mod = m?.name ?? (drawing ? base(drawing).replace(VIEW_RE, '') : module), hdl = m && !VIEW_RE.test(m.file) ? m.file : null;
  const own = drawing || hdl, from = own ? placeOfFile(own) : null;
  const tbs = tree.filter((f) => HDL_RE.test(f) && eq(base(f).replace(/\.[^.]*$/, ''), `tb_${mod}`) && placeOfFile(f) === from);
  return { tree, module: mod, hdl, drawing, tbs, from };
}

// the bench's model, or null
async function benchOf(P, name, tree) {
  if (!tree.includes(BENCH_PATH)) return null;
  try { return normalizeCircuit(JSON.parse(await P.readFile(name, BENCH_PATH))); } catch { return null; }
}

/**
 * Who uses the module `mod` (its files `own`) where it is, `from`, the target `to` aside: the files of its place (all of the
 * project's for a Library module) that instantiate it (an HDL file, a schematic), its device's top, the devices listing it.
 */
async function moduleUsers(P, name, { mod, own, from, to, tree, devices }) {
  const mine = new Set(own), out = [];
  const where = (f) => !mine.has(f) && placeOfFile(f) !== to && (from === LIBRARY ? true : placeOfFile(f) === from);
  const other = `${mod}_silinx_use`;   // (a name its instances would be renamed to: renamed, they are instances)
  for (const s of (await P.readSources(name)).filter((x) => !x.missing && (x.lang === 'vhdl' || x.lang === 'verilog') && where(x.path))) {
    if (renameModuleInSource(s.text, s.lang, mod, other) !== s.text) out.push(s.path);
  }
  for (const f of tree.filter((x) => /\.sch\.json$/i.test(x) && where(x))) {
    try { if (renameModuleInSchematic(JSON.parse(await P.readFile(name, f)), mod, other, { linked: false })) out.push(f); } catch { /* not read */ }
  }
  const dev = devices.find((d) => d.id === from);
  if (dev && eq(dev.module, mod)) out.push(`${from}'s top`);
  if (from === LIBRARY) for (const d of devices) if (d.id !== to && (d.modules ?? []).some((x) => eq(x, mod))) out.push(`${d.id}'s modules`);
  return out;
}

/** The message of a module still used where it is (`inUse`): what uses it, what can be done. */
export const inUseText = (mod, from, users) => `${mod} is still used in ${placeText(from)} (${users.join(', ')}): leave a copy there, or move it to the Library`;

// the folder a place's sources go in (its src/; a device's sources at its folder's top, uart-avr's: there; a
// microcontroller's, its folder), and its test benches'
function dirsOf(to, tree, dev) {
  if (to === BENCH) return { dir: 'src', sim: 'sim' };
  const top = (f) => { const s = f.split('/'); return s.length === 2 && s[0] === to && (HDL_RE.test(f) || VIEW_RE.test(f)); };
  const dir = tree.some((f) => f.startsWith(`${to}/src/`)) ? `${to}/src` : !hdlDevice(dev) || tree.some(top) ? to : `${to}/src`;
  return { dir, sim: `${to}/sim` };
}

// the bench changed by `fn(model)` (a { model } or nothing), written
async function editBench(P, name, fn) {
  const tree = await P.fileTree(name), m = await benchOf(P, name, tree);
  const r = m ? fn(m) : null;
  if (r?.model) await P.writeFile(name, BENCH_PATH, JSON.stringify(r.model, null, 2));
  return r;
}

/**
 * Move to ▸: the module `module` moved to the place `to` (a device's id, 'bench', 'lib'); `keep` ('copy' | 'library')
 * when its place still uses it; `submodules` when it goes into the Library (#8236, Move to Library's). Returns { module, to,
 * moved ([from, to]), message }; an Error (`inUse`: its users, when the place still uses it and no `keep` says what to do;
 * `submodules`: its sub-modules, when it goes into the Library and `submodules` is null) with nothing changed.
 */
export const moveModule = (P, name, module, to, opts) => asMove(P, name, { module, at: opts?.at, to: opts?.keep === 'library' ? LIBRARY : to }, (p) => move(p, name, module, to, opts));
async function move(P, name, module, to, { keep = null, submodules, at: whose = null } = {}) {
  const pj = await P.readProject(name);
  const { tree, module: mod, hdl, drawing, tbs, from } = await moduleFiles(P, name, module, whose);
  if (!from) throw fail(`no module '${module}' in the project`);
  const devices = devicesOf(pj, await benchOf(P, name, tree)), dev = devices.find((d) => d.id === to);
  if (to !== BENCH && to !== LIBRARY && !dev) throw fail(`no place '${to}' in the project: a device's name, bench or lib`);
  if (to === from) throw fail(`${mod} is in ${placeText(to)} already`);
  if (keep && !['copy', 'library'].includes(keep)) throw fail(`keep: copy or library, not '${keep}'`);
  // (a microcontroller takes a drawing alone, its code made in its language: Implement in's rule)
  if (dev && !hdlDevice(dev) && !drawing) throw fail(`${mod} is a hand-written HDL module: it goes in an FPGA, not in ${to} (a microcontroller takes a drawing, its code made in its language)`);
  // (the kinds of source the place takes, core/source-guard.js: a schematic into a PIC24 refused, #7863)
  const why = await storeRefusal(P, name, `${to === LIBRARY ? 'lib' : dirsOf(to, tree, dev).dir}/${base(drawing || hdl)}`);
  if (why) throw fail(why);
  const code = await codeOf(P, name, drawing);
  if (to === LIBRARY) return { ...(await moveToLibrary(P, name, mod, { submodules, at: from })), to };
  const own = [drawing, hdl, ...tbs].filter(Boolean);
  const users = keep ? [] : await moduleUsers(P, name, { mod, own, from, to, tree, devices });
  if (users.length) throw fail(`${inUseText(mod, from, users)}.`, { inUse: users });
  if (keep === 'library') return libraryInstead(P, name, mod, to, submodules, from);
  if (keep === 'copy') return copyInto(P, name, { mod, from, to, src: drawing || hdl, dirs: dirsOf(to, tree, dev) });
  const { dir, sim } = dirsOf(to, tree, dev);
  // (the target's own of that name, #9242)
  const taken = (await projectNames(P, name)).taken(mod, `${dir}/${base(drawing || hdl)}`, own);
  if (taken) throw fail(takenMessage(mod, taken));
  // (a drawing onto the bench, which has no HDL (#8219): its HDL file removed, not moved, its symbol moved with the
  // drawing; its test benches left out of the project, a bench having none (D2), their files kept)
  const drop = to === BENCH && drawing && hdl && !code && await generatedBy(P, name, drawing, hdl);
  const sym = drop ? tree.find((f) => eq(f, `${hdl.replace(/[^/]*$/, '')}${mod}.sym.json`)) : null;
  const plan = [...new Set([drawing, drop ? sym : hdl].filter(Boolean))].map((f) => [f, `${dir}/${base(f)}`]).concat(drop ? [] : tbs.map((f) => [f, `${sim}/${base(f)}`]));
  for (const [, t] of plan) if (tree.some((f) => eq(f, t))) throw fail(`${t} already exists: ${placeText(to)} has a file of that name`);
  const lines = [], warnings = [];
  if (drop) {
    const r = await dropBenchHdl(P, name, drawing);
    lines.push(...r.lines);
    warnings.push(...r.warnings, ...(await leaveOut(P, name, tbs)));
  }
  // (its HDL file first, Rename's: the drawing's link and the symbol follow it; then the drawing and the test benches)
  const moved = [];
  if (hdl && !drop) moved.push(...(await renameModule(P, name, mod, mod, { file: hdl, to: `${dir}/${base(hdl)}` })).moved);
  for (const [a, b] of plan) if (a !== hdl) { await P.renameFile(name, a, b); moved.push([a, b]); }
  // (a Library module now the device's own: its listing dropped)
  if (from === LIBRARY && dev) {
    const r = await editBench(P, name, (m) => { const p = m.parts.find((x) => String(x.label || x.id) === to); return p?.modules?.some((x) => eq(x, mod)) ? setNodeProps(m, p.id, { modules: p.modules.filter((x) => !eq(x, mod)) }) : null; });
    if (r?.model) lines.push(`${to} no longer lists it in its Modules`);
  }
  // (a drawing in its new device's language: an FPGA's VHDL or Verilog; a microcontroller's code made from it)
  const at = drawing ? moved.find(([a]) => a === drawing)?.[1] ?? drawing : null;
  if (at && code) lines.push(...(await codeAgain(P, name, at, code)));
  else if (at && dev) {
    const lang = hdlDevice(dev) && (dev.lang === 'verilog' || dev.lang === 'vhdl') ? dev.lang : null;
    const d = JSON.parse(await P.readFile(name, at));
    if (lang && d.lang && d.lang !== lang) { await P.writeFile(name, at, JSON.stringify({ ...d, lang }, null, 2)); lines.push(`its HDL now in ${lang === 'verilog' ? 'Verilog' : 'VHDL'}, ${to}'s language`); }
    // (a drawing of the bench has no file of its own, #8219: its HDL or its code made where it goes, said)
    const adopt = !d.generatedFile && d.base !== 'hdl';
    const r = adopt ? await adoptDrawing(P, name, at) : await syncDrawing(P, name, at);
    // (into a microcontroller: its code made from it said, #7803; its warnings the checks')
    if (adopt || !hdlDevice(dev)) lines.push(...(r?.messages ?? []).filter((x) => !/^WARNING/.test(x)));
  }
  const message = `Move to ${placeText(to)}: ${mod} (${moved.map(([a, b]) => `${a} → ${b}`).join(', ')})${lines.length ? `; ${lines.join('; ')}` : ''}.${warnings.map((w) => `\n${w}`).join('')}`;
  return { module: mod, to, moved, message };
}

// whether the HDL file `hdl` is the drawing `drawing`'s generated file (not a drawing made from its HDL, a view of it)
async function generatedBy(P, name, drawing, hdl) {
  try { const d = JSON.parse(await P.readFile(name, drawing)); return d.generatedFile === hdl && d.base !== 'hdl'; } catch { return false; }
}

// test benches `tbs` left out of the project (a drawing's moved to the bench, which has no HDL test bench, #8219 D2), their
// files kept, the simulation top unset when it is one of theirs: their WARNINGs
async function leaveOut(P, name, tbs) {
  if (!tbs.length) return [];
  const tops = [];
  for (const f of tbs) { try { tops.push(...[...(await P.readFile(name, f)).matchAll(/^\s*(?:entity|module)\s+(\w+)/gim)].map((x) => x[1].toLowerCase())); } catch { /* not read */ } }
  await P.updateProject(name, (cur) => ({ ...cur, files: (cur.files || []).filter((f) => !tbs.includes(f.path)), ...(cur.simTop && tops.includes(String(cur.simTop).toLowerCase()) ? { simTop: '' } : {}) }));
  return tbs.map((f) => `WARNING: ${f} left out of the project: a bench has no HDL test bench, its simulation is Try it's (#8219); its file is kept.`);
}

// keep 'library': the module into the Library (Move to Library's, its sub-modules as `submodules` says, #8236), the target
// device listing it and the sub-modules that went with it (a drawn module by its drawing, #8047: a drawing's generated HDL
// made it no drawn module, so a microcontroller did not list it; one the device cannot list, a microcontroller's
// hand-written HDL, left out)
async function libraryInstead(P, name, mod, to, submodules, from) {
  const r = await moveToLibrary(P, name, mod, { submodules, at: from });
  let listed = 0;
  if (to !== BENCH) {
    const drawingOf = (x) => r.moved.map(([, b]) => b).find((b) => VIEW_RE.test(b) && eq(base(b).replace(VIEW_RE, ''), x)) ?? null;
    await editBench(P, name, (m) => {
      let model = m;
      for (const x of [r.module, ...(r.submodules ?? [])]) {
        const at = drawingOf(x), l = listModule(model, to, x, { drawn: !!at, library: true, drawing: at });
        if (l.model) { model = l.model; listed++; }
      }
      return listed ? { model } : null;
    });
  }
  return { ...r, to, message: `${r.message.replace(/\.$/, '')}${listed ? `; ${to} lists ${listed > 1 ? 'them' : 'it'} in its Modules` : ''}.` };
}

// keep 'copy': the place keeping its module, the target a copy of it named <module>_<target> (a Library module's: Make
// Local Copy, its instances in the device renamed)
async function copyInto(P, name, { mod, from, to, src, dirs }) {
  if (from === LIBRARY && to !== BENCH) return { ...(await makeLocalCopy(P, name, mod, to)), to, moved: [] };
  const copy = `${mod}_${to}`;
  const taken = (await projectNames(P, name)).taken(copy, `${dirs.dir}/${copy}`);
  if (taken) throw fail(`a module named '${copy}' exists already in ${placeText(placeOfFile(taken.file))}: rename it first`);
  const path = `${dirs.dir}/${copy}${extOf(src)}`;
  const dup = await duplicateSource(P, name, src, { to: path, module: copy });
  // (a drawing's HDL copied beside its own: moved into the target's folder, the drawing's link with it)
  const stray = dup.files.find((f) => HDL_RE.test(f) && !f.startsWith(`${dirs.dir}/`));
  if (stray) await renameModule(P, name, copy, copy, { file: stray, to: `${dirs.dir}/${base(stray)}` });
  // (a drawing's copy on the bench, which has no HDL (#8219): the HDL file the copy made removed)
  if (to === BENCH && VIEW_RE.test(path)) await dropBenchHdl(P, name, path, { copy: true });
  const now = new Set(await P.fileTree(name));
  const files = dup.files.map((f) => (f === stray ? `${dirs.dir}/${base(stray)}` : f)).filter((f) => now.has(f));
  const message = `Move to ${placeText(to)}: ${mod} copied into ${placeText(to)} as ${copy} (${path}); ${placeText(from)} keeps ${mod}.`;
  return { module: copy, to, moved: [], files, message };
}

/**
 * A module's row dropped with Option / Ctrl on another place's (#8047, the maintainer's; the MCP's copy_module): the module
 * `module` given to the place `to` (a device's id, 'bench') as `as` says: 'duplicate', a copy of its own there (Move to ▸'s
 * keep 'copy': <module>_<target>, or Make Local Copy of a Library module's use by a device); 'library', the module moved into
 * the Library (Move to Library: its device listing it) and `to` given it by reference, a device listing it in its Modules,
 * the bench a virtual chip of it; its sub-modules of its place as `submodules` says (#8236, Move to Library's: true they go
 * too, the device `to` listing them as well; false the module alone; null refused, an Error whose `submodules` names them).
 * A Library module already: `as` moot, `to` given it by reference. Returns { module, to, moved ([from, to]), message }; an
 * Error with nothing changed.
 */
export const copyModule = (P, name, module, to, opts) => asMove(P, name, { module, at: opts?.at, to: opts?.as === 'library' ? LIBRARY : to }, (p) => copy(p, name, module, to, opts));
async function copy(P, name, module, to, { as = null, submodules, at = null } = {}) {
  const pj = await P.readProject(name);
  const { tree, module: mod, drawing, from } = await moduleFiles(P, name, module, at);
  if (!from) throw fail(`no module '${module}' in the project`);
  const devices = devicesOf(pj, await benchOf(P, name, tree));
  if (to !== BENCH && !devices.some((d) => d.id === to)) throw fail(`no place '${to}' in the project: a device's name or bench`);
  if (from === LIBRARY) return { ...(await reference(P, name, mod, to, drawing)), moved: [] };
  if (to === from) throw fail(`${mod} is in ${placeText(to)} already`);
  if (!['duplicate', 'library'].includes(as)) throw fail(`as: duplicate or library, not '${as ?? ''}'`);
  if (as === 'duplicate') return moveModule(P, name, mod, to, { keep: 'copy', at: from });
  // (its chip checked before anything moves: a module the bench takes no chip of refused, nothing changed)
  if (to === BENCH) await chipOf(P, name, mod, tree);
  const r = await moveModule(P, name, mod, to, { keep: 'library', submodules, at: from });
  if (to !== BENCH) return r;
  const chip = await reference(P, name, mod, to, drawing);
  return { ...r, message: `${r.message.replace(/\.$/, '')}; ${chip.message}.` };
}

// the bench with a virtual chip of the module `mod` (Drop Module's), its part known first (the project's modules' parts, the
// MCP's edit_circuit's, when the interface's have not got it): { model, id } or { error }
async function chipOf(P, name, mod, tree) {
  if (!partDef(modulePartType(mod))) await useProjectParts(P, name);
  const m = await benchOf(P, name, tree ?? await P.fileTree(name));
  if (!m) throw fail(`${mod}: the project has no bench (${BENCH_PATH}) to place a chip of it on`);
  const r = placeModule(m, mod);
  if (r.error) throw fail(`${mod}: no chip of it on the bench: ${r.error}`);
  return r;
}

// a Library module `mod` given to the place `to` by reference: a device listing it in its Modules, the bench a virtual chip
// of it (Drop Module's, core/module-drop.js)
async function reference(P, name, mod, to, drawing) {
  if (to === BENCH) {
    const c = await chipOf(P, name, mod);
    await P.writeFile(name, BENCH_PATH, JSON.stringify(c.model, null, 2));
    return { module: mod, to, message: `${mod}: its virtual chip ${c.id} placed on the bench` };
  }
  const at = drawing ? `lib/${base(drawing)}` : null;
  const r = await editBench(P, name, (m) => listModule(m, to, mod, { drawn: !!drawing, library: true, drawing: at }));
  if (!r) throw fail(`${mod}: the project has no bench (${BENCH_PATH}) to list it in ${to}'s Modules`);
  if (r.error) throw fail(r.error);
  return { module: mod, to, message: r.line };
}
